import json
import logging
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event, Lock, Thread
from time import time
from uuid import uuid4

from botocore.exceptions import BotoCoreError, ClientError
from pypdf.errors import PdfReadError

from .study_store import ConfigurationError, StudyStore, encode, key, s3_storage

QUEUE_USER = "SYSTEM#UPLOADS"
LEASE_SECONDS = 90
logger = logging.getLogger(__name__)


class LeaseLost(Exception):
    pass


def upload_key(course_id, upload_id):
    return f"UPLOAD#{course_id}#{upload_id}"


def unit_prefix(course_id, upload_id):
    return f"UNIT#{course_id}#{upload_id}#"


def unit_metadata_prefix(course_id, upload_id=""):
    prefix = f"UNIT_META#{course_id}#"
    return f"{prefix}{upload_id}#" if upload_id else prefix


def job_key(user_id, course_id, upload_id):
    return f"JOB#{user_id}#{course_id}#{upload_id}"


def enqueue(store, upload, *, retry=False):
    user_id = upload["userId"]
    job = {
        **key(QUEUE_USER, job_key(user_id, upload["courseId"], upload["uploadId"])),
        "owner": user_id,
        "uploadKey": upload["recordKey"],
        "leaseUntil": 0,
    }
    if retry:
        update = upload_update(store, upload, {"status": "queued", "error": ""})
        update["ConditionExpression"] = "#status = :failed"
        update["ExpressionAttributeValues"].update(encode({":failed": "failed"}))
        write = {"Update": update}
    else:
        write = {"Put": store.new_item(upload)}
    actions = [write, {"Put": store.new_item(job)}]
    if upload["courseId"] != "gbs":
        actions.append({"ConditionCheck": store.active_course_condition(user_id, upload["courseId"])})
    store.client.transact_write_items(TransactItems=actions)


def upload_update(store, upload, fields):
    names = {f"#{name}": name for name in fields}
    values = {f":{name}": value for name, value in fields.items()}
    return {
        "TableName": store.name,
        "Key": encode(key(upload["userId"], upload["recordKey"])),
        "UpdateExpression": "SET " + ", ".join(f"#{name} = :{name}" for name in fields),
        "ExpressionAttributeNames": names,
        "ExpressionAttributeValues": encode(values),
    }


def claim(store, job):
    token = str(uuid4())
    now = int(time())
    try:
        store.client.update_item(
            TableName=store.name,
            Key=encode(key(QUEUE_USER, job["recordKey"])),
            UpdateExpression="SET leaseToken = :token, leaseUntil = :until",
            ConditionExpression="leaseUntil <= :now",
            ExpressionAttributeValues=encode({
                ":token": token, ":until": now + LEASE_SECONDS, ":now": now,
            }),
        )
    except ClientError as error:
        if error.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return None
        raise
    return token


def lease_condition(store, job, token):
    return {
        "TableName": store.name,
        "Key": encode(key(QUEUE_USER, job["recordKey"])),
        "ConditionExpression": "leaseToken = :token AND leaseUntil > :now",
        "ExpressionAttributeValues": encode({":token": token, ":now": int(time())}),
    }


def guarded_write(store, job, token, *actions, finish=False):
    guard = lease_condition(store, job, token)
    try:
        store.client.transact_write_items(
            TransactItems=[{"Delete" if finish else "ConditionCheck": guard}, *actions],
        )
    except ClientError as error:
        reasons = error.response.get("CancellationReasons") or [{}]
        if reasons[0].get("Code") == "ConditionalCheckFailed":
            raise LeaseLost from error
        raise


def renew_lease(store, job, token, done, stopped, write_lock):
    while not done.wait(15) and not stopped.is_set():
        try:
            with write_lock:
                if done.is_set() or stopped.is_set():
                    return
                update = lease_condition(store, job, token)
                update["UpdateExpression"] = "SET leaseUntil = :until"
                update["ExpressionAttributeValues"].update(encode({":until": int(time()) + LEASE_SECONDS}))
                store.client.update_item(**update)
        except (BotoCoreError, ClientError):
            logger.warning("Could not renew the lease for upload job %s", job["recordKey"])
            return


def unit_metadata(unit):
    return {
        "unitId": unit["unit_id"],
        "title": unit["topic_name"],
        "slideRange": unit["slide_range"],
        "questionCount": len(unit["questions"]),
    }


def process_upload(store, job, token, stopped, write_lock):
    upload = store.get(job["owner"], job["uploadKey"])
    if upload is None:
        store.client.delete_item(**lease_condition(store, job, token))
        return

    def write(*actions, finish=False):
        with write_lock:
            if stopped.is_set():
                raise LeaseLost
            guarded_write(store, job, token, *actions, finish=finish)

    def update(fields, *, finish=False):
        write({"Update": upload_update(store, upload, fields)}, finish=finish)

    prefix = unit_prefix(upload["courseId"], upload["uploadId"])
    metadata_prefix = unit_metadata_prefix(upload["courseId"], upload["uploadId"])

    def put_unit_record(record_key, fields):
        return {"Put": {
            "TableName": store.name,
            "Item": encode({**key(upload["userId"], record_key), **fields}),
        }}

    def metadata_record(unit):
        return put_unit_record(metadata_prefix + unit["unit_id"], {"summary": unit_metadata(unit)})

    def save_unit(unit):
        write(put_unit_record(prefix + unit["unit_id"], {"unit": unit}), metadata_record(unit))

    try:
        update({"status": "processing"})
        s3, bucket = s3_storage()
        outline = upload.get("outline")
        if "outlineKey" in upload:
            with closing(s3.get_object(Bucket=bucket, Key=upload["outlineKey"])["Body"]) as body:
                outline = json.load(body)

        def save_outline(outline):
            outline_key = upload["objectKey"].removesuffix(".pdf") + f".outline-{token}.json"
            s3.put_object(
                Bucket=bucket, Key=outline_key,
                Body=json.dumps(outline, ensure_ascii=False).encode(), ContentType="application/json",
            )
            try:
                update({"outlineKey": outline_key})
            except LeaseLost:
                # A deleted or reassigned job cannot publish its temporary outline.
                s3.delete_object(Bucket=bucket, Key=outline_key)
                raise

        completed = {
            entry["unit"]["unit_id"]: entry["unit"]
            for entry in store.query(upload["userId"], prefix)
        }
        # Uploads started before metadata had its own records may have saved units already.
        if "outline" in upload and "outlineKey" not in upload:
            for unit in completed.values():
                write(metadata_record(unit))

        with TemporaryDirectory(prefix="ace-upload-") as directory:
            path = Path(directory) / "slides.pdf"
            s3.download_file(bucket, upload["objectKey"], str(path))

            from .generator import build_curriculum_two_stage

            result = build_curriculum_two_stage(
                str(path),
                outline=outline,
                completed_units=completed,
                save_outline=save_outline,
                save_unit=save_unit,
            )
        update({
            "status": "ready",
            "totalSlides": result["total_slides"],
        }, finish=True)
    except LeaseLost:
        raise
    except Exception as error:
        logger.exception("PDF processing failed for upload %s", upload["uploadId"])
        if isinstance(error, PdfReadError):
            message = "Bitte lade eine lesbare, unverschlüsselte PDF hoch."
        else:
            message = "Die Verarbeitung ist fehlgeschlagen. Bitte versuche es erneut."
        update({"status": "failed", "error": message}, finish=True)


def worker_loop(stopped, wake):
    while not stopped.is_set():
        wake.clear()
        try:
            store = StudyStore()
            processed = False
            for job in store.query(QUEUE_USER, "JOB#"):
                if stopped.is_set():
                    return
                if job["leaseUntil"] > time():
                    continue
                token = claim(store, job)
                if token is None:
                    continue
                done = Event()
                write_lock = Lock()
                heartbeat = Thread(
                    target=renew_lease, args=(store, job, token, done, stopped, write_lock), daemon=True,
                )
                heartbeat.start()
                try:
                    process_upload(store, job, token, stopped, write_lock)
                except LeaseLost:
                    logger.info("Stopped processing an upload after losing its lease")
                finally:
                    done.set()
                    heartbeat.join()
                processed = True
                break
            if processed:
                continue
        except ConfigurationError:
            pass
        except Exception:
            logger.exception("Upload worker could not process its queue")
        wake.wait(8)
