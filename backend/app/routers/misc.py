"""Health, public config, preferences, feedback and account deletion."""
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Response
from sqlalchemy import select, text, update
from sqlalchemy.orm import Session

from app import constants as C
from app.config import get_settings
from app.db import get_db
from app.deps import AuthContext, get_auth, get_current_user, get_optional_auth
from app.errors import unauthorized, unprocessable
from app.models import Feedback, Profile, ProfileMedia, User, UserPreferences, UserSession
from app.ratelimit import rate_limit
from app.schemas import DeleteAccountIn, FeedbackIn, MessageOut, PreferencesOut, PreferencesPatchIn
from app.security import clear_auth_cookies, verify_password
from app.services import media as media_svc
from app.services.onboarding import get_prefs
from app.storage import delete_keys, get_storage

router = APIRouter(tags=["misc"])


@router.get("/health")
def health(db: Session = Depends(get_db)):
    db.execute(text("select 1"))
    return {"status": "ok", "database": "ok", "time": datetime.now(UTC).isoformat()}


@router.get("/config")
def public_config():
    """Non-secret values the frontend needs (option lists, limits, feature flags)."""
    s = get_settings()
    return {
        "app_name": s.app_name,
        "demo_mode": s.demo_mode,
        "donation_url": s.donation_url or None,
        "verification_provider": s.verification_provider,
        "verification_is_simulated": s.verification_provider == "demo",
        "limits": {
            "max_image_mb": s.max_image_size_mb,
            "max_video_mb": s.max_video_size_mb,
            "max_video_seconds": s.max_video_duration_seconds,
            "video_formats": sorted(s.video_formats),
            "max_videos": s.max_videos_per_user,
            "password_min_length": s.password_min_length,
        },
        "options": {
            "genders": [{"value": k, "label": v} for k, v in C.GENDER_OPTIONS],
            "sexualities": [{"value": k, "label": v} for k, v in C.SEXUALITY_OPTIONS],
            "pronouns": [{"value": k, "label": v} for k, v in C.PRONOUN_OPTIONS],
            "availability": [{"value": k, "label": v} for k, v in C.AVAILABILITY_OPTIONS],
            "exchange_formats": [{"value": k, "label": v} for k, v in C.EXCHANGE_FORMATS],
            "skill_levels": [{"value": k, "label": v} for k, v in C.SKILL_LEVELS],
            "skill_categories": [{"value": k, "label": v} for k, v in C.SKILL_CATEGORIES],
            "report_reasons": [{"value": k, "label": v} for k, v in C.REPORT_REASONS],
            "feedback_categories": [{"value": k, "label": v} for k, v in C.FEEDBACK_CATEGORIES],
        },
    }


# ------------------------------------------------------------------ preferences
@router.get("/preferences", response_model=PreferencesOut)
def get_preferences(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    prefs = get_prefs(db, user.id)
    db.commit()
    return prefs


@router.patch("/preferences", response_model=PreferencesOut)
def patch_preferences(body: PreferencesPatchIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    prefs = get_prefs(db, user.id)
    for field, value in body.model_dump(exclude_unset=True).items():
        if value is not None:
            setattr(prefs, field, value)
    db.commit()
    return prefs


# ------------------------------------------------------------------ feedback
@router.post("/feedback", response_model=MessageOut, status_code=201, dependencies=[rate_limit("feedback", 10, 3600)])
def submit_feedback(body: FeedbackIn, ctx: AuthContext | None = Depends(get_optional_auth), db: Session = Depends(get_db)):
    """Open to signed-out visitors too (the footer link works before login)."""
    db.add(Feedback(user_id=ctx.user.id if ctx else None, category=body.category, message=body.message, contact_email=str(body.contact_email) if body.contact_email else None))
    db.commit()
    return MessageOut(message="Thank you — we read every message.")


# ------------------------------------------------------------------ account deletion
@router.delete("/account", response_model=MessageOut)
def delete_account(body: DeleteAccountIn, response: Response, ctx: AuthContext = Depends(get_auth), db: Session = Depends(get_db)):
    """Permanently delete the account, profile, skills, videos, messages you sent, and stored files."""
    user = ctx.user
    if not verify_password(body.password, user.password_hash):
        raise unprocessable("That password isn't right, so we haven't deleted anything.", code="invalid_password", details=[{"field": "password", "message": "Incorrect password."}])
    media_rows = db.scalars(select(ProfileMedia).where(ProfileMedia.user_id == user.id)).all()
    keys: list[str | None] = []
    for m in media_rows:
        keys.extend(media_svc.media_keys(m))
    # Break the profile -> media FK before the cascade removes both.
    db.execute(update(Profile).where(Profile.user_id == user.id).values(photo_media_id=None))
    db.delete(user)  # cascades: profile, skills, media rows, videos, sessions, prefs, blocks, dismissals, messages, participation
    db.commit()
    delete_keys(keys)
    # Remove anything left under the user's folders (also tidies empty local directories).
    storage = get_storage()
    for sub in ("photos", "videos"):
        storage.delete_prefix(f"{sub}/{user.id}/")
    clear_auth_cookies(response)
    return MessageOut(message="Your account and data have been deleted.")
