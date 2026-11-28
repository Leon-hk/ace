from contextlib import closing
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Annotated, Literal
from urllib.parse import quote
from uuid import UUID, uuid4

from botocore.exceptions import ClientError
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, StringConstraints

from .curriculum_units import question_subtopic, quiz_questions, unit_metadata
from .free_text_grading import GradingUnavailable, cached_assessment, grade_prefix
from .summary_help import ExplanationUnavailable, explain, load_pdf_text
from .study_auth import user_session
from .study_store import StudyStore, encode, key, s3_storage, space_prefix
from .upload_worker import (
    QUEUE_USER, enqueue, job_key, unit_metadata_prefix, unit_prefix, upload_key, upload_update,
)

router = APIRouter(prefix="/api/courses")
Store = Annotated[StudyStore, Depends(StudyStore)]
Session = Annotated[dict, Depends(user_session)]
Answer = Annotated[str, StringConstraints(max_length=1500)]
QuestionId = Annotated[str, StringConstraints(max_length=100)]
Confidence = Literal["guess", "unsure", "sure"]


class CourseInput(BaseModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class AttemptInput(BaseModel):
    attemptId: UUID
    answers: dict[QuestionId, Answer] = Field(min_length=1, max_length=100)
    selfMarked: set[QuestionId] = Field(default_factory=set, max_length=100)
    confidence: dict[QuestionId, Confidence] = Field(default_factory=dict, max_length=100)


class ReviewSubmission(BaseModel):
    reviewId: UUID
    sessionId: UUID
    confidence: Confidence = "unsure"
    sessionComplete: bool = False
    completeIfCorrect: bool = False
    completeIfIncorrect: bool = False


class QuestionCheck(BaseModel):
    questionId: QuestionId
    answer: Answer
    skipped: bool = False
    review: ReviewSubmission | None = None


class SummaryQuestion(BaseModel):
    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=800)]
    quizQuestionId: QuestionId | None = None


def now():
    return datetime.now(timezone.utc).isoformat()


def course_record(store, user_id, course_id):
    if course_id == "gbs":
        custom = store.get(user_id, "COURSE_TITLE#gbs")
        return {"courseId": "gbs", "title": custom["title"] if custom else "Grundlagen Betriebssysteme und Systemsoftware"}
    course = store.get(user_id, f"COURSE#{course_id}")
    if not course:
        raise HTTPException(404, "Dieser Kurs wurde nicht gefunden.")
    if course.get("status") == "deleting":
        raise HTTPException(409, "Dieser Kurs wird gelöscht.")
    return course_summary(course)


def course_summary(course):
    return {name: course[name] for name in ("courseId", "title")}


def gbs_curriculum(store):
    row = store.get_shared("gbs", "curriculum")
    if row is None:
        raise HTTPException(404, "Der GBS-Lernstoff wurde nicht gefunden.")
    curriculum = row.get("curriculum")
    if not isinstance(curriculum, dict):
        raise HTTPException(502, "Der gespeicherte Lernstoff hat ein ungültiges Format.")
    return curriculum


def upload_summary(upload):
    fields = ("uploadId", "filename", "status", "error", "createdAt", "totalSlides", "units")
    return {name: upload[name] for name in fields if name in upload}


def attempt_summary(attempt):
    return {
        name: attempt[name]
        for name in ("attemptId", "uploadId", "unitId", "earned", "possible", "completedAt", "reviews", "sessionId", "sessionComplete")
        if name in attempt
    }


def read_unit(store, user_id, course_id, upload_id, unit_id):
    if course_id == "gbs" and upload_id == "demo":
        for unit in gbs_curriculum(store)["units"]:
            if unit["unit_id"] == unit_id:
                return unit
    else:
        upload = store.get(user_id, upload_key(course_id, upload_id))
        if upload and upload["status"] == "ready":
            row = store.get(user_id, unit_prefix(course_id, upload_id) + unit_id)
            if row:
                return row["unit"]
    raise HTTPException(404, "Diese Lerneinheit wurde nicht gefunden.")


def grade_question(question, index, answer):
    if index is None:
        correct = False
        solution = question["correct_answer"]
    else:
        options = question["options"]
        if answer and answer not in {str(i) for i in range(len(options))}:
            raise HTTPException(422, "Bitte wähle eine gültige Antwort aus.")
        correct = answer == str(index)
        solution = options[index]
    return {
        "correct": correct,
        "answer": solution,
        "explanation": question.get("explanation") or question["correct_answer"],
    }


def grade_answer(store, user_id, course_id, upload_id, unit_id, question, index, answer):
    if index is not None or not answer.strip():
        return grade_question(question, index, answer)
    try:
        assessment = cached_assessment(store, user_id, course_id, upload_id, unit_id, question, answer)
    except GradingUnavailable as error:
        raise HTTPException(503, "Detailed feedback is temporarily unavailable. Please try again.") from error
    return {**assessment, "answer": question["correct_answer"]}


@router.get("")
def list_courses(store: Store, session: Session):
    return [
        course_record(store, session["accountId"], "gbs"),
        *(course_summary(course) for course in store.query(session["accountId"], "COURSE#")),
    ]


@router.post("", status_code=201)
def create_course(body: CourseInput, store: Store, session: Session):
    course_id = str(uuid4())
    course = {
        **key(session["accountId"], f"COURSE#{course_id}"),
        "courseId": course_id,
        "title": body.title,
    }
    store.put(course)
    return course_summary(course)


@router.patch("/{course_id}")
def rename_course(course_id: str, body: CourseInput, store: Store, session: Session):
    try:
        store.set_course_title(session["accountId"], course_id, body.title)
    except ClientError as error:
        if error.response["Error"]["Code"] == "ConditionalCheckFailedException":
            raise HTTPException(404, "Dieser Kurs wurde nicht gefunden.") from error
        raise
    return {"courseId": course_id, "title": body.title}


@router.delete("/{course_id}", status_code=204)
def delete_course(course_id: str, store: Store, session: Session):
    if course_id == "gbs":
        raise HTTPException(403, "Der gemeinsame GBS-Kurs kann nicht gelöscht werden.")
    user_id = session["accountId"]
    record_key = f"COURSE#{course_id}"
    course = store.get(user_id, record_key)
    if not course:
        return

    if course.get("status") != "deleting":
        transition = upload_update(store, course, {"status": "deleting"})
        transition["ConditionExpression"] = "attribute_exists(userId)"
        try:
            store.client.update_item(**transition)
        except ClientError as error:
            if error.response["Error"]["Code"] == "ConditionalCheckFailedException":
                return
            raise

    for upload in store.query(user_id, f"UPLOAD#{course_id}#"):
        remove_upload(store, user_id, course_id, upload["uploadId"])
    for prefix in (f"ATTEMPT#{course_id}#", f"FREE_TEXT_GRADE#{course_id}#", space_prefix(course_id)):
        for record in store.query(user_id, prefix):
            store.delete(user_id, record["recordKey"])
    store.delete(user_id, record_key)


@router.get("/{course_id}")
def course_detail(course_id: str, store: Store, session: Session):
    user_id = session["accountId"]
    course = course_record(store, user_id, course_id)
    uploads = []
    ready_units = {}
    for upload in store.query(user_id, f"UPLOAD#{course_id}#"):
        summary = upload_summary(upload)
        if upload["status"] == "ready" and "units" not in summary:
            summary["units"] = []
            ready_units[upload["uploadId"]] = summary["units"]
        uploads.append(summary)
    if ready_units:
        prefix = unit_metadata_prefix(course_id)
        for entry in store.query(user_id, prefix):
            upload_id = entry["recordKey"][len(prefix):].partition("#")[0]
            if upload_id in ready_units:
                ready_units[upload_id].append(entry["summary"])
        for units in ready_units.values():
            units.sort(key=lambda unit: int(unit["slideRange"].split("-", 1)[0]))
    for upload in uploads:
        if upload["status"] != "ready":
            continue
        for index, summary in enumerate(upload.get("units", [])):
            if "subtopics" in summary:
                continue
            record = store.get(
                user_id, unit_prefix(course_id, upload["uploadId"]) + summary["unitId"],
            )
            if record and "unit" in record:
                upload["units"][index] = unit_metadata(record["unit"])
    uploads.sort(key=lambda upload: upload["createdAt"], reverse=True)
    if course_id == "gbs":
        demo = gbs_curriculum(store)
        uploads.append({
            "uploadId": "demo",
            "filename": "GBS-Lernstoff",
            "status": "ready",
            "totalSlides": demo["total_slides"],
            "units": [unit_metadata(unit) for unit in demo["units"]],
        })
    attempts = [
        attempt_summary(attempt)
        for attempt in store.query(user_id, f"ATTEMPT#{course_id}#")
    ]
    attempts.sort(key=lambda attempt: attempt["completedAt"], reverse=True)
    return {**course, "uploads": uploads, "attempts": attempts}


def persist_upload(store, user_id, course_id, upload_id, filename, path, checksum, wake):
    record_key = upload_key(course_id, upload_id)

    def existing_upload():
        existing = store.get(user_id, record_key)
        if existing and existing["status"] == "deleting":
            raise HTTPException(409, "Dieser Upload wird gerade gelöscht.")
        if existing and existing["checksum"] != checksum:
            raise HTTPException(409, "Diese Upload-ID gehört bereits zu einer anderen Datei.")
        return existing

    existing = existing_upload()
    if existing:
        return upload_summary(existing)

    s3, bucket = s3_storage()
    object_key = f"uploads/{user_id}/{course_id}/{upload_id}/{checksum}.pdf"
    s3.upload_file(str(path), bucket, object_key, ExtraArgs={"ContentType": "application/pdf"})

    upload = {
        **key(user_id, record_key),
        "courseId": course_id,
        "uploadId": upload_id,
        "filename": filename,
        "objectKey": object_key,
        "checksum": checksum,
        "createdAt": now(),
        "status": "queued",
    }
    try:
        enqueue(store, upload)
    except ClientError as error:
        if error.response["Error"]["Code"] != "TransactionCanceledException":
            raise
        existing = existing_upload()
        if not existing:
            try:
                course_record(store, user_id, course_id)
            except HTTPException:
                s3.delete_object(Bucket=bucket, Key=object_key)
                raise
            raise
        upload = existing
    wake.set()
    return upload_summary(upload)


@router.put("/{course_id}/uploads/{upload_id}", status_code=202)
async def upload_pdf(
    course_id: str, upload_id: UUID, request: Request, store: Store, session: Session,
    filename: Annotated[str, Query(min_length=1, max_length=255)],
):
    user_id = session["accountId"]
    await run_in_threadpool(course_record, store, user_id, course_id)
    signature = b"%PDF-"
    header = bytearray()
    checksum = sha256()
    with TemporaryDirectory(prefix="ace-receive-") as directory:
        path = Path(directory) / "slides.pdf"
        with path.open("wb") as file:
            async for chunk in request.stream():
                if len(header) < len(signature):
                    header.extend(chunk[:len(signature) - len(header)])
                    if not signature.startswith(header):
                        raise HTTPException(415, "Bitte wähle eine PDF-Datei aus.")
                if chunk:
                    checksum.update(chunk)
                    await run_in_threadpool(file.write, chunk)
        if header != signature:
            raise HTTPException(415, "Bitte wähle eine PDF-Datei aus.")

        return await run_in_threadpool(
            persist_upload, store, user_id, course_id, str(upload_id),
            filename, path, checksum.hexdigest(), request.app.state.wake_uploads,
        )


@router.delete("/{course_id}/uploads/{upload_id}", status_code=204)
def delete_upload(course_id: str, upload_id: UUID, store: Store, session: Session):
    user_id = session["accountId"]
    course_record(store, user_id, course_id)
    remove_upload(store, user_id, course_id, str(upload_id))


def remove_upload(store, user_id, course_id, upload_id):
    record_key = upload_key(course_id, upload_id)
    upload = store.get(user_id, record_key)
    if not upload:
        return

    s3, bucket = s3_storage()
    if upload["status"] != "deleting":
        transition = upload_update(store, upload, {"status": "deleting"})
        transition["ConditionExpression"] = "attribute_exists(userId)"
        try:
            store.client.transact_write_items(TransactItems=[
                {"Update": transition},
                {"Delete": {
                    "TableName": store.name,
                    "Key": encode(key(QUEUE_USER, job_key(user_id, course_id, upload_id))),
                }},
            ])
        except ClientError as error:
            reasons = error.response.get("CancellationReasons") or [{}]
            if reasons[0].get("Code") != "ConditionalCheckFailed":
                raise
        # The worker may have published an outline just before cancellation.
        upload = store.get(user_id, record_key)
        if not upload:
            return

    for field in ("objectKey", "outlineKey"):
        if upload.get(field):
            s3.delete_object(Bucket=bucket, Key=upload[field])
    for prefix in (unit_prefix(course_id, upload_id), unit_metadata_prefix(course_id, upload_id),
                   grade_prefix(course_id, upload_id), space_prefix(course_id, upload_id)):
        for unit in store.query(user_id, prefix):
            store.delete(user_id, unit["recordKey"])
    store.delete(user_id, record_key)


@router.post("/{course_id}/uploads/{upload_id}/retry", status_code=202)
def retry_upload(course_id: str, upload_id: UUID, request: Request, store: Store, session: Session):
    user_id = session["accountId"]
    record_key = upload_key(course_id, str(upload_id))
    upload = store.get(user_id, record_key)
    if not upload:
        raise HTTPException(404, "Dieser Upload wurde nicht gefunden.")
    if upload["status"] == "failed":
        try:
            enqueue(store, upload, retry=True)
        except ClientError as error:
            if error.response["Error"]["Code"] != "TransactionCanceledException":
                raise
            refreshed = store.get(user_id, record_key)
            if not refreshed or refreshed["status"] == "failed":
                raise
        request.app.state.wake_uploads.set()
        upload = store.get(user_id, record_key)
    return upload_summary(upload)


def source_upload(store, user_id, course_id, upload_id):
    upload = store.get(user_id, upload_key(course_id, upload_id))
    return upload if upload and upload["status"] == "ready" and upload.get("objectKey") else None


@router.get("/{course_id}/uploads/{upload_id}/source")
def view_source(course_id: str, upload_id: UUID, request: Request, store: Store, session: Session):
    user_id = session["accountId"]
    course_record(store, user_id, course_id)
    upload = source_upload(store, user_id, course_id, str(upload_id))
    if not upload:
        raise HTTPException(404, "This source PDF is unavailable.")
    s3, bucket = s3_storage()
    byte_range = request.headers.get("range")
    try:
        source = s3.get_object(Bucket=bucket, Key=upload["objectKey"], **({"Range": byte_range} if byte_range else {}))
    except ClientError as error:
        if error.response["Error"]["Code"] == "InvalidRange":
            raise HTTPException(416, "This range is unavailable.") from error
        raise

    def stream():
        with closing(source["Body"]) as body:
            yield from body.iter_chunks(chunk_size=64 * 1024)

    headers = {
        "Content-Disposition": f"inline; filename*=UTF-8''{quote(upload['filename'], safe='')}",
        "Content-Length": str(source["ContentLength"]),
        "Accept-Ranges": "bytes",
        "X-Content-Type-Options": "nosniff",
    }
    if source.get("ContentRange"):
        headers["Content-Range"] = source["ContentRange"]
    return StreamingResponse(stream(), status_code=206 if "Content-Range" in headers else 200,
                             media_type="application/pdf", headers=headers)


@router.post("/{course_id}/units/{upload_id}/{unit_id}/explain")
def explain_summary(course_id: str, upload_id: str, unit_id: str, body: SummaryQuestion, store: Store, session: Session):
    user_id = session["accountId"]
    course_record(store, user_id, course_id)
    unit = read_unit(store, user_id, course_id, upload_id, unit_id)
    protected = next(
        (question["question"] for question, _ in quiz_questions(unit) if question["id"] == body.quizQuestionId),
        None,
    )
    upload = source_upload(store, user_id, course_id, upload_id)
    pages = {}
    document = None
    if upload:
        s3, bucket = s3_storage()
        pages = load_pdf_text(s3, bucket, upload["objectKey"])
        document = {
            "name": upload["filename"],
            "path": f"/api/courses/{quote(course_id, safe='')}/uploads/{quote(upload_id, safe='')}/source",
        }
    try:
        result = explain(body.question, unit.get("compact_summary") or "", pages, protected, unit.get("slide_range"))
    except ExplanationUnavailable as error:
        raise HTTPException(503, "ACE could not explain this yet. Please try again.") from error
    return {**result.model_dump(exclude={"search_terms"}), "document": document}


@router.get("/{course_id}/units/{upload_id}/{unit_id}")
def get_unit(course_id: str, upload_id: str, unit_id: str, store: Store, session: Session):
    unit = read_unit(store, session["accountId"], course_id, upload_id, unit_id)
    questions = []
    for question, index in quiz_questions(unit):
        preview = {name: question[name] for name in ("id", "question", "options")}
        questions.append({**preview, "subtopic": question_subtopic(unit, question)})
    return {**unit_metadata(unit), "questionCount": len(questions), "summary": unit["compact_summary"], "questions": questions}


@router.post("/{course_id}/units/{upload_id}/{unit_id}/check")
def check_question(
    course_id: str, upload_id: str, unit_id: str, body: QuestionCheck,
    store: Store, session: Session,
):
    user_id = session["accountId"]
    unit = read_unit(store, user_id, course_id, upload_id, unit_id)
    review = body.review
    for question, index in quiz_questions(unit):
        if question["id"] == body.questionId:
            if body.skipped and index is not None:
                raise HTTPException(422, "Only written questions can be skipped.")
            answer = "" if body.skipped else body.answer
            if not body.skipped and not answer.strip():
                raise HTTPException(422, "Bitte beantworte die Frage.")
            grade = grade_answer(store, user_id, course_id, upload_id, unit_id, question, index, answer)
            result = {**grade, "correctIndex": index}
            if review:
                record = single_review_attempt(
                    user_id, course_id, upload_id, unit_id, question_id=body.questionId,
                    subtopic=question_subtopic(unit, question), answer=answer,
                    correct=grade["correct"], review=review,
                )
                attempt = persist_attempt(store, user_id, course_id, record)
                result["reviewAttempt"] = attempt_summary(attempt)
            return result
    raise HTTPException(404, "Diese Frage wurde nicht gefunden.")


def single_review_attempt(user_id, course_id, upload_id, unit_id, *, question_id, subtopic, answer, correct, review):
    attempt_id = str(review.reviewId)
    return {
        **key(user_id, f"ATTEMPT#{course_id}#{attempt_id}"),
        "attemptId": attempt_id,
        "uploadId": upload_id,
        "unitId": unit_id,
        "earned": int(correct),
        "possible": 1,
        "completedAt": now(),
        "answers": {question_id: answer},
        "selfMarked": [],
        "reviews": [{"questionId": question_id, "subtopic": subtopic,
                     "correct": correct, "confidence": review.confidence}],
        "sessionId": str(review.sessionId),
        "sessionComplete": review.sessionComplete or (review.completeIfCorrect if correct else review.completeIfIncorrect),
    }


@router.post("/{course_id}/units/{upload_id}/{unit_id}/attempts", status_code=201)
def save_attempt(
    course_id: str, upload_id: str, unit_id: str, body: AttemptInput,
    store: Store, session: Session,
):
    if sum(len(answer.encode()) for answer in body.answers.values()) > 250 * 1024:
        raise HTTPException(413, "Die Antworten sind zusammen zu lang.")
    user_id = session["accountId"]
    unit = read_unit(store, user_id, course_id, upload_id, unit_id)
    questions = {q["id"]: (q, index) for q, index in quiz_questions(unit)}
    if (
        not body.answers.keys() <= questions.keys()
        or not (body.selfMarked | body.confidence.keys()) <= body.answers.keys()
    ):
        raise HTTPException(422, "Der Versuch enthält eine unbekannte Frage.")

    earned = 0
    feedback = {}
    reviews = []
    for question_id, (question, index) in questions.items():
        grade = grade_answer(store, user_id, course_id, upload_id, unit_id, question, index, body.answers.get(question_id, ""))
        earned += int(grade["correct"])
        feedback[question_id] = grade
        if question_id in body.confidence:
            reviews.append({"questionId": question_id, "correct": grade["correct"], "confidence": body.confidence[question_id]})

    attempt_id = str(body.attemptId)
    record_key = f"ATTEMPT#{course_id}#{attempt_id}"
    attempt = {
        **key(user_id, record_key),
        "attemptId": attempt_id,
        "uploadId": upload_id,
        "unitId": unit_id,
        "earned": earned,
        "possible": len(questions),
        "completedAt": now(),
        "answers": body.answers,
        "selfMarked": sorted(body.selfMarked),
        "reviews": reviews,
    }
    attempt = persist_attempt(store, user_id, course_id, attempt)
    return {**attempt_summary(attempt), "feedback": feedback}


def persist_attempt(store, user_id, course_id, attempt):
    record_key = attempt["recordKey"]
    try:
        if course_id == "gbs":
            store.put(attempt)
        else:
            store.client.transact_write_items(TransactItems=[
                {"ConditionCheck": store.active_course_condition(user_id, course_id)},
                {"Put": store.new_item(attempt)},
            ])
    except ClientError as error:
        reasons = error.response.get("CancellationReasons") or []
        if reasons and reasons[0].get("Code") == "ConditionalCheckFailed":
            raise HTTPException(409, "Dieser Kurs wurde gelöscht oder wird gerade gelöscht.") from error
        duplicate = error.response["Error"]["Code"] == "ConditionalCheckFailedException" or (
            len(reasons) > 1 and reasons[1].get("Code") == "ConditionalCheckFailed"
        )
        if not duplicate:
            raise
        existing = store.get(user_id, record_key)
        if not existing or any(
            existing.get(name) != attempt.get(name)
            for name in ("uploadId", "unitId", "answers", "selfMarked", "sessionId", "sessionComplete")
        ) or review_identity(existing) != review_identity(attempt):
            raise HTTPException(409, "Diese Versuchs-ID wurde bereits verwendet.") from error
        attempt = existing
    return attempt



def review_identity(attempt):
    return [
        {field: review[field] for field in ("questionId", "correct", "confidence")}
        for review in attempt.get("reviews", [])
    ]
