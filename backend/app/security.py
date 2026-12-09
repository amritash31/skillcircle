"""Password hashing, session tokens (JWT), CSRF tokens and cookie helpers."""
import hashlib
import hmac
import re
import secrets
import unicodedata
import uuid
from datetime import UTC, datetime, timedelta

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import Response

from app.config import get_settings

SESSION_COOKIE = "sc_session"
CSRF_COOKIE = "sc_csrf"
CSRF_HEADER = "x-csrf-token"
JWT_ALGORITHM = "HS256"

# argon2-cffi's PasswordHasher uses Argon2id by default.
_hasher = PasswordHasher()
# Verified against when the email doesn't exist so login timing doesn't reveal which emails are registered.
_DUMMY_HASH = _hasher.hash("not-a-real-password")


# ------------------------------------------------------------------ passwords
def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    try:
        return _hasher.verify(password_hash or _DUMMY_HASH, password) and password_hash is not None
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def password_needs_rehash(password_hash: str) -> bool:
    return _hasher.check_needs_rehash(password_hash)


def validate_password_strength(password: str) -> str | None:
    """Return an error message, or None if the password is acceptable."""
    s = get_settings()
    if len(password) < s.password_min_length:
        return f"Use at least {s.password_min_length} characters."
    if len(password) > 128:
        return "Use at most 128 characters."
    if not re.search(r"[A-Za-z]", password) or not re.search(r"\d", password):
        return "Include at least one letter and one number."
    return None


def normalize_email(email: str) -> str:
    return unicodedata.normalize("NFKC", email).strip().lower()


# ------------------------------------------------------------------ sessions / JWT
def _now() -> datetime:
    return datetime.now(UTC)


def create_session_jwt(session_id: uuid.UUID, user_id: uuid.UUID, expires_at: datetime) -> str:
    payload = {"sub": str(user_id), "jti": str(session_id), "iat": int(_now().timestamp()), "exp": int(expires_at.timestamp())}
    return jwt.encode(payload, get_settings().app_secret_key, algorithm=JWT_ALGORITHM)


def decode_session_jwt(token: str) -> dict | None:
    try:
        return jwt.decode(token, get_settings().app_secret_key, algorithms=[JWT_ALGORITHM], options={"require": ["exp", "jti", "sub"]})
    except jwt.PyJWTError:
        return None


def session_expiry() -> datetime:
    return _now() + timedelta(hours=get_settings().session_ttl_hours)


# ------------------------------------------------------------------ CSRF
def csrf_token_for_session(session_id: uuid.UUID | str) -> str:
    """CSRF token = HMAC(secret, session id). The client echoes it in X-CSRF-Token; the server recomputes it."""
    key = get_settings().app_secret_key.encode()
    return hmac.new(key, f"csrf:{session_id}".encode(), hashlib.sha256).hexdigest()


def csrf_matches(session_id: uuid.UUID | str, supplied: str | None) -> bool:
    return bool(supplied) and hmac.compare_digest(csrf_token_for_session(session_id), supplied)


# ------------------------------------------------------------------ cookies
def set_auth_cookies(response: Response, session_id: uuid.UUID, user_id: uuid.UUID, expires_at: datetime) -> None:
    s = get_settings()
    max_age = int((expires_at - _now()).total_seconds())
    common = dict(max_age=max_age, secure=s.use_secure_cookies, samesite=s.cookie_samesite, domain=s.cookie_domain, path="/")
    response.set_cookie(SESSION_COOKIE, create_session_jwt(session_id, user_id, expires_at), httponly=True, **common)
    # The CSRF cookie is intentionally readable by JavaScript so the SPA can copy it into a header.
    response.set_cookie(CSRF_COOKIE, csrf_token_for_session(session_id), httponly=False, **common)


def clear_auth_cookies(response: Response) -> None:
    s = get_settings()
    for name in (SESSION_COOKIE, CSRF_COOKIE):
        response.delete_cookie(name, path="/", domain=s.cookie_domain, secure=s.use_secure_cookies, samesite=s.cookie_samesite)


# ------------------------------------------------------------------ misc tokens
def new_reset_token() -> tuple[str, str]:
    """Return (raw_token_for_email, sha256_hex_to_store)."""
    raw = secrets.token_urlsafe(32)
    return raw, hash_token(raw)


def hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()
