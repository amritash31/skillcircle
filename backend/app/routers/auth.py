"""Registration, login, logout, session restore, password reset."""
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.deps import AuthContext, get_auth, get_optional_auth
from app.email import send_email
from app.errors import ApiError, bad_request, conflict, unauthorized
from app.models import PasswordResetToken, Profile, User, UserPreferences, UserSession
from app.ratelimit import rate_limit
from app.schemas import ForgotPasswordIn, LoginIn, MessageOut, RegisterIn, ResetPasswordIn, SessionOut
from app.security import (
    clear_auth_cookies,
    csrf_token_for_session,
    hash_password,
    hash_token,
    new_reset_token,
    normalize_email,
    password_needs_rehash,
    session_expiry,
    set_auth_cookies,
    verify_password,
)
from app.services.profiles import media_url

router = APIRouter(prefix="/auth", tags=["auth"])


def _session_out(user: User, profile: Profile, session: UserSession) -> SessionOut:
    return SessionOut(
        user_id=user.id,
        email=user.email,
        profile_id=profile.id,
        display_name=profile.display_name,
        photo_url=media_url(profile.photo_media_id, "thumb"),
        onboarding_completed=profile.onboarding_completed,
        is_demo=user.is_demo,
        csrf_token=csrf_token_for_session(session.id),
    )


def _start_session(db: Session, request: Request, response: Response, user: User) -> UserSession:
    session = UserSession(user_id=user.id, expires_at=session_expiry(), user_agent=(request.headers.get("user-agent") or "")[:255] or None)
    db.add(session)
    db.flush()
    set_auth_cookies(response, session.id, user.id, session.expires_at)
    return session


@router.post("/register", response_model=SessionOut, status_code=201, dependencies=[rate_limit("register", 10, 3600)])
def register(body: RegisterIn, request: Request, response: Response, db: Session = Depends(get_db)):
    normalized = normalize_email(body.email)
    if db.scalar(select(User.id).where(User.email_normalized == normalized)):
        raise conflict("An account with this email already exists. Try logging in instead.", code="email_taken")
    user = User(email=body.email.strip(), email_normalized=normalized, password_hash=hash_password(body.password))
    user.profile = Profile()
    user.preferences = UserPreferences()
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise conflict("An account with this email already exists. Try logging in instead.", code="email_taken") from None
    session = _start_session(db, request, response, user)
    db.commit()
    return _session_out(user, user.profile, session)


@router.post("/login", response_model=SessionOut, dependencies=[rate_limit("login", 10, 300)])
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email_normalized == normalize_email(body.email)))
    ok = verify_password(body.password, user.password_hash if user else None)
    if not user or not ok or not user.is_active:
        raise unauthorized("That email and password don't match. Please try again.", code="invalid_credentials")
    if password_needs_rehash(user.password_hash):
        user.password_hash = hash_password(body.password)
    user.last_login_at = datetime.now(UTC)
    session = _start_session(db, request, response, user)
    profile = db.scalar(select(Profile).where(Profile.user_id == user.id))
    if profile is None:
        profile = Profile(user_id=user.id)
        db.add(profile)
        db.flush()
    db.commit()
    return _session_out(user, profile, session)


@router.post("/logout", response_model=MessageOut)
def logout(response: Response, ctx: AuthContext | None = Depends(get_optional_auth), db: Session = Depends(get_db)):
    if ctx:
        ctx.session.revoked_at = datetime.now(UTC)
        db.commit()
    clear_auth_cookies(response)
    return MessageOut(message="You've been logged out.")


@router.get("/me", response_model=SessionOut)
def me(ctx: AuthContext = Depends(get_auth), db: Session = Depends(get_db)):
    profile = db.scalar(select(Profile).where(Profile.user_id == ctx.user.id))
    if profile is None:
        profile = Profile(user_id=ctx.user.id)
        db.add(profile)
        db.commit()
    return _session_out(ctx.user, profile, ctx.session)


@router.post("/forgot-password", response_model=MessageOut, dependencies=[rate_limit("forgot", 5, 3600)])
def forgot_password(body: ForgotPasswordIn, db: Session = Depends(get_db)):
    generic = MessageOut(message="If an account exists for that email, we've sent a link to reset the password.")
    user = db.scalar(select(User).where(User.email_normalized == normalize_email(body.email)))
    if not user or not user.is_active:
        return generic  # same response either way: don't reveal which emails are registered
    s = get_settings()
    now = datetime.now(UTC)
    db.execute(update(PasswordResetToken).where(PasswordResetToken.user_id == user.id, PasswordResetToken.used_at.is_(None)).values(used_at=now))
    raw, hashed = new_reset_token()
    db.add(PasswordResetToken(user_id=user.id, token_hash=hashed, expires_at=now + timedelta(minutes=s.password_reset_ttl_minutes)))
    db.commit()
    link = f"{s.frontend_origin.rstrip('/')}/reset-password?token={raw}"
    send_email(
        user.email,
        f"Reset your {s.app_name} password",
        f"Hi,\n\nSomeone (hopefully you) asked to reset the password for your {s.app_name} account.\n"
        f"Open this link within {s.password_reset_ttl_minutes} minutes to choose a new one:\n\n{link}\n\n"
        "If you didn't ask for this, you can ignore this email — your password hasn't changed.\n",
    )
    return generic


@router.post("/reset-password", response_model=MessageOut, dependencies=[rate_limit("reset", 10, 3600)])
def reset_password(body: ResetPasswordIn, db: Session = Depends(get_db)):
    now = datetime.now(UTC)
    token = db.scalar(select(PasswordResetToken).where(PasswordResetToken.token_hash == hash_token(body.token)))
    if not token or token.used_at is not None or token.expires_at <= now:
        raise bad_request("invalid_reset_token", "This reset link is invalid or has expired. Please request a new one.")
    user = db.get(User, token.user_id)
    if not user:
        raise ApiError(400, "invalid_reset_token", "This reset link is invalid or has expired. Please request a new one.")
    user.password_hash = hash_password(body.password)
    token.used_at = now
    # A password reset signs the account out everywhere.
    db.execute(update(UserSession).where(UserSession.user_id == user.id, UserSession.revoked_at.is_(None)).values(revoked_at=now))
    db.commit()
    return MessageOut(message="Your password has been updated. You can log in now.")
