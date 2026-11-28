import io
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError, ConnectionClosedError, ReadTimeoutError
from dotenv import load_dotenv
from pypdf import PdfReader, PdfWriter

# Load AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_DEFAULT_REGION from .env
load_dotenv(override=True)

AWS_REGION = "eu-central-1"
STAGE1_MODEL_ID = "eu.amazon.nova-lite-v1:0"
STAGE2_MODEL_ID = "eu.amazon.nova-pro-v1:0"

bedrock_config = Config(
    connect_timeout=15,
    read_timeout=300,
    retries={"max_attempts": 2, "mode": "standard"},
)
bedrock = boto3.client("bedrock-runtime", region_name=AWS_REGION, config=bedrock_config)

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
                                "explanation",
                            ],
                        },
                    }
                },
                "required": ["questions"],
            }
        },
    }
}


def slice_pdf_pages(reader: PdfReader, start_page: int, end_page: int) -> bytes:
    """Extracts an inclusive 1-based page range into an in-memory PDF."""
    writer = PdfWriter()
    total = len(reader.pages)
    start_idx = max(0, start_page - 1)
    end_idx = min(total, end_page)
    for idx in range(start_idx, end_idx):
        writer.add_page(reader.pages[idx])
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def invoke_bedrock_tool(
    model_id: str,
    prompt: str,
    tool_spec: dict,
    tool_name: str,
    pdf_bytes: bytes | None = None,
    max_retries: int = 5,
) -> dict:
    """Calls Bedrock Converse with Tool Use and retries on network/throttling errors."""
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
                    "maxTokens": 8192,
                    "temperature": 0.25,
                },
            )
            for block in response["output"]["message"]["content"]:
                if "toolUse" in block:
                    return block["toolUse"]["input"]
            raise RuntimeError("Model response did not include expected toolUse block.")
        except (ReadTimeoutError, ConnectionClosedError) as e:
            if attempt < max_retries - 1:
                sleep_s = 2 ** (attempt + 1)
                print(f"  [{type(e).__name__}] Retrying in {sleep_s}s...")
                time.sleep(sleep_s)
                continue
            raise
        except ClientError as e:
            err_code = e.response["Error"]["Code"]
            if (
                err_code in ("ThrottlingException", "ModelTimeoutException", "ServiceUnavailableException")
                and attempt < max_retries - 1
            ):
                sleep_s = 2 ** (attempt + 1)
                print(f"  [{err_code}] Retrying in {sleep_s}s...")
                time.sleep(sleep_s)
                continue
            raise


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


def extract_outline_from_text(
    reader: PdfReader,
    target_total_units: int = 11,
    min_pages_per_unit: int = 25,
) -> dict:
    """
    Stage 1: Extracts slide text and sends the entire deck in one lightweight
    request (< 200 KB) to Nova Lite—avoiding upload timeouts and capturing global
    chapter boundaries across all slides.
    """
    total_pages = len(reader.pages)
    slides_text = []
    for idx, page in enumerate(reader.pages, start=1):
        txt = (page.extract_text() or "").strip()
        slides_text.append(f"=== SLIDE {idx} ===\n{txt[:800]}")

    full_text = "\n\n".join(slides_text)

    prompt = (
        f"Below is the extracted text of a {total_pages}-page lecture slide deck.\n"
        f"Group the entire deck continuously from slide 1 to {total_pages} into ONLY "
        f"~{target_total_units} MAJOR chapter-level study units (roughly 35–75 slides per unit).\n"
        "CRITICAL GRANULARITY RULES:\n"
        "- Do NOT create separate units for sub-sections, definitions ('Begriffe'), "
        "goals ('Ziele'), questions ('Fragen'), or homework slides ('Hausaufgaben').\n"
        "- Absorb all intro, summary, and exercise slides into their surrounding major chapter unit, "
        "and list the finer concepts inside the 'subtopics' array instead.\n"
        "- Every unit MUST span at least 25 slides unless a full chapter is shorter.\n"
        "Call export_topic_outline with the result.\n\n"
        f"{full_text}"
    )

    outline = invoke_bedrock_tool(
        model_id=STAGE1_MODEL_ID,
        prompt=prompt,
        tool_spec=OUTLINE_TOOL,
        tool_name="export_topic_outline",
        pdf_bytes=None,
    )

    raw_topics = []
    for topic in outline.get("topics", []):
        raw_start = max(1, min(total_pages, int(topic["start_page"])))
        raw_end = max(raw_start, min(total_pages, int(topic["end_page"])))
        raw_topics.append(
            {
                "unit_id": "tmp",
                "topic_name": topic["topic_name"],
                "start_page": raw_start,
                "end_page": raw_end,
                "subtopics": topic.get("subtopics", []),
            }
        )

    topics = merge_small_topics(raw_topics, min_pages=min_pages_per_unit)
    return {
        "course_title": outline.get("course_title", "Course Curriculum"),
        "topics": topics,
    }


def generate_large_unit_worker(
    reader: PdfReader,
    topic: dict,
    batches: int = 3,
    per_batch: int = 16,
) -> dict:
    """
    Stage 2 Worker: Runs 1 summary request + 3 parallel question-batch requests
    for a single chapter PDF slice (~45–48 unique subtopic-tagged questions total),
    staying well under Nova Pro's 10,000-token output cap per request.
    """
    sliced_bytes = slice_pdf_pages(reader, topic["start_page"], topic["end_page"])
    subtopics = topic.get("subtopics") or [topic["topic_name"]]
    subtopics_str = ", ".join(subtopics[:25])

    batch_angles = [
        "Focus on core definitions, fundamental mechanisms, and conceptual edge cases (mix of easy and medium).",
        "Focus on applied problem-solving, concrete traces/calculations, and 'what happens if X fails/changes' scenarios (medium and hard).",
        "Focus on subtle misconceptions, trade-offs between competing approaches, and multi-concept exam transfer questions (hard).",
    ]

    def fetch_summary() -> str:
        prompt = (
            f"Create a compact, high-density Markdown revision summary for the major chapter "
            f"'{topic['topic_name']}' covering: {subtopics_str}.\n"
            "Organize by subtopic with concise bullet points, key definitions, and trade-offs. "
            "Use KaTeX-compatible LaTeX ($...$ for inline math, $$...$$ for display equations). "
            "Call export_unit_summary with the result."
        )
        res = invoke_bedrock_tool(
            model_id=STAGE2_MODEL_ID,
            prompt=prompt,
            tool_spec=SUMMARY_TOOL,
            tool_name="export_unit_summary",
            pdf_bytes=sliced_bytes,
        )
        return res["compact_summary"]

    def fetch_batch(batch_idx: int) -> list[dict]:
        angle = batch_angles[batch_idx % len(batch_angles)]
        prompt = (
            f"Generate {per_batch} UNIQUE exam-style active recall questions (Batch {batch_idx + 1} of {batches}) "
            f"for the chapter '{topic['topic_name']}' across these subtopics: [{subtopics_str}].\n"
            f"Angle for this batch: {angle}\n"
            "Requirements:\n"
            "- Distribute questions evenly across the listed subtopics and set each question's 'subtopic' field to the matching subtopic.\n"
            "- Vary concrete scenarios, numerical parameters, and phrasings so question variants test true transfer rather than memorization.\n"
            "- Mix 'mcq' (4 plausible options in 'options', exact winning string in 'correct_answer') and 'free_text' ('options': [], clear model solution in 'correct_answer').\n"
            "- Format ALL math formulas, variables, and equations using KaTeX LaTeX ($...$ inline, $$...$$ display). "
            "Never wrap LaTeX in backticks, and write currency in words (e.g., '50 EUR') so '$' is reserved strictly for math.\n"
            "Call export_question_batch with the result."
        )
        res = invoke_bedrock_tool(
            model_id=STAGE2_MODEL_ID,
            prompt=prompt,
            tool_spec=QUESTION_BATCH_TOOL,
            tool_name="export_question_batch",
            pdf_bytes=sliced_bytes,
        )
        return res.get("questions", [])

    all_questions: list[dict] = []
    with ThreadPoolExecutor(max_workers=4) as pool:
        summary_fut = pool.submit(fetch_summary)
        batch_futs = [pool.submit(fetch_batch, i) for i in range(batches)]
        compact_summary = summary_fut.result()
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
) -> dict:
    with open(pdf_path, "rb") as f:
        full_pdf_bytes = f.read()

    reader = PdfReader(io.BytesIO(full_pdf_bytes))
    print(f"Loaded '{pdf_path}' ({len(reader.pages)} pages).")

    print("Stage 1: Extracting chapter-level topic outline with Nova Lite...")
    outline = extract_outline_from_text(
        reader,
        target_total_units=11,
        min_pages_per_unit=25,
    )
    topics = outline["topics"]
    print(f"Stage 1 complete: identified {len(topics)} major study units:")
    for t in topics:
        print(f"  - {t['unit_id']}: {t['topic_name']} (slides {t['start_page']}-{t['end_page']})")

    print(
        f"\nStage 2: Generating summaries + ~{batches_per_unit * questions_per_batch} questions/unit "
        f"(unit_workers={unit_workers}) with Nova Pro..."
    )
    units_by_id = {}
    with ThreadPoolExecutor(max_workers=unit_workers) as executor:
        futures = {
            executor.submit(
                generate_large_unit_worker,
                reader,
                topic,
                batches_per_unit,
                questions_per_batch,
            ): topic
            for topic in topics
        }
        for future in as_completed(futures):
            topic = futures[future]
            uid = topic["unit_id"]
            unit_data = future.result()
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
        unit_workers=2,         # 2 units * 4 inner workers = max 8 concurrent Bedrock calls
        batches_per_unit=3,     # 3 batches * 16 = ~48 questions per unit
        questions_per_batch=16,
    )

    with open(output_json, "w", encoding="utf-8") as out:
        json.dump(curriculum, out, indent=2, ensure_ascii=False)

    total_q = sum(len(u["questions"]) for u in curriculum["units"])
    print(f"\nSaved {len(curriculum['units'])} major units ({total_q} total questions) to '{output_json}'.")