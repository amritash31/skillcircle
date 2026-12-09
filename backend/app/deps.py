"""FastAPI dependencies: authentication, CSRF enforcement and onboarding gate."""
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.errors import ApiError, forbidden, unauthorized
from app.models import Profile, User, UserSession
from app.security import CSRF_HEADER, SESSION_COOKIE, csrf_matches, decode_session_jwt

UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


@dataclass
class AuthContext:
    user: User
    session: UserSession


def _load_auth(request: Request, db: Session) -> AuthContext | None:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        return None
    claims = decode_session_jwt(token)
    if not claims:
        return None
    try:
        session_id = uuid.UUID(claims["jti"])
        user_id = uuid.UUID(claims["sub"])
    except (ValueError, KeyError):
        return None
    session = db.get(UserSession, session_id)
    now = datetime.now(UTC)
    if not session or session.user_id != user_id or session.revoked_at is not None or session.expires_at <= now:
        return None
    user = db.get(User, user_id)
    if not user or not user.is_active:
        return None
    return AuthContext(user=user, session=session)


def _enforce_csrf(request: Request, ctx: AuthContext) -> None:
    if request.method in UNSAFE_METHODS and not csrf_matches(ctx.session.id, request.headers.get(CSRF_HEADER)):
        raise ApiError(403, "csrf_failed", "Your session security token is missing or invalid. Please refresh the page and try again.")


def get_auth(request: Request, db: Session = Depends(get_db)) -> AuthContext:
    ctx = _load_auth(request, db)
    if not ctx:
        raise unauthorized()
    _enforce_csrf(request, ctx)
    return ctx


def get_optional_auth(request: Request, db: Session = Depends(get_db)) -> AuthContext | None:
    ctx = _load_auth(request, db)
    if ctx:
        _enforce_csrf(request, ctx)
    return ctx


def get_current_user(ctx: AuthContext = Depends(get_auth)) -> User:
    return ctx.user


def get_current_profile(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Profile:
    profile = db.scalar(select(Profile).where(Profile.user_id == user.id))
    if profile is None:  # should not happen (created at registration) but self-heal
        profile = Profile(user_id=user.id)
        db.add(profile)
        db.commit()
    return profile


def require_onboarded(profile: Profile = Depends(get_current_profile)) -> Profile:
    """Gate for community features. Onboarding can only be completed through the server-side checks."""
    if not profile.onboarding_completed:
        raise forbidden("Please finish setting up your profile first.", code="onboarding_incomplete")
    return profile
