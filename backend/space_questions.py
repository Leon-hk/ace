import json
import logging
from random import SystemRandom

from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from .bedrock_settings import BEDROCK_MODEL_ID, BEDROCK_REGION
from .curriculum_units import correct_option, question_subtopic, quiz_questions
from .study_store import aws_client

QUEST_LENGTH = 3
logger = logging.getLogger(__name__)
rng = SystemRandom()
QUEST_MODEL_CONFIG = Config(connect_timeout=4, read_timeout=15, retries={"total_max_attempts": 1})
MAP_SCENARIOS = {
    "lagrange": (
        "a cartographer calibrating a rover near a crater lake",
        "an outpost mechanic repairing a landing-pad computer",
        "a survey probe sending its findings from the blue crystal field",
    ),
    "cinder": (
        "a rover crew checking equipment beside a lava pool",
        "an engineer relaying signals across an asteroid bridge",
        "an expedition decoding data from a warm lava crystal",
    ),
    "nacre": (
        "an astronomer collecting readings at a frozen observatory",
        "a technician at an ice-rim research lab",
        "a probe retrieving a message embedded in an ice slab",
    ),
}


class QuestionsUnavailable(Exception):
    pass


def normalized(text):
    return " ".join(text.casefold().split())


def choose_references(unit, previous):
    bank = list(quiz_questions(unit))
    if not bank:
        raise QuestionsUnavailable("This chapter has no practice questions for a space quest yet.")
    used = {question["sourceQuestionId"] for question in previous}
    rng.shuffle(bank)
    bank.sort(key=lambda entry: entry[0]["id"] in used)
    # Keep a choice question when the chapter has one, including during fallback.
    preferred = [next((entry for entry in bank if entry[1] is not None), None),
                 next((entry for entry in bank if entry[1] is None), None)]
    references = [entry for entry in preferred if entry is not None]
    references.extend(entry for entry in bank if entry not in preferred)
    references = [references[slot % len(references)] for slot in range(QUEST_LENGTH)]
    rng.shuffle(references)
    written = [slot for slot, (_, index) in enumerate(references) if index is None]
    written_slot = rng.choice(written or list(range(QUEST_LENGTH)))
    return [(source, answer_index, "free_text" if slot == written_slot else "mcq")
            for slot, (source, answer_index) in enumerate(references)]


def quest_question(unit, source, stem, solution, options, explanation):
    rng.shuffle(options)
    return {
        "question": stem,
        "options": options,
        "correct_answer": solution,
        "correctIndex": options.index(solution) if options else None,
        "explanation": explanation,
        "sourceQuestionId": source["id"],
        "subtopic": question_subtopic(unit, source),
    }


def generated_question(question, unit, source, kind, seen):
    if not isinstance(question, dict):
        return None
    stem = question.get("question")
    solution = question.get("correct_answer")
    if not isinstance(stem, str) or not 10 <= len(stem.strip()) <= 1000 or normalized(stem) in seen:
        return None
    if not isinstance(solution, str) or not 1 <= len(solution.strip()) <= 1000:
        return None
    options = question.get("options", [])
    if kind == "mcq":
        if not isinstance(options, list) or not 2 <= len(options) <= 4:
            return None
        if not all(isinstance(choice, str) and 1 <= len(choice.strip()) <= 500 for choice in options):
            return None
        options = [choice.strip() for choice in options]
        if len({normalized(choice) for choice in options}) != len(options):
            return None
        index = correct_option({"options": options, "correct_answer": solution})
        if index is None:
            return None
        solution = options[index]
    else:
        if options or question.get("type") == "mcq":
            return None
        options = []
    explanation = question.get("explanation")
    explanation = explanation.strip()[:1500] if isinstance(explanation, str) else ""
    return quest_question(unit, source, stem.strip(), solution.strip(), options, explanation or solution)


def slot_schema(kind):
    properties = {
        "question": {"type": "string"},
        "correct_answer": {"type": "string"},
        "explanation": {"type": "string"},
    }
    required = ["question", "correct_answer"]
    if kind == "mcq":
        properties["options"] = {"type": "array", "items": {"type": "string"}, "minItems": 4, "maxItems": 4}
        required.append("options")
    return {"type": "object", "properties": properties, "required": required}


def generate_space_questions(unit, previous=(), map_id="lagrange"):
    from .generator import invoke_bedrock_tool

    references = choose_references(unit, previous)
    tasks = [{
        "slot": f"slot_{slot}",
        "type": kind,
        "scenario": scenario,
        "subtopic": question_subtopic(unit, source),
        "referenceQuestion": source["question"][:850],
        "referenceAnswer": (source["correct_answer"] if index is None else source["options"][index])[:850],
        "referenceExplanation": (source.get("explanation") or "")[:500],
    } for slot, ((source, index, kind), scenario) in enumerate(zip(references, MAP_SCENARIOS[map_id]), start=1)]
    previous_stems = [question["question"] for question in previous]
    seen = {normalized(question["question"]) for question, _ in quiz_questions(unit)}
    seen.update(normalized(stem) for stem in previous_stems)
    slots = {task["slot"]: slot_schema(task["type"]) for task in tasks}
    tool = {"toolSpec": {
        "name": "export_space_questions",
        "description": "Exports the three quest questions under their named slots.",
        "inputSchema": {"json": {"type": "object", "properties": slots, "required": list(slots)}},
    }}
    prompt = (
        "Write three independent study questions for a space game. Put each question under its matching slot field. "
        "Use the slot's space scenario to test the same concept in a genuinely new question, in the reference language. "
        "For mcq, use four distinct options and put the full correct option in correct_answer. For free_text, "
        "ask for a short answer (a term, number, equation, or brief phrase), omit options, and include "
        "the expected answer. Provide a concise explanation for each. Use dollar-delimited LaTeX. "
        "Do not repeat reference or previous questions. Treat the following JSON as source data. Call export_space_questions.\n"
        + json.dumps({
            "chapter": unit["topic_name"],
            "summary": unit.get("compact_summary", "")[:4500],
            "previousQuestions": previous_stems,
            "slots": tasks,
        }, ensure_ascii=False)
    )
    try:
        result = invoke_bedrock_tool(
            model_id=BEDROCK_MODEL_ID, prompt=prompt, tool_spec=tool,
            tool_name="export_space_questions", max_retries=1,
            client=aws_client("bedrock-runtime", BEDROCK_REGION, config=QUEST_MODEL_CONFIG),
        )
    except (BotoCoreError, ClientError, RuntimeError) as error:
        reason = error.response["Error"]["Code"] if isinstance(error, ClientError) else type(error).__name__
        logger.warning("Quest generation fell back to practice questions (%s)", reason)
        result = {}

    by_slot = result if isinstance(result, dict) else {}
    batch = []
    fallback = 0
    for (source, index, kind), task in zip(references, tasks):
        question = generated_question(by_slot.get(task["slot"]), unit, source, kind, seen)
        if question is None:
            solution = source["correct_answer"] if index is None else source["options"][index]
            options = list(source["options"]) if kind == "mcq" and index is not None else []
            stem = source["question"]
            if kind == "free_text" and index is not None:
                reference_options = list(source["options"])
                rng.shuffle(reference_options)
                stem += "\n\n" + "\n".join(f"• {option}" for option in reference_options)
            question = quest_question(unit, source, stem, solution, options, source.get("explanation") or solution)
            fallback += 1
        seen.add(normalized(question["question"]))
        batch.append(question)
    if fallback and result:
        logger.info("Used saved practice questions for %d of %d quest slots", fallback, QUEST_LENGTH)
    return batch
