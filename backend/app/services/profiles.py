"""Building API views of profiles: the private "own" view and the privacy-filtered public view."""
import uuid
from collections import defaultdict
from datetime import date

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app import constants as C
from app.models import (
    Block,
    Conversation,
    ConversationParticipant,
    Profile,
    SkillVideo,
    User,
    UserPreferences,
    UserSkill,
)
from app.services import geo
from app.services.matching import Person, compute_match
from app.verification import PROVIDERS

_GENDER_LABELS = dict(C.GENDER_OPTIONS)
_SEXUALITY_LABELS = dict(C.SEXUALITY_OPTIONS)


# ------------------------------------------------------------------ small helpers
def media_url(media_id: uuid.UUID | None, variant: str) -> str | None:
    return f"/api/media/{media_id}?variant={variant}" if media_id else None


def initials(name: str | None) -> str:
    parts = [p for p in (name or "").split() if p]
    if not parts:
        return "?"
    return (parts[0][0] + (parts[1][0] if len(parts) > 1 else "")).upper()


def age_from(dob: date | None) -> int | None:
    if not dob:
        return None
    t = date.today()
    return t.year - dob.year - ((t.month, t.day) < (dob.month, dob.day))


def display_option(value: str | None, labels: dict[str, str]) -> str | None:
    """Stored value is an option key (-> label) or free text the user typed (-> shown as-is)."""
    if value is None:
        return None
    return labels.get(value, value)


def is_simulated_provider(name: str | None) -> bool:
    cls = PROVIDERS.get(name or "")
    return bool(cls and cls.is_simulated)


def verification_view(profile: Profile) -> dict:
    return {
        "status": profile.verification_status,
        "provider": profile.verification_provider if profile.verification_status == "verified" else None,
        "is_simulated": profile.verification_status == "verified" and is_simulated_provider(profile.verification_provider),
        "verified_at": profile.verified_at if profile.verification_status == "verified" else None,
    }


def skill_view(us: UserSkill) -> dict:
    return {
        "skill": {"id": us.skill.id, "name": us.skill.name, "slug": us.skill.slug, "category": us.skill.category},
        "level": us.level,
        "description": us.description,
    }


def video_view(v: SkillVideo) -> dict:
    return {
        "id": v.id,
        "caption": v.caption,
        "visibility": v.visibility,
        "skills": [{"id": s.id, "name": s.name, "slug": s.slug, "category": s.category} for s in v.skills],
        "url": media_url(v.media_id, "file"),
        "poster_url": media_url(v.media_id, "poster") if v.media.thumb_key else None,
        "duration_seconds": v.media.duration_seconds,
        "content_type": v.media.content_type,
        "size_bytes": v.media.size_bytes,
        "created_at": v.created_at,
    }


def load_skills(db: Session, user_ids: list[uuid.UUID]) -> dict[uuid.UUID, dict[str, list[UserSkill]]]:
    out: dict[uuid.UUID, dict[str, list[UserSkill]]] = defaultdict(lambda: {"offer": [], "want": []})
    if not user_ids:
        return out
    rows = db.scalars(select(UserSkill).where(UserSkill.user_id.in_(user_ids)).order_by(UserSkill.id))
    for us in rows:
        out[us.user_id][us.kind].append(us)
    return out


def load_videos(db: Session, user_ids: list[uuid.UUID], *, public_only: bool) -> dict[uuid.UUID, list[SkillVideo]]:
    out: dict[uuid.UUID, list[SkillVideo]] = defaultdict(list)
    if not user_ids:
        return out
    q = select(SkillVideo).where(SkillVideo.user_id.in_(user_ids)).order_by(SkillVideo.created_at)
    if public_only:
        q = q.where(SkillVideo.visibility == "public")
    for v in db.scalars(q):
        out[v.user_id].append(v)
    return out


def person_from(profile: Profile, skills: dict[str, list[UserSkill]]) -> Person:
    return Person(
        offers={us.skill_id: us.skill.name for us in skills["offer"]},
        wants={us.skill_id: us.skill.name for us in skills["want"]},
        exchange_format=profile.exchange_format,
        availability=set(profile.availability or []),
    )


# ------------------------------------------------------------------ own (private) view
def own_profile_view(db: Session, user: User, profile: Profile) -> dict:
    skills = load_skills(db, [user.id])[user.id]
    videos = load_videos(db, [user.id], public_only=False)[user.id]
    prefs = db.get(UserPreferences, user.id)
    return {
        "id": profile.id,
        "email": user.email,
        "display_name": profile.display_name,
        "date_of_birth": profile.date_of_birth,
        "age": age_from(profile.date_of_birth),
        "gender": profile.gender,
        "sexuality": profile.sexuality,
        "pronouns": profile.pronouns,
        "bio": profile.bio,
        "offers": [skill_view(s) for s in skills["offer"]],
        "wants": [skill_view(s) for s in skills["want"]],
        "exchange_format": profile.exchange_format,
        "availability": list(profile.availability or []),
        "learning_arrangements": profile.learning_arrangements,
        "requirements": profile.requirements,
        "interests": list(profile.interests or []),
        "location_label": profile.location_label,
        "latitude": profile.latitude,
        "longitude": profile.longitude,
        "has_location": profile.latitude is not None and profile.longitude is not None,
        "discovery_radius_km": profile.discovery_radius_km,
        "photo_url": media_url(profile.photo_media_id, "thumb"),
        "photo_preview_url": media_url(profile.photo_media_id, "preview"),
        "videos": [video_view(v) for v in videos],
        "verification": {
            "status": profile.verification_status,
            "provider": profile.verification_provider,
            "is_simulated": is_simulated_provider(profile.verification_provider) and profile.verification_status == "verified",
            "verified_at": profile.verified_at,
        },
        "onboarding_completed": profile.onboarding_completed,
        "completed_steps": list(profile.completed_steps or []),
        "preferences": prefs,
        "created_at": profile.created_at,
    }


# ------------------------------------------------------------------ public view
def blocked_user_ids(db: Session, user_id: uuid.UUID) -> set[uuid.UUID]:
    """Everyone who blocked `user_id` or whom `user_id` blocked (blocks hide people in both directions)."""
    rows = db.execute(select(Block.blocker_id, Block.blocked_id).where(or_(Block.blocker_id == user_id, Block.blocked_id == user_id)))
    ids: set[uuid.UUID] = set()
    for a, b in rows:
        ids.add(b if a == user_id else a)
    return ids


def existing_conversation_partner_ids(db: Session, user_id: uuid.UUID, candidate_ids: list[uuid.UUID]) -> set[uuid.UUID]:
    if not candidate_ids:
        return set()
    mine = select(ConversationParticipant.conversation_id).where(ConversationParticipant.user_id == user_id)
    rows = db.scalars(
        select(ConversationParticipant.user_id).where(
            ConversationParticipant.conversation_id.in_(mine), ConversationParticipant.user_id.in_(candidate_ids)
        )
    )
    return set(rows)


def public_profile_views(
    db: Session, viewer: Profile, targets: list[tuple[Profile, float | None]]
) -> list[dict]:
    """Privacy-filtered views of other members, in the order given.

    `targets` carries the (already computed) distance in km, which is only ever exposed as a coarse label.
    """
    if not targets:
        return []
    user_ids = [p.user_id for p, _ in targets]
    skills = load_skills(db, [viewer.user_id, *user_ids])
    videos = load_videos(db, user_ids, public_only=True)
    prefs = {p.user_id: p for p in db.scalars(select(UserPreferences).where(UserPreferences.user_id.in_(user_ids)))}
    users = {u.id: u for u in db.scalars(select(User).where(User.id.in_(user_ids)))}
    talked = existing_conversation_partner_ids(db, viewer.user_id, user_ids)
    me = person_from(viewer, skills[viewer.user_id])

    out = []
    for profile, distance_km in targets:
        pref = prefs.get(profile.user_id)
        share_loc = bool(pref.share_approx_location) if pref else False
        has_coords = profile.latitude is not None and profile.longitude is not None
        loc_visible = share_loc and has_coords
        match = compute_match(me, person_from(profile, skills[profile.user_id]), distance_km if loc_visible else None)
        gender = display_option(profile.gender, _GENDER_LABELS) if pref and pref.show_gender and profile.gender != "prefer_not_to_say" else None
        sexuality = display_option(profile.sexuality, _SEXUALITY_LABELS) if pref and pref.show_sexuality and profile.sexuality != "prefer_not_to_say" else None
        approx = None
        if loc_visible:
            alat, alng = geo.approx_coords(profile.latitude, profile.longitude)  # type: ignore[arg-type]
            approx = {"latitude": alat, "longitude": alng}
        out.append(
            {
                "id": profile.id,
                "display_name": profile.display_name or "Community member",
                "bio": profile.bio,
                "pronouns": profile.pronouns if pref and pref.show_pronouns else None,
                "gender": gender,
                "sexuality": sexuality,
                "age": age_from(profile.date_of_birth) if pref and pref.show_age else None,
                "photo_url": media_url(profile.photo_media_id, "thumb"),
                "photo_preview_url": media_url(profile.photo_media_id, "preview"),
                "initials": initials(profile.display_name),
                "verification": verification_view(profile),
                "offers": [skill_view(s) for s in skills[profile.user_id]["offer"]],
                "wants": [skill_view(s) for s in skills[profile.user_id]["want"]],
                "exchange_format": profile.exchange_format,
                "availability": list(profile.availability or []),
                "learning_arrangements": profile.learning_arrangements,
                "requirements": profile.requirements,
                "interests": list(profile.interests or []),
                "location_label": profile.location_label if loc_visible else None,
                "distance_label": geo.distance_label(distance_km) if loc_visible else None,
                "distance_km": round(distance_km, 1) if (loc_visible and distance_km is not None) else None,
                "approx_location": approx,
                "videos": [video_view(v) for v in videos[profile.user_id]],
                "match": {
                    "label": match.label,
                    "score": match.score,
                    "reciprocal": match.reciprocal,
                    "they_teach_you": match.they_teach_you,
                    "you_teach_them": match.you_teach_them,
                    "reasons": match.reasons,
                },
                "has_conversation": profile.user_id in talked,
                "is_demo": bool(users.get(profile.user_id) and users[profile.user_id].is_demo),
            }
        )
    return out


def can_view_member(db: Session, viewer_user_id: uuid.UUID, target_profile: Profile) -> bool:
    """A member's public content is visible to other signed-in members unless hidden, unfinished or blocked."""
    if target_profile.user_id == viewer_user_id:
        return True
    if not target_profile.onboarding_completed:
        return False
    if target_profile.user_id in blocked_user_ids(db, viewer_user_id):
        return False
    pref = db.get(UserPreferences, target_profile.user_id)
    if pref is not None and not pref.show_in_discovery:
        # Hidden from discovery, but people you're already talking to can still open the profile.
        return conversation_exists_between(db, viewer_user_id, target_profile.user_id) is not None
    return True


def conversation_exists_between(db: Session, a: uuid.UUID, b: uuid.UUID) -> Conversation | None:
    key = pair_key(a, b)
    return db.scalar(select(Conversation).where(Conversation.pair_key == key))


def pair_key(a: uuid.UUID, b: uuid.UUID) -> str:
    x, y = sorted([str(a), str(b)])
    return f"{x}:{y}"
