"""Own profile (edit, photo, videos, verification) and the public view of other members.

NOTE: the `/me...` routes are declared before `/{profile_id}` so "me" is never parsed as an id.
"""
import json
import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, File, Form, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.deps import get_current_profile, get_current_user, require_onboarded
from app.errors import ApiError, conflict, forbidden, not_found, unprocessable
from app.models import Profile, ProfileMedia, SkillVideo, User, UserSkill, VerificationRequest
from app.ratelimit import rate_limit
from app.schemas import (
    DemoVerificationResolveIn,
    MessageOut,
    OwnProfileOut,
    ProfilePatchIn,
    PublicProfileOut,
    VerificationOut,
    VerificationStartIn,
    VideoOut,
    VideoPatchIn,
    clean_line,
)
from app.services import geo, media as media_svc, onboarding as onb
from app.services.profiles import (
    can_view_member,
    is_simulated_provider,
    own_profile_view,
    public_profile_views,
    video_view,
)
from app.services.skills import SkillInput, set_user_skills, slugify
from app.storage import delete_keys
from app.verification import get_provider

router = APIRouter(prefix="/profiles", tags=["profiles"])


# ================================================================== own profile
@router.get("/me", response_model=OwnProfileOut)
def get_my_profile(user: User = Depends(get_current_user), profile: Profile = Depends(get_current_profile), db: Session = Depends(get_db)):
    return own_profile_view(db, user, profile)


@router.patch("/me", response_model=OwnProfileOut)
def patch_my_profile(body: ProfilePatchIn, user: User = Depends(get_current_user), profile: Profile = Depends(get_current_profile), db: Session = Depends(get_db)):
    """Edit Profile. Only the fields you send are changed; validation matches onboarding."""
    from app.schemas import AvailabilityStep, FormatStep, RequirementsStep

    sent = body.model_fields_set
    if "display_name" in sent and body.display_name is not None:
        profile.display_name = body.display_name
    if "bio" in sent and body.bio is not None:
        profile.bio = body.bio
    if "pronouns" in sent and body.pronouns is not None:
        if body.pronouns == "custom":
            raise unprocessable("Please type your pronouns.")
        profile.pronouns = body.pronouns
    if "gender" in sent and body.gender is not None:
        if body.gender == "self_describe" and not (body.gender_custom or "").strip():
            raise unprocessable("Please describe your gender, or choose another option.")
        onb.apply_gender(db, profile, body.gender, body.gender_custom, None)
    if "sexuality" in sent:
        if body.sexuality == "self_describe" and not (body.sexuality_custom or "").strip():
            raise unprocessable("Please describe, or choose another option.")
        onb.apply_sexuality(db, profile, body.sexuality, body.sexuality_custom, None)
    if "location" in sent and body.location is not None:
        onb.apply_location(db, profile, body.location)  # before format, which depends on it
        onb.mark_step(profile, "location")
    if "exchange_format" in sent and body.exchange_format is not None:
        onb.apply_format(profile, FormatStep(exchange_format=body.exchange_format))
        onb.mark_step(profile, "format")
    if "availability" in sent and body.availability is not None:
        onb.apply_availability(profile, AvailabilityStep(availability=body.availability, learning_arrangements=body.learning_arrangements))
    elif "learning_arrangements" in sent:
        profile.learning_arrangements = body.learning_arrangements or None
    if "requirements" in sent or "interests" in sent:
        onb.apply_requirements(
            profile,
            RequirementsStep(
                requirements=body.requirements if "requirements" in sent else profile.requirements,
                interests=body.interests if body.interests is not None else list(profile.interests or []),
            ),
        )
    if "offers" in sent and body.offers is not None:
        set_user_skills(db, user.id, "offer", [SkillInput(s.name, s.level, s.description) for s in body.offers], keep_existing_details=False)
    if "wants" in sent and body.wants is not None:
        set_user_skills(db, user.id, "want", [SkillInput(s.name, s.level, s.description) for s in body.wants], keep_existing_details=False)

    if profile.onboarding_completed:
        missing = onb.missing_steps(db, user, profile)
        if missing:  # an edit must never leave a live profile incomplete
            db.rollback()
            raise unprocessable("That change would leave your profile incomplete.", code="profile_incomplete", details=[{"step": m} for m in missing])
    db.commit()
    return own_profile_view(db, user, profile)


# ------------------------------------------------------------------ photo
@router.post("/me/photo", response_model=OwnProfileOut, dependencies=[rate_limit("upload_photo", 20, 3600)])
async def upload_photo(file: UploadFile = File(...), user: User = Depends(get_current_user), profile: Profile = Depends(get_current_profile), db: Session = Depends(get_db)):
    s = get_settings()
    path = await media_svc.spool_upload(file, s.max_image_bytes, s.max_image_size_mb)
    try:
        size = path.stat().st_size
        old = db.get(ProfileMedia, profile.photo_media_id) if profile.photo_media_id else None
        media = media_svc.store_photo(db, user.id, path, file.filename, file.content_type, size)
        profile.photo_media_id = media.id
        old_keys = media_svc.media_keys(old) if old else []
        if old:
            db.flush()
            db.delete(old)
        try:
            db.commit()
        except Exception:
            db.rollback()
            delete_keys(media_svc.media_keys(media))
            raise
        delete_keys(old_keys)
    finally:
        path.unlink(missing_ok=True)
    return own_profile_view(db, user, profile)


@router.delete("/me/photo", response_model=OwnProfileOut)
def delete_photo(user: User = Depends(get_current_user), profile: Profile = Depends(get_current_profile), db: Session = Depends(get_db)):
    if profile.photo_media_id:
        media = db.get(ProfileMedia, profile.photo_media_id)
        keys = media_svc.media_keys(media) if media else []
        profile.photo_media_id = None
        db.flush()
        if media:
            db.delete(media)
        db.commit()
        delete_keys(keys)
    return own_profile_view(db, user, profile)


# ------------------------------------------------------------------ videos
def _parse_skill_names(raw: str) -> list[str]:
    raw = (raw or "").strip()
    names: list = []
    if raw.startswith("["):
        try:
            names = json.loads(raw)
        except json.JSONDecodeError:
            raise unprocessable("Couldn't read the list of skills for this video.") from None
    else:
        names = [p for p in raw.split(",")]
    cleaned = [clean_line(n) for n in names if isinstance(n, str) and clean_line(n)]
    return list(dict.fromkeys(cleaned))


def _skills_for_video(db: Session, user_id: uuid.UUID, names: list[str]):
    if not 1 <= len(names) <= 5:
        raise unprocessable("Link each video to between 1 and 5 of the skills you can teach.", details=[{"field": "skills", "message": "Choose at least one skill."}])
    offered = {us.skill.slug: us.skill for us in db.scalars(select(UserSkill).where(UserSkill.user_id == user_id, UserSkill.kind == "offer"))}
    if not offered:
        raise unprocessable("Add the skills you can teach first, then link your video to them.", code="skills_required")
    result = []
    for n in names:
        sk = offered.get(slugify(n))
        if sk is None:
            raise unprocessable(f"'{n}' isn't one of the skills you can teach. Link videos to skills from your 'teach' list.", details=[{"field": "skills", "message": f"Unknown skill: {n}"}])
        result.append(sk)
    return result


@router.get("/me/videos", response_model=list[VideoOut])
def list_my_videos(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    vids = db.scalars(select(SkillVideo).where(SkillVideo.user_id == user.id).order_by(SkillVideo.created_at))
    return [video_view(v) for v in vids]


@router.post("/me/videos", response_model=VideoOut, status_code=201, dependencies=[rate_limit("upload_video", 20, 3600)])
async def upload_video(
    file: UploadFile = File(...),
    skills: str = Form(""),
    caption: str | None = Form(None),
    visibility: str = Form("public"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    s = get_settings()
    if visibility not in ("public", "private"):
        raise unprocessable("Visibility must be 'public' or 'private'.")
    cap = clean_line(caption) if caption else None
    if cap and len(cap) > 300:
        raise unprocessable("Captions can be at most 300 characters.")
    skill_objs = _skills_for_video(db, user.id, _parse_skill_names(skills))
    count = onb.video_count(db, user.id)
    if count >= s.max_videos_per_user:
        raise conflict(f"You can have up to {s.max_videos_per_user} videos. Remove one to add another.", code="video_limit")

    path = await media_svc.spool_upload(file, s.max_video_bytes, s.max_video_size_mb)
    try:
        size = path.stat().st_size
        media = media_svc.store_video(db, user.id, path, file.filename, file.content_type, size)
        video = SkillVideo(user_id=user.id, media_id=media.id, caption=cap or None, visibility=visibility)
        video.skills = skill_objs
        db.add(video)
        try:
            db.commit()
        except Exception:
            db.rollback()
            delete_keys(media_svc.media_keys(media))
            raise
    finally:
        path.unlink(missing_ok=True)
    db.refresh(video)
    return video_view(video)


def _own_video(db: Session, user_id: uuid.UUID, video_id: uuid.UUID) -> SkillVideo:
    v = db.scalar(select(SkillVideo).where(SkillVideo.id == video_id, SkillVideo.user_id == user_id))
    if v is None:
        raise not_found("We couldn't find that video.")
    return v


@router.patch("/me/videos/{video_id}", response_model=VideoOut)
def patch_video(video_id: uuid.UUID, body: VideoPatchIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    v = _own_video(db, user.id, video_id)
    sent = body.model_fields_set
    if "caption" in sent:
        v.caption = body.caption or None
    if "visibility" in sent and body.visibility:
        v.visibility = body.visibility
    if "skills" in sent and body.skills is not None:
        v.skills = _skills_for_video(db, user.id, [sk.name for sk in body.skills])
    db.commit()
    db.refresh(v)
    return video_view(v)


@router.delete("/me/videos/{video_id}", response_model=MessageOut)
def delete_video(video_id: uuid.UUID, user: User = Depends(get_current_user), profile: Profile = Depends(get_current_profile), db: Session = Depends(get_db)):
    v = _own_video(db, user.id, video_id)
    if profile.onboarding_completed and onb.video_count(db, user.id) <= 1:
        raise conflict("Every profile needs at least one skill video. Upload a new one first, then remove this one.", code="last_video")
    media = v.media
    keys = media_svc.media_keys(media)
    db.delete(v)
    db.flush()
    db.delete(media)
    db.commit()
    delete_keys(keys)
    return MessageOut(message="Video deleted.")


# ------------------------------------------------------------------ verification
def _verification_payload(profile: Profile, note: str | None = None) -> dict:
    s = get_settings()
    simulated = is_simulated_provider(profile.verification_provider or s.verification_provider)
    return {
        "status": profile.verification_status,
        "provider": profile.verification_provider,
        "is_simulated": simulated and profile.verification_status in ("pending", "verified", "failed"),
        "verified_at": profile.verified_at,
        "note": note,
        "provider_available": s.verification_provider,
        "can_simulate_result": bool(s.demo_mode and s.verification_provider == "demo" and profile.verification_status == "pending"),
    }


@router.get("/me/verification")
def get_verification(profile: Profile = Depends(get_current_profile)):
    return _verification_payload(profile)


@router.post("/me/verification")
def start_verification(body: VerificationStartIn, user: User = Depends(get_current_user), profile: Profile = Depends(get_current_profile), db: Session = Depends(get_db)):
    """Consent-based verification request. Nothing is verified unless the configured provider confirms it."""
    if profile.verification_status == "pending":
        raise conflict("Your verification is already in progress.", code="verification_pending")
    if profile.verification_status == "verified":
        raise conflict("Your profile is already verified.", code="already_verified")
    provider = get_provider()
    result = provider.start(user_id=str(user.id))
    now = datetime.now(UTC)
    db.add(VerificationRequest(user_id=user.id, provider=provider.name, status="pending", consent_at=now, external_ref=result.external_ref))
    profile.verification_status = "pending"
    profile.verification_provider = provider.name
    profile.verified_at = None
    db.commit()
    return _verification_payload(profile, result.note)


@router.post("/me/verification/demo-resolve")
def demo_resolve_verification(body: DemoVerificationResolveIn, profile: Profile = Depends(get_current_profile), db: Session = Depends(get_db)):
    """DEMO MODE ONLY: lets you see both outcomes locally. It does not verify anyone's identity."""
    s = get_settings()
    if not (s.demo_mode and s.verification_provider == "demo"):
        raise forbidden("Simulated verification is only available in demo mode.", code="demo_only")
    req = db.scalar(
        select(VerificationRequest).where(VerificationRequest.user_id == profile.user_id, VerificationRequest.status == "pending").order_by(VerificationRequest.created_at.desc())
    )
    if profile.verification_status != "pending" or req is None or req.provider != "demo":
        raise conflict("There's no pending demo verification to resolve.", code="nothing_pending")
    now = datetime.now(UTC)
    req.status, req.resolved_at, req.result_note = body.outcome, now, "Simulated demo result (no real check)."
    profile.verification_status = body.outcome
    profile.verified_at = now if body.outcome == "verified" else None
    db.commit()
    return _verification_payload(profile, "Simulated demo result. No real identity check took place.")


@router.delete("/me/verification")
def delete_verification_data(profile: Profile = Depends(get_current_profile), db: Session = Depends(get_db)):
    """Delete your verification requests and reset your status (the deletion route promised in the UI)."""
    for r in db.scalars(select(VerificationRequest).where(VerificationRequest.user_id == profile.user_id)):
        db.delete(r)
    profile.verification_status, profile.verification_provider, profile.verified_at = "unverified", None, None
    db.commit()
    return _verification_payload(profile, "Your verification records were deleted.")


# ================================================================== public profile
@router.get("/{profile_id}", response_model=PublicProfileOut)
def get_public_profile(profile_id: uuid.UUID, viewer: Profile = Depends(require_onboarded), db: Session = Depends(get_db)):
    target = db.get(Profile, profile_id)
    if target is None or not can_view_member(db, viewer.user_id, target):
        raise not_found("We couldn't find that profile.")
    distance = None
    if (
        target.user_id != viewer.user_id
        and None not in (viewer.latitude, viewer.longitude, target.latitude, target.longitude)
    ):
        distance = geo.haversine_km(viewer.latitude, viewer.longitude, target.latitude, target.longitude)  # type: ignore[arg-type]
    return public_profile_views(db, viewer, [(target, distance)])[0]
