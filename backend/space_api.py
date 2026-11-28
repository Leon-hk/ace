from random import choice
from typing import Annotated
from unicodedata import normalize
from uuid import UUID, uuid4

from botocore.exceptions import BotoCoreError, ClientError
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, StrictInt, model_validator

from .space_questions import MAP_SCENARIOS, QUEST_LENGTH, QuestionsUnavailable, generate_space_questions, normalized
from .study_api import (
    Answer, ReviewSubmission, Session, Store, attempt_summary, course_record,
    grade_answer, now, read_unit, single_review_attempt,
)
from .study_store import encode, key, space_prefix
from .upload_worker import upload_key

router = APIRouter(prefix="/api/courses/{course_id}/units/{upload_id}/{unit_id}/space")
MAPS = tuple(MAP_SCENARIOS)


class LaunchQuest(BaseModel):
    previousId: UUID | None = None


class QuestAnswer(BaseModel):
    reviewId: UUID
    step: Annotated[StrictInt, Field(ge=0, lt=QUEST_LENGTH)]
    option: Annotated[StrictInt, Field(ge=0)] | None = None
    answer: Answer | None = None

    @model_validator(mode="after")
    def one_answer(self):
        if self.answer is not None:
            self.answer = self.answer.strip()
        if (self.option is None and not self.answer) or (self.option is not None and self.answer is not None):
            raise ValueError("Submit one answer.")
        return self


def public_quest(quest):
    clues = int(quest["clues"])
    question = quest["questions"][clues] if clues < QUEST_LENGTH else None
    return {
        "id": quest["id"],
        "mapId": quest.get("mapId", MAPS[0]),
        "clues": clues,
        "opened": quest["opened"],
        "question": {field: question[field] for field in ("question", "options")} if question else None,
    }


def current_quest(store, user_id, prefix):
    pointer = store.get(user_id, prefix + "CURRENT")
    return store.get(user_id, prefix + pointer["id"]) if pointer else None


def quest_by_id(store, user_id, prefix, quest_id):
    quest = store.get(user_id, prefix + str(quest_id))
    if not quest:
        raise HTTPException(404, "This space quest was not found.")
    return quest


def available_source(store, user_id, course_id, upload_id):
    checks = []
    if course_id != "gbs":
        checks.append({"ConditionCheck": store.active_course_condition(user_id, course_id)})
    if course_id != "gbs" or upload_id != "demo":
        checks.append({"ConditionCheck": {
            "TableName": store.name,
            "Key": encode(key(user_id, upload_key(course_id, upload_id))),
            "ConditionExpression": "#status = :ready",
            "ExpressionAttributeNames": {"#status": "status"},
            "ExpressionAttributeValues": encode({":ready": "ready"}),
        }})
    return checks


def condition_failed(error):
    return any(reason.get("Code") == "ConditionalCheckFailed"
               for reason in error.response.get("CancellationReasons") or [])


@router.get("")
def load_quest(course_id: str, upload_id: str, unit_id: str, store: Store, session: Session):
    user_id = session["accountId"]
    course_record(store, user_id, course_id)
    read_unit(store, user_id, course_id, upload_id, unit_id)
    quest = current_quest(store, user_id, space_prefix(course_id, upload_id, unit_id))
    return public_quest(quest) if quest else None


@router.post("")
def launch_quest(
    course_id: str, upload_id: str, unit_id: str, body: LaunchQuest, store: Store, session: Session,
):
    user_id = session["accountId"]
    course_record(store, user_id, course_id)
    unit = read_unit(store, user_id, course_id, upload_id, unit_id)
    prefix = space_prefix(course_id, upload_id, unit_id)
    existing = current_quest(store, user_id, prefix)
    if existing and (not existing["opened"] or existing["id"] != str(body.previousId)):
        return public_quest(existing)

    previous_map = existing.get("mapId", MAPS[0]) if existing else None
    map_id = choice([map_id for map_id in MAPS if map_id != previous_map])
    try:
        questions = generate_space_questions(unit, existing["questions"] if existing else (), map_id)
    except QuestionsUnavailable as error:
        raise HTTPException(503, str(error)) from error

    quest_id = str(uuid4())
    quest = {
        **key(user_id, prefix + quest_id),
        "id": quest_id, "mapId": map_id, "questions": questions, "clues": 0, "opened": False, "createdAt": now(),
    }
    pointer = store.new_item({**key(user_id, prefix + "CURRENT"), "id": quest_id})
    if existing:
        pointer.update({
            "ConditionExpression": "#id = :old",
            "ExpressionAttributeNames": {"#id": "id"},
            "ExpressionAttributeValues": encode({":old": existing["id"]}),
        })
    try:
        store.client.transact_write_items(TransactItems=[
            *available_source(store, user_id, course_id, upload_id),
            {"Put": store.new_item(quest)},
            {"Put": pointer},
        ])
    except ClientError as error:
        if not condition_failed(error):
            raise
        latest = current_quest(store, user_id, prefix)
        if latest and (not existing or latest["id"] != existing["id"]):
            return public_quest(latest)
        raise HTTPException(409, "The chapter changed while the quest was starting.") from error
    return public_quest(quest)


def repeated_answer(store, user_id, attempt_key, quest, body):
    attempt = store.get(user_id, attempt_key)
    if not attempt:
        return None
    if (attempt.get("spaceQuestId") != quest["id"] or attempt.get("spaceStep") != body.step
            or attempt.get("spaceOption") != body.option
            or (body.option is None and body.answer not in attempt["answers"].values())):
        raise HTTPException(409, "This answer ID was already used.")
    return {
        "correct": bool(attempt["earned"]), "reviewAttempt": attempt_summary(attempt),
        "quest": public_quest(quest),
    }


def normalize_written_answer(answer):
    return normalized(normalize("NFKC", answer).replace("−", "-").strip().strip("$").rstrip(".!?"))


def check_quest_answer(store, user_id, course_id, upload_id, unit_id, question, body):
    if question["options"]:
        if body.option is None or body.option >= len(question["options"]):
            raise HTTPException(422, "Choose one of the listed answers.")
        answer = question["options"][body.option]
        return answer, body.option == int(question["correctIndex"])

    if not body.answer:
        raise HTTPException(422, "Enter a written answer.")
    if normalize_written_answer(body.answer) == normalize_written_answer(question["correct_answer"]):
        return body.answer, True
    try:
        grade = grade_answer(store, user_id, course_id, upload_id, unit_id, question, None, body.answer)
    except (BotoCoreError, ClientError) as error:
        raise HTTPException(503, "Written answer checking is temporarily unavailable. Please try again.") from error
    return body.answer, grade["correct"]


@router.post("/{quest_id}/answer")
def answer_quest(
    course_id: str, upload_id: str, unit_id: str, quest_id: UUID, body: QuestAnswer,
    store: Store, session: Session,
):
    user_id = session["accountId"]
    prefix = space_prefix(course_id, upload_id, unit_id)
    quest = quest_by_id(store, user_id, prefix, quest_id)
    attempt_key = f"ATTEMPT#{course_id}#{body.reviewId}"
    repeated = repeated_answer(store, user_id, attempt_key, quest, body)
    if repeated:
        return repeated
    if quest["opened"] or quest["clues"] != body.step:
        raise HTTPException(409, "The quest has moved on to a different clue. Reopen the current quest.")
    question = quest["questions"][body.step]
    answer, correct = check_quest_answer(store, user_id, course_id, upload_id, unit_id, question, body)
    clues = body.step + int(correct)
    attempt = single_review_attempt(
        user_id, course_id, upload_id, unit_id, question_id=question["sourceQuestionId"],
        subtopic=question["subtopic"], answer=answer, correct=correct,
        review=ReviewSubmission(
            reviewId=body.reviewId, sessionId=quest_id,
            sessionComplete=clues == QUEST_LENGTH,
        ),
    )
    attempt.update({"spaceQuestId": str(quest_id), "spaceStep": body.step, "spaceOption": body.option})
    try:
        store.client.transact_write_items(TransactItems=[
            *available_source(store, user_id, course_id, upload_id),
            {"Put": store.new_item(attempt)},
            {"Update": {
                "TableName": store.name,
                "Key": encode(key(user_id, quest["recordKey"])),
                "UpdateExpression": "SET clues = :next, lastAnsweredAt = :now",
                "ConditionExpression": "clues = :step AND opened = :closed",
                "ExpressionAttributeValues": encode({
                    ":next": clues, ":now": attempt["completedAt"], ":step": body.step, ":closed": False,
                }),
            }},
        ])
    except ClientError as error:
        if not condition_failed(error):
            raise
        latest = quest_by_id(store, user_id, prefix, quest_id)
        repeated = repeated_answer(store, user_id, attempt_key, latest, body)
        if repeated:
            return repeated
        raise HTTPException(409, "The quest or chapter changed. Reopen the current quest.") from error

    return {
        "correct": correct, "reviewAttempt": attempt_summary(attempt),
        "quest": public_quest({**quest, "clues": clues}),
    }


@router.post("/{quest_id}/treasure")
def claim_treasure(course_id: str, upload_id: str, unit_id: str, quest_id: UUID, store: Store, session: Session):
    user_id = session["accountId"]
    prefix = space_prefix(course_id, upload_id, unit_id)
    quest = quest_by_id(store, user_id, prefix, quest_id)
    if quest["opened"]:
        return public_quest(quest)
    try:
        store.client.transact_write_items(TransactItems=[
            *available_source(store, user_id, course_id, upload_id),
            {"Update": {
                "TableName": store.name,
                "Key": encode(key(user_id, quest["recordKey"])),
                "UpdateExpression": "SET opened = :yes, openedAt = if_not_exists(openedAt, :now)",
                "ConditionExpression": "clues = :total",
                "ExpressionAttributeValues": encode({":yes": True, ":now": now(), ":total": QUEST_LENGTH}),
            }},
        ])
    except ClientError as error:
        if not condition_failed(error):
            raise
        raise HTTPException(409, "Solve all three clues on an available chapter before opening the chest.") from error
    return public_quest({**quest, "opened": True})
