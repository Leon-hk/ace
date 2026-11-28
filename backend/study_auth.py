from hashlib import scrypt, sha256
from hmac import compare_digest
from secrets import token_bytes, token_urlsafe
from time import time
from uuid import uuid4

from botocore.exceptions import ClientError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from .study_store import StudyStore, key

router = APIRouter(prefix="/api/auth")
COOKIE_NAME = "ace_session"
SESSION_SECONDS = 30 * 24 * 60 * 60


class Credentials(BaseModel):
    username: str = Field(min_length=3, max_length=32, pattern=r"^[A-Za-z0-9_.-]+$")
    password: str = Field(min_length=12, max_length=128)


def password_hash(password, salt):
    return scrypt(password.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=64 * 1024**2)


def session_partition(token):
    return f"AUTH#SESSION#{sha256(token.encode()).hexdigest()}"


def user_session(request: Request, store: StudyStore = Depends(StudyStore)):
    token = request.cookies.get(COOKIE_NAME)
    if not token or len(token) != 43:
        raise HTTPException(401, "Bitte melde dich an.")
    session = store.get(session_partition(token), "SESSION")
    if not session or session["expiresAt"] <= time():
        raise HTTPException(401, "Bitte melde dich an.")
    return session


def create_session(request, response, store, user):
    token = token_urlsafe(32)
    store.put({
        **key(session_partition(token), "SESSION"),
        "accountId": user["accountId"],
        "username": user["username"],
        "expiresAt": int(time()) + SESSION_SECONDS,
    })
    response.set_cookie(
        COOKIE_NAME, token, httponly=True, samesite="strict",
        secure=request.url.scheme == "https", max_age=SESSION_SECONDS,
    )
    return {"username": user["username"]}


@router.post("/register", status_code=201)
def register(
    credentials: Credentials, request: Request, response: Response,
    store: StudyStore = Depends(StudyStore),
):
    username = credentials.username.lower()
    salt = token_bytes(16)
    user = {
        **key(f"AUTH#USER#{username}", "ACCOUNT"),
        "accountId": str(uuid4()),
        "username": username,
        "salt": salt.hex(),
        "passwordHash": password_hash(credentials.password, salt).hex(),
    }
    try:
        store.put(user)
    except ClientError as error:
        if error.response["Error"]["Code"] == "ConditionalCheckFailedException":
            raise HTTPException(409, "Dieser Benutzername ist bereits vergeben.") from error
        raise
    return create_session(request, response, store, user)


@router.post("/login")
def login(
    credentials: Credentials, request: Request, response: Response,
    store: StudyStore = Depends(StudyStore),
):
    user = store.get(f"AUTH#USER#{credentials.username.lower()}", "ACCOUNT")
    salt = bytes.fromhex(user["salt"]) if user else bytes(16)
    hashed = password_hash(credentials.password, salt).hex()
    if not compare_digest(hashed, user["passwordHash"] if user else "0" * 128) or not user:
        raise HTTPException(401, "Benutzername oder Passwort ist falsch.")
    return create_session(request, response, store, user)


@router.get("/me")
def current_user(session: dict = Depends(user_session)):
    return {"username": session["username"]}


@router.post("/logout", status_code=204)
def logout(request: Request, store: StudyStore = Depends(StudyStore)):
    token = request.cookies.get(COOKIE_NAME)
    if token and len(token) == 43:
        store.delete(session_partition(token), "SESSION")
    response = Response(status_code=204)
    response.delete_cookie(COOKIE_NAME, path="/")
    return response
