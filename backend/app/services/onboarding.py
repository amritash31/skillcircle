"""Onboarding state machine.

Each step is validated by its Pydantic model (schemas.STEP_MODELS) and written straight into the
profile, so progress is autosaved and survives refreshes/logins. `profiles.onboarding_completed`
is ONLY ever set by `complete_onboarding`, which re-checks every requirement against the database
(including that at least one video is stored), so calling the API directly can't skip anything.
"""
from datetime import UTC, datetime

from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.errors import ApiError, unprocessable
from app.models import Profile, SkillVideo, User, UserPreferences, UserSkill
from app.schemas import (
    STEP_META,
    STEP_MODELS,
    AboutStep,
    AvailabilityStep,
    BirthdateStep,
    FormatStep,
    GenderStep,
    LearnStep,
    LevelsStep,
    LocationStep,
    NameStep,
    PhotoStep,
    PronounsStep,
    RequirementsStep,
    SexualityStep,
    TeachStep,
    VideosStep,
)
from app.constants import GENDER_OPTIONS, SEXUALITY_OPTIONS
from app.services.profiles import age_from, load_skills
from app.services.skills import SkillInput, set_user_skills, update_skill_details

_GENDER_KEYS = {k for k, _ in GENDER_OPTIONS}
_SEXUALITY_KEYS = {k for k, _ in SEXUALITY_OPTIONS}


def get_prefs(db: Session, user_id) -> UserPreferences:
    prefs = db.get(UserPreferences, user_id)
    if prefs is None:
        prefs = UserPreferences(user_id=user_id)
        db.add(prefs)
        db.flush()
    return prefs


def video_count(db: Session, user_id) -> int:
    return db.scalar(select(func.count()).select_from(SkillVideo).where(SkillVideo.user_id == user_id)) or 0


# ------------------------------------------------------------------ individual steps (also reused by PATCH /profiles/me)
def apply_name(profile: Profile, d: NameStep) -> None:
    profile.display_name = d.display_name


def apply_birthdate(profile: Profile, d: BirthdateStep) -> None:
    profile.date_of_birth = d.date_of_birth
    profile.age_confirmed = d.age_confirmed


def apply_gender(db: Session, profile: Profile, gender: str, custom: str | None, show: bool | None) -> None:
    profile.gender = (custom or "").strip() if gender == "self_describe" else gender
    if show is not None:
        get_prefs(db, profile.user_id).show_gender = show


def apply_sexuality(db: Session, profile: Profile, sexuality: str | None, custom: str | None, show: bool | None) -> None:
    profile.sexuality = (custom or "").strip() if sexuality == "self_describe" else sexuality
    if show is not None:
        get_prefs(db, profile.user_id).show_sexuality = show


def apply_pronouns(db: Session, profile: Profile, d: PronounsStep) -> None:
    profile.pronouns = d.pronouns
    get_prefs(db, profile.user_id).show_pronouns = d.show_on_profile


def apply_location(db: Session, profile: Profile, d: LocationStep) -> None:
    prefs = get_prefs(db, profile.user_id)
    profile.discovery_radius_km = d.discovery_radius_km
    if d.mode == "physical":
        profile.latitude = round(d.latitude, 5)  # type: ignore[arg-type]
        profile.longitude = round(d.longitude, 5)  # type: ignore[arg-type]
        profile.location_label = d.location_label
        prefs.share_approx_location = d.share_approx_location
    else:
        profile.latitude = profile.longitude = None
        profile.location_label = None
        profile.exchange_format = "online"  # nobody can meet in person with someone who has no location


def apply_format(profile: Profile, d: FormatStep) -> None:
    has_loc = profile.latitude is not None and profile.longitude is not None
    if d.exchange_format != "online" and not has_loc:
        raise unprocessable("You chose online only for your location, so pick Online here — or go back and add your area.", details=[{"field": "exchange_format", "message": "Online is the only option without a location."}])
    profile.exchange_format = d.exchange_format


def apply_availability(profile: Profile, d: AvailabilityStep) -> None:
    profile.availability = list(d.availability)
    if d.learning_arrangements is not None:
        profile.learning_arrangements = d.learning_arrangements or None


def apply_requirements(profile: Profile, d: RequirementsStep) -> None:
    profile.requirements = d.requirements or None
    profile.interests = list(dict.fromkeys(d.interests))


# ------------------------------------------------------------------ dispatcher
def apply_step(db: Session, user: User, profile: Profile, step: str, raw: dict) -> None:
    model = STEP_MODELS[step]
    try:
        d = model.model_validate(raw)
    except ValidationError as exc:  # -> structured 422 with the first problem as the headline message
        fields = [{"field": ".".join(str(p) for p in e["loc"]), "message": e["msg"].removeprefix("Value error, ")} for e in exc.errors()]
        raise ApiError(422, "validation_error", fields[0]["message"] if fields else "Invalid information.", fields) from None

    if isinstance(d, NameStep):
        apply_name(profile, d)
    elif isinstance(d, BirthdateStep):
        apply_birthdate(profile, d)
    elif isinstance(d, GenderStep):
        apply_gender(db, profile, d.gender, d.gender_custom, d.show_on_profile)
    elif isinstance(d, SexualityStep):
        apply_sexuality(db, profile, d.sexuality, d.sexuality_custom, d.show_on_profile)
    elif isinstance(d, PronounsStep):
        apply_pronouns(db, profile, d)
    elif isinstance(d, AboutStep):
        profile.bio = d.bio
    elif isinstance(d, TeachStep):
        set_user_skills(db, user.id, "offer", [SkillInput(s.name) for s in d.skills])
    elif isinstance(d, LearnStep):
        set_user_skills(db, user.id, "want", [SkillInput(s.name) for s in d.skills])
    elif isinstance(d, LevelsStep):
        update_skill_details(db, user.id, "offer", [SkillInput(s.name, s.level, s.description) for s in d.offers])
        update_skill_details(db, user.id, "want", [SkillInput(s.name, s.level, s.description) for s in d.wants])
    elif isinstance(d, LocationStep):
        apply_location(db, profile, d)
    elif isinstance(d, FormatStep):
        apply_format(profile, d)
    elif isinstance(d, AvailabilityStep):
        apply_availability(profile, d)
    elif isinstance(d, RequirementsStep):
        apply_requirements(profile, d)
    elif isinstance(d, PhotoStep):
        if d.photo_choice == "uploaded" and not profile.photo_media_id:
            raise unprocessable("Upload a photo first, or choose to skip this step.")
    elif isinstance(d, VideosStep):
        if video_count(db, user.id) < 1:
            raise ApiError(422, "video_required", "Please upload at least one skill video before continuing.")
    mark_step(profile, step)


def mark_step(profile: Profile, step: str) -> None:
    steps = list(profile.completed_steps or [])
    if step not in steps:
        steps.append(step)
    profile.completed_steps = steps  # reassign so SQLAlchemy sees the JSONB change


# ------------------------------------------------------------------ progress & completion
def missing_steps(db: Session, user: User, profile: Profile) -> list[str]:
    """Steps whose requirements are not (or no longer) satisfied, judged from stored data."""
    done = set(profile.completed_steps or [])
    skills = load_skills(db, [user.id])[user.id]
    offers, wants = skills["offer"], skills["want"]
    has_loc = profile.latitude is not None and profile.longitude is not None
    age = age_from(profile.date_of_birth)
    checks = {
        "name": bool(profile.display_name),
        "birthdate": bool(profile.age_confirmed and age is not None and age >= 18),
        "gender": bool(profile.gender),
        "sexuality": "sexuality" in done,  # optional value, but the step must have been seen
        "pronouns": bool(profile.pronouns),
        "about": bool(profile.bio and len(profile.bio) >= 10),
        "teach": len(offers) >= 1,
        "learn": len(wants) >= 1,
        "levels": len(offers) >= 1 and all(o.level for o in offers),
        "location": "location" in done and (has_loc or profile.exchange_format == "online"),
        "format": "format" in done and (has_loc or profile.exchange_format == "online"),
        "availability": bool(profile.availability),
        "requirements": "requirements" in done,  # optional content, step must have been seen
        "photo": "photo" in done,  # photo itself is optional
        "videos": video_count(db, user.id) >= 1,
    }
    return [m["key"] for m in STEP_META if not checks[m["key"]]]


def draft_values(db: Session, user: User, profile: Profile) -> dict:
    skills = load_skills(db, [user.id])[user.id]
    prefs = get_prefs(db, user.id)
    done = set(profile.completed_steps or [])
    g, s = profile.gender, profile.sexuality
    has_loc = profile.latitude is not None and profile.longitude is not None
    return {
        "name": {"display_name": profile.display_name or ""},
        "birthdate": {"date_of_birth": profile.date_of_birth.isoformat() if profile.date_of_birth else "", "age_confirmed": profile.age_confirmed},
        "gender": {
            "gender": None if not g else (g if g in _GENDER_KEYS else "self_describe"),
            "gender_custom": g if g and g not in _GENDER_KEYS else "",
            "show_on_profile": prefs.show_gender,
        },
        "sexuality": {
            "sexuality": None if not s else (s if s in _SEXUALITY_KEYS else "self_describe"),
            "sexuality_custom": s if s and s not in _SEXUALITY_KEYS else "",
            "show_on_profile": prefs.show_sexuality,
        },
        "pronouns": {"pronouns": profile.pronouns or "", "show_on_profile": prefs.show_pronouns},
        "about": {"bio": profile.bio or ""},
        "teach": {"skills": [{"name": o.skill.name} for o in skills["offer"]]},
        "learn": {"skills": [{"name": w.skill.name} for w in skills["want"]]},
        "levels": {
            "offers": [{"name": o.skill.name, "level": o.level, "description": o.description or ""} for o in skills["offer"]],
            "wants": [{"name": w.skill.name, "level": w.level, "description": w.description or ""} for w in skills["want"]],
        },
        "location": {
            "mode": "physical" if has_loc else ("online_only" if "location" in done else None),
            "latitude": profile.latitude,
            "longitude": profile.longitude,
            "location_label": profile.location_label or "",
            "discovery_radius_km": profile.discovery_radius_km,
            "share_approx_location": prefs.share_approx_location,
        },
        "format": {"exchange_format": profile.exchange_format},
        "availability": {"availability": list(profile.availability or []), "learning_arrangements": profile.learning_arrangements or ""},
        "requirements": {"requirements": profile.requirements or "", "interests": list(profile.interests or [])},
        "photo": {"photo_choice": "uploaded" if profile.photo_media_id else ("skipped" if "photo" in done else None)},
        "videos": {},
    }


def progress(db: Session, user: User, profile: Profile) -> dict:
    missing = missing_steps(db, user, profile)
    missing_set = set(missing)
    steps = [{**m, "completed": m["key"] not in missing_set} for m in STEP_META]
    return {
        "steps": steps,
        "completed_steps": [k for k in (m["key"] for m in STEP_META) if k not in missing_set],
        "current_step": missing[0] if missing else None,
        "completed": profile.onboarding_completed,
        "draft": draft_values(db, user, profile),
        "video_count": video_count(db, user.id),
        "missing": missing,
    }


def complete_onboarding(db: Session, user: User, profile: Profile) -> None:
    missing = missing_steps(db, user, profile)
    if missing:
        titles = {m["key"]: m["title"] for m in STEP_META}
        raise ApiError(
            422,
            "onboarding_incomplete",
            "A few steps still need your attention before your profile can go live.",
            [{"step": k, "title": titles[k]} for k in missing],
        )
    if not profile.onboarding_completed:
        profile.onboarding_completed = True
        profile.onboarding_completed_at = datetime.now(UTC)
