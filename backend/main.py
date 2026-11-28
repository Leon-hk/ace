import logging
from contextlib import asynccontextmanager
from pathlib import Path
from threading import Event, Thread

from boto3.exceptions import S3UploadFailedError
from botocore.exceptions import BotoCoreError, ClientError
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from . import space_api, study_api, study_auth
from .study_store import ConfigurationError, StudyStore
from .upload_worker import worker_loop

load_dotenv(Path(__file__).with_name(".env"))
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app):
    stopped = Event()
    wake = Event()
    app.state.wake_uploads = wake
    worker = Thread(target=worker_loop, args=(stopped, wake), daemon=True)
    worker.start()
    try:
        yield
    finally:
        stopped.set()
        wake.set()


app = FastAPI(lifespan=lifespan)
app.include_router(study_auth.router)
app.include_router(study_api.router)
app.include_router(space_api.router)


@app.middleware("http")
async def prevent_api_caching(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(ConfigurationError)
async def configuration_error(request, error):
    return JSONResponse({"detail": str(error)}, status_code=503)


@app.exception_handler(RequestValidationError)
async def invalid_request(request, error):
    return JSONResponse({"detail": "Bitte prüfe deine Eingaben."}, status_code=422)


@app.exception_handler(BotoCoreError)
@app.exception_handler(ClientError)
@app.exception_handler(S3UploadFailedError)
async def aws_error(request, error):
    logger.error("AWS request failed for %s", request.url.path, exc_info=error)
    return JSONResponse({"detail": "Der AWS-Dienst ist derzeit nicht erreichbar."}, status_code=503)


@app.get("/api/curricula/gbs")
def get_gbs_curriculum():
    return study_api.gbs_curriculum(StudyStore())
