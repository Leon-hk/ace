import io
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from contextlib import nullcontext
from pathlib import Path
from threading import Lock

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError, ConnectionClosedError, ReadTimeoutError
from dotenv import load_dotenv
from pypdf import PdfReader, PdfWriter
from pypdf.errors import PdfReadError

if __package__:
    from .bedrock_settings import BEDROCK_MODEL_ID, BEDROCK_REGION
else:
    from bedrock_settings import BEDROCK_MODEL_ID, BEDROCK_REGION

# Allow shell credentials to take precedence over local development settings.
load_dotenv(Path(__file__).with_name(".env"))

OUTLINE_PAGES_PER_REQUEST = 120
UNIT_PAGES_PER_REQUEST = 75
TARGET_PDF_SLICE_BYTES = 4_500_000
MAX_NOVA_PDF_BYTES = 25_000_000
MAX_TOOL_OUTPUT_TOKENS = 8192

bedrock_config = Config(
    connect_timeout=15,
    read_timeout=300,
    retries={"max_attempts": 2, "mode": "standard"},
)
bedrock = boto3.client("bedrock-runtime", region_name=BEDROCK_REGION, config=bedrock_config)

# --- STAGE 1 SCHEMA: Coarse Chapter-Level Study Units ---
OUTLINE_TOOL = {
    "toolSpec": {
        "name": "export_topic_outline",
        "description": (
            "Partitions a lecture deck into major, exam-relevant chapter-level study units "
            "(roughly 35-75 slides per unit, never single-slide micro-topics)."
        ),
        "inputSchema": {
            "json": {
                "type": "object",
                "properties": {
                    "course_title": {"type": "string"},
                    "topics": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "unit_id": {"type": "string"},
                                "topic_name": {
                                    "type": "string",
                                    "description": "Broad chapter or major lecture theme title",
                                },
                                "start_page": {
                                    "type": "integer",
                                    "description": "1-based start page within the provided PDF",
                                },
                                "end_page": {
                                    "type": "integer",
                                    "description": "1-based end page within the provided PDF",
                                },
                                "subtopics": {
                                    "type": "array",
                                    "items": {"type": "string"},
                                    "description": "Finer concepts, mechanisms, and sections bundled inside this chapter unit",
                                },
                            },
                            "required": [
                                "unit_id",
                                "topic_name",
                                "start_page",
                                "end_page",
                                "subtopics",
                            ],
                        },
                    },
                },
                "required": ["course_title", "topics"],
            }
        },
    }
}

# --- STAGE 2A SCHEMA: Compact Revision Summary ---
SUMMARY_TOOL = {
    "toolSpec": {
        "name": "export_unit_summary",
        "description": "Generates a compact structured revision summary for a major study unit.",
        "inputSchema": {
            "json": {
                "type": "object",
                "properties": {
                    "compact_summary": {
                        "type": "string",
                        "description": (
                            "Structured Markdown revision summary covering all subtopics in this unit. "
                            "Use $...$ for inline LaTeX and $$...$$ for display equations."
                        ),
                    }
                },
                "required": ["compact_summary"],
            }
        },
    }
}

# --- STAGE 2B SCHEMA: Subtopic-Tagged Active Recall Question Batch ---
QUESTION_BATCH_TOOL = {
    "toolSpec": {
        "name": "export_question_batch",
        "description": "Generates a batch of unique, subtopic-tagged exam-style active recall questions.",
        "inputSchema": {
            "json": {
                "type": "object",
                "properties": {
                    "questions": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "id": {"type": "string"},
                                "subtopic": {
                                    "type": "string",
                                    "description": "Exact subtopic name from the unit's subtopics list that this question tests",
                                },
                                "type": {"type": "string", "enum": ["mcq", "free_text"]},
                                "difficulty": {
                                    "type": "string",
                                    "enum": ["easy", "medium", "hard"],
                                },
                                "question": {"type": "string"},
                                "options": {
                                    "type": "array",
                                    "items": {"type": "string"},
                                    "description": "4 distinct choices if mcq, empty array [] if free_text",
                                },
                                "correct_answer": {"type": "string"},
                                "explanation": {"type": "string"},
                            },
                            "required": [
                                "id",
                                "subtopic",
                                "type",
                                "difficulty",
                                "question",
                                "options",
                                "correct_answer",
                            ],
                        },
                    }
                },
                "required": ["questions"],
            }
        },
    }
}


class PdfSliceTooLarge(Exception):
    pass


class InvalidToolOutput(RuntimeError):
    pass


class BoundedPdfBuffer(io.BytesIO):
    def __init__(self, byte_limit: int):
        super().__init__()
        self.byte_limit = byte_limit

    def write(self, data):
        if self.tell() + len(data) > self.byte_limit:
            raise PdfSliceTooLarge
        return super().write(data)


def slice_pdf_pages(
    reader: PdfReader, start_page: int, end_page: int, *, byte_limit: int = MAX_NOVA_PDF_BYTES,
) -> bytes:
    """Extracts an inclusive 1-based page range into an in-memory PDF."""
    writer = PdfWriter()
    total = len(reader.pages)
    start_idx = max(0, start_page - 1)
    end_idx = min(total, end_page)
    for idx in range(start_idx, end_idx):
        writer.add_page(reader.pages[idx])
    with BoundedPdfBuffer(byte_limit) as buf:
        writer.write(buf)
        return buf.getvalue()


def invoke_bedrock_tool(
    model_id: str,
    prompt: str,
    tool_spec: dict,
    tool_name: str,
    pdf_bytes: bytes | None = None,
    max_retries: int = 6,
    *,
    max_tokens: int = MAX_TOOL_OUTPUT_TOKENS,
) -> dict:
    """Call Bedrock Converse with a structured response."""
    content_blocks: list[dict] = []
    if pdf_bytes is not None:
        content_blocks.append(
            {
                "document": {
                    "format": "pdf",
                    "name": "lecture_slides",
                    "source": {"bytes": pdf_bytes},
                }
            }
        )
    content_blocks.append({"text": prompt})

    retried_output = False
    for attempt in range(max_retries):
        try:
            response = bedrock.converse(
                modelId=model_id,
                messages=[{"role": "user", "content": content_blocks}],
                toolConfig={
                    "tools": [tool_spec],
                    "toolChoice": {"tool": {"name": tool_name}},
                },
                inferenceConfig={
                    "maxTokens": max_tokens,
                    "temperature": 0,
                },
                additionalModelRequestFields={"inferenceConfig": {"topK": 1}},
            )
            for block in response.get("output", {}).get("message", {}).get("content", []):
                tool = block.get("toolUse", {})
                if tool.get("name") == tool_name and isinstance(tool.get("input"), dict):
                    return tool["input"]
        except (ReadTimeoutError, ConnectionClosedError) as e:
            if attempt < max_retries - 1:
                sleep_s = 2 ** (attempt + 1)
                print(f"  [{type(e).__name__}] Retrying in {sleep_s}s...")
                time.sleep(sleep_s)
                continue
            raise
        except ClientError as e:
            detail = e.response["Error"]
            err_code = detail["Code"]
            if (
                err_code in ("ThrottlingException", "ModelTimeoutException", "ServiceUnavailableException")
                and attempt < max_retries - 1
            ):
                sleep_s = 2 ** (attempt + 1)
                print(f"  [{err_code}] Retrying in {sleep_s}s...")
                time.sleep(sleep_s)
                continue
            if err_code != "ModelErrorException" or "invalid sequence" not in detail.get("Message", "").lower():
                raise

        if pdf_bytes is not None or retried_output or attempt == max_retries - 1:
            raise InvalidToolOutput(f"Nova Lite did not return valid structured output for {tool_name}.")
        retried_output = True
        max_tokens = MAX_TOOL_OUTPUT_TOKENS
        content_blocks[-1] = {"text": prompt + "\nKeep the result concise and return it in one call to the requested tool."}


def merge_small_topics(topics: list[dict], min_pages: int = 25) -> list[dict]:
    """
    Guarantees coarse chapter-level units by merging any undersized topic
    (< min_pages) into the adjacent unit while preserving all subtopics.
    """
    if not topics:
        return []

    merged: list[dict] = []
    for topic in topics:
        span = topic["end_page"] - topic["start_page"] + 1
        if not merged:
            merged.append(dict(topic))
            continue

        prev = merged[-1]
        prev_span = prev["end_page"] - prev["start_page"] + 1

        if prev_span < min_pages or span < min_pages:
            if prev_span < 8 and span >= 8:
                prev["topic_name"] = topic["topic_name"]
            prev["end_page"] = max(prev["end_page"], topic["end_page"])
            combined_subs = prev.get("subtopics", []) + [topic["topic_name"]] + topic.get("subtopics", [])
            prev["subtopics"] = list(dict.fromkeys(combined_subs))
        else:
            merged.append(dict(topic))

    for idx, t in enumerate(merged, start=1):
        t["unit_id"] = f"unit_{idx:02d}"

    return merged


def outline_section(reader, first_page, last_page, target_units, min_pages):
    slides_text = []
    for page_number in range(first_page, last_page + 1):
        text = (reader.pages[page_number - 1].extract_text() or "").strip()
        slides_text.append(f"=== SLIDE {page_number} ===\n{text[:800]}")
    full_text = "\n\n".join(slides_text)
    prompt = (
        f"These are slides {first_page} through {last_page} of a lecture deck. "
        f"Group this section into roughly {target_units} major chapter-level study units. "
        "Keep the slide numbers exactly as printed and cover the entire supplied range. "
        "Keep introductions, definitions, homework, and exercises inside their surrounding chapter. "
        f"Each unit should span at least {min_pages} slides unless the section is shorter. "
        "Call export_topic_outline with the result.\n\n"
        f"{full_text}"
    )
    return invoke_bedrock_tool(
        model_id=BEDROCK_MODEL_ID,
        prompt=prompt,
        tool_spec=OUTLINE_TOOL,
        tool_name="export_topic_outline",
        max_tokens=2048,
    )


def extract_outline_from_text(reader, target_total_units=11, min_pages_per_unit=25):
    """Build an outline from bounded requests, preserving the original slide numbers."""
    page_count = len(reader.pages)
    course_title = None
    topics = []
    for first in range(1, page_count + 1, OUTLINE_PAGES_PER_REQUEST):
        last = min(page_count, first + OUTLINE_PAGES_PER_REQUEST - 1)
        target = min(target_total_units, max(1, (last - first + 45) // 45))
        section = outline_section(reader, first, last, target, min_pages_per_unit)
        course_title = course_title or section.get("course_title")
        boundaries = {}
        for topic in section.get("topics", []):
            start = max(first, min(last, int(topic["start_page"])))
            boundaries.setdefault(start, topic)

        ordered = sorted(boundaries)
        if ordered:
            boundaries[first] = boundaries.pop(ordered[0])
            ordered[0] = first
        else:
            ordered = [first]
            boundaries[first] = {"topic_name": f"Folien {first}–{last}"}

        section_topics = [
            {
                "unit_id": "tmp",
                "topic_name": boundaries[start]["topic_name"],
                "start_page": start,
                "end_page": ordered[index + 1] - 1 if index + 1 < len(ordered) else last,
                "subtopics": boundaries[start].get("subtopics", []),
            }
            for index, start in enumerate(ordered)
        ]
        topics.extend(merge_small_topics(section_topics, min_pages=min_pages_per_unit))

    for index, topic in enumerate(topics, start=1):
        topic["unit_id"] = f"unit_{index:02d}"
    return {"course_title": course_title or "Course Curriculum", "topics": topics}


def pdf_slice_ranges(reader, first, last):
    if first < last:
        try:
            slice_pdf_pages(reader, first, last, byte_limit=TARGET_PDF_SLICE_BYTES)
        except PdfSliceTooLarge:
            middle = (first + last) // 2
            yield from pdf_slice_ranges(reader, first, middle)
            yield from pdf_slice_ranges(reader, middle + 1, last)
            return
    yield first, last


def prepare_chapter_topics(reader, topics):
    """Split large chapters before saving the outline so unit IDs survive retries."""
    prepared = []
    for topic in topics:
        last = int(topic["end_page"])
        ranges = [
            pages
            for first in range(int(topic["start_page"]), last + 1, UNIT_PAGES_PER_REQUEST)
            for pages in pdf_slice_ranges(reader, first, min(last, first + UNIT_PAGES_PER_REQUEST - 1))
        ]
        for index, (first, last) in enumerate(ranges, start=1):
            title = topic["topic_name"]
            if len(ranges) > 1:
                title = f"{title} – Teil {index}"
            prepared.append({
                **topic,
                "unit_id": f"unit_{len(prepared) + 1:02d}",
                "topic_name": title,
                "start_page": first,
                "end_page": last,
            })
    return prepared


def generate_large_unit_worker(
    reader: PdfReader,
    topic: dict,
    batches: int = 3,
    per_batch: int = 16,
    reader_lock=None,
) -> dict:
    """
    Stage 2 Worker: Runs 1 summary request + 3 parallel question-batch requests
    for a single chapter PDF slice (~45–48 unique subtopic-tagged questions total).
    """
    first, last = int(topic["start_page"]), int(topic["end_page"])
    with reader_lock if reader_lock is not None else nullcontext():
        slides = [(reader.pages[page - 1].extract_text() or "").strip()[:1200] for page in range(first, last + 1)]
        try:
            sliced_bytes = slice_pdf_pages(reader, first, last)
        except PdfSliceTooLarge:
            sliced_bytes = None
            if not any(slides):
                raise PdfReadError("An oversized PDF slice has no extractable text.")
    text_context = "\n\nSource slide text:\n" + "\n".join(
        f"Slide {page}: {text}" for page, text in enumerate(slides, start=first) if text
    )
    subtopics = topic.get("subtopics") or [topic["topic_name"]]
    subtopics_str = ", ".join(subtopics[:25])

    batch_angles = [
        "Focus on core definitions, fundamental mechanisms, and conceptual edge cases (mix of easy and medium).",
        "Focus on applied problem-solving, concrete traces/calculations, and 'what happens if X fails/changes' scenarios (medium and hard).",
        "Focus on subtle misconceptions, trade-offs between competing approaches, and multi-concept exam transfer questions (hard).",
    ]

    def generate_from_slides(prompt, tool_spec, tool_name):
        request = {"model_id": BEDROCK_MODEL_ID, "tool_spec": tool_spec, "tool_name": tool_name, "max_tokens": 4096}
        if sliced_bytes is not None:
            try:
                return invoke_bedrock_tool(prompt=prompt, pdf_bytes=sliced_bytes, **request)
            except InvalidToolOutput:
                if not any(slides):
                    return invoke_bedrock_tool(prompt=prompt + "\nReturn a concise result.", pdf_bytes=sliced_bytes, **request)
                print(f"  [Slides {first}–{last}] Retrying {tool_name} with extracted text.")
        return invoke_bedrock_tool(prompt=prompt + text_context, **request)

    def fetch_summary() -> str:
        prompt = (
            f"Create a compact, high-density Markdown revision summary for the major chapter "
            f"'{topic['topic_name']}' covering: {subtopics_str}.\n"
            "Organize by subtopic with concise bullet points, key definitions, and trade-offs. "
            "Use KaTeX-compatible LaTeX. Use exactly one dollar sign on each side of inline math, "
            "and place matching $$ markers on their own lines for display equations. "
            "Preserve literal LaTeX backslashes in the tool's JSON string, especially for commands like times and text. "
            "Call export_unit_summary with the result."
        )
        res = generate_from_slides(
            prompt=prompt,
            tool_spec=SUMMARY_TOOL,
            tool_name="export_unit_summary",
        )
        return res["compact_summary"]

    def fetch_batch(batch_idx: int, compact_summary: str) -> list[dict]:
        angle = batch_angles[batch_idx % len(batch_angles)]
        free_text_count = per_batch // 5
        mcq_count = per_batch - free_text_count
        prompt = (
            f"Generate {per_batch} UNIQUE exam-style active recall questions (Batch {batch_idx + 1} of {batches}) "
            f"for the chapter '{topic['topic_name']}' across these subtopics: [{subtopics_str}].\n"
            f"Angle for this batch: {angle}\n"
            "Requirements:\n"
            "- Distribute questions evenly across the listed subtopics and set each question's 'subtopic' field to the matching subtopic.\n"
            "- Vary concrete scenarios, numerical parameters, and phrasings so question variants test true transfer rather than memorization.\n"
            f"- Generate exactly {mcq_count} 'mcq' questions (4 plausible options in 'options', exact winning string in 'correct_answer') "
            f"and {free_text_count} 'free_text' questions ('options': [], clear model solution in 'correct_answer').\n"
            "- Format ALL math formulas, variables, and equations using KaTeX LaTeX ($...$ inline, $$...$$ display). "
            "Never wrap LaTeX in backticks, and write currency in words (e.g., '50 EUR') so '$' is reserved strictly for math.\n"
            "Call export_question_batch with the result."
        )
        res = invoke_bedrock_tool(
            model_id=BEDROCK_MODEL_ID,
            prompt=prompt + text_context + "\n\nChapter summary from the source slides:\n" + compact_summary,
            tool_spec=QUESTION_BATCH_TOOL,
            tool_name="export_question_batch",
            max_tokens=max(2048, min(MAX_TOOL_OUTPUT_TOKENS, per_batch * 400)),
        )
        return res.get("questions", [])

    compact_summary = fetch_summary()
    all_questions: list[dict] = []
    with ThreadPoolExecutor(max_workers=3) as pool:
        batch_futs = [pool.submit(fetch_batch, i, compact_summary) for i in range(batches)]
        for fut in batch_futs:
            all_questions.extend(fut.result())

    # Deduplicate near-identical question stems and normalize IDs
    seen_stems: set[str] = set()
    unique_questions: list[dict] = []
    for q in all_questions:
        stem_key = " ".join(q["question"].lower().split())[:100]
        if stem_key in seen_stems:
            continue
        seen_stems.add(stem_key)
        q["id"] = f"{topic['unit_id']}_q{len(unique_questions) + 1:02d}"
        if q.get("type") == "free_text":
            q["options"] = []
        unique_questions.append(q)

    return {
        "unit_id": topic["unit_id"],
        "topic_name": topic["topic_name"],
        "slide_range": f"{topic['start_page']}-{topic['end_page']}",
        "subtopics": subtopics,
        "compact_summary": compact_summary,
        "questions": unique_questions,
    }


def build_curriculum_two_stage(
    pdf_path: str,
    unit_workers: int = 2,
    batches_per_unit: int = 3,
    questions_per_batch: int = 16,
    *,
    outline: dict | None = None,
    completed_units: dict | None = None,
    save_outline=None,
    save_unit=None,
) -> dict:
    with open(pdf_path, "rb") as file:
        reader = PdfReader(file)
        if reader.is_encrypted or len(reader.pages) == 0:
            raise PdfReadError("The PDF is encrypted or contains no pages.")
        print(f"Loaded '{pdf_path}' ({len(reader.pages)} pages).")

        print("Stage 1: Extracting chapter-level topic outline with Nova Lite...")
        if outline is None:
            outline = extract_outline_from_text(reader, target_total_units=11, min_pages_per_unit=25)
            outline["topics"] = prepare_chapter_topics(reader, outline["topics"])
            if save_outline is not None:
                save_outline(outline)
        topics = outline["topics"]
        if not topics:
            raise ValueError("No study units could be extracted from this PDF.")
        print(f"Stage 1 complete: identified {len(topics)} major study units:")
        for t in topics:
            print(f"  - {t['unit_id']}: {t['topic_name']} (slides {t['start_page']}-{t['end_page']})")

        print(
            f"\nStage 2: Generating summaries + ~{batches_per_unit * questions_per_batch} questions/unit "
            f"(unit_workers={unit_workers}) with Nova Lite..."
        )
        units_by_id = dict(completed_units or {})
        reader_lock = Lock()
        with ThreadPoolExecutor(max_workers=unit_workers) as executor:
            futures = {
                executor.submit(
                    generate_large_unit_worker,
                    reader,
                    topic,
                    batches_per_unit,
                    questions_per_batch,
                    reader_lock,
                ): topic
                for topic in topics
                if topic["unit_id"] not in units_by_id
            }
            for future in as_completed(futures):
                topic = futures[future]
                uid = topic["unit_id"]
                unit_data = future.result()
                if save_unit is not None:
                    save_unit(unit_data)
                units_by_id[uid] = unit_data
                print(
                    f"  [Done] {uid}: {topic['topic_name']} "
                    f"({len(unit_data['questions'])} unique questions, slides {topic['start_page']}-{topic['end_page']})"
                )

        ordered_units = [units_by_id[t["unit_id"]] for t in topics]
        return {
            "course_title": outline["course_title"],
            "total_slides": len(reader.pages),
            "units": ordered_units,
        }


if __name__ == "__main__":
    input_pdf = sys.argv[1] if len(sys.argv) > 1 else "lecture_01.pdf"
    output_json = sys.argv[2] if len(sys.argv) > 2 else "curriculum.json"

    if not Path(input_pdf).exists():
        sys.exit(f"Error: File not found: {input_pdf}")

    curriculum = build_curriculum_two_stage(
        input_pdf,
        unit_workers=2,         # 2 units * 3 inner workers = max 6 concurrent Bedrock calls
        batches_per_unit=3,     # 3 batches * 16 = ~48 questions per unit
        questions_per_batch=16,
    )

    with open(output_json, "w", encoding="utf-8") as out:
        json.dump(curriculum, out, indent=2, ensure_ascii=False)

    total_q = sum(len(u["questions"]) for u in curriculum["units"])
    print(f"\nSaved {len(curriculum['units'])} major units ({total_q} total questions) to '{output_json}'.")
