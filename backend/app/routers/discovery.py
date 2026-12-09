"""Nearby discovery, search, and member-safety actions (dismiss / block / report)."""
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import and_, delete, exists, or_, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user, require_onboarded
from app.errors import not_found, unprocessable
from app.models import Block, DismissedProfile, Profile, Report, Skill, User, UserPreferences, UserSkill
from app.ratelimit import rate_limit
from app.schemas import BlockedProfileOut, DiscoveryPageOut, MessageOut, ReportIn
from app.services import geo
from app.services.matching import compute_match
from app.services.profiles import blocked_user_ids, load_skills, person_from, public_profile_views
from app.services.skills import slugify

router = APIRouter(tags=["discovery"])

CANDIDATE_CAP = 500  # profiles scored per request; see README "Scaling notes"


def _like(term: str) -> str:
    return "%" + term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def _skill_exists(kind: str | None, *, text: str | None = None, category: str | None = None):
    conds = [UserSkill.user_id == Profile.user_id, UserSkill.skill_id == Skill.id]
    if kind:
        conds.append(UserSkill.kind == kind)
    if text:
        conds.append(or_(Skill.name.ilike(_like(text), escape="\\"), Skill.slug == slugify(text)))
    if category:
        conds.append(Skill.category == category)
    return exists().where(and_(*conds))


@router.get("/discovery", response_model=DiscoveryPageOut)
def discover(
    q: str | None = Query(None, max_length=80, description="Search people, skills and keywords"),
    teaches: str | None = Query(None, max_length=60, description="People who can teach this skill"),
    wants: str | None = Query(None, max_length=60, description="People who want to learn this skill"),
    category: str | None = Query(None, max_length=40),
    format: Literal["in_person", "online"] | None = None,
    availability: str | None = Query(None, max_length=30),
    radius_km: int | None = Query(None, ge=1, le=500),
    lat: float | None = Query(None, ge=-90, le=90, description="Search from here instead of your saved area (not saved)"),
    lng: float | None = Query(None, ge=-180, le=180),
    sort: Literal["best", "distance", "newest"] = "best",
    page: int = Query(1, ge=1, le=100),
    page_size: int = Query(12, ge=1, le=48),
    viewer: Profile = Depends(require_onboarded),
    db: Session = Depends(get_db),
):
    if (lat is None) != (lng is None):
        raise unprocessable("Send both lat and lng, or neither.")
    vlat, vlng = (lat, lng) if lat is not None else (viewer.latitude, viewer.longitude)
    viewer_has_loc = vlat is not None and vlng is not None
    radius = radius_km or viewer.discovery_radius_km
    me = viewer.user_id

    excluded = blocked_user_ids(db, me) | set(db.scalars(select(DismissedProfile.dismissed_user_id).where(DismissedProfile.user_id == me)))

    dist_col = geo.haversine_sql(vlat, vlng, Profile.latitude, Profile.longitude) if viewer_has_loc else None
    candidate_has_loc = and_(Profile.latitude.isnot(None), Profile.longitude.isnot(None), UserPreferences.share_approx_location.is_(True))

    nearby = None
    if viewer_has_loc:
        min_lat, max_lat, min_lng, max_lng = geo.bounding_box(vlat, vlng, radius)  # type: ignore[arg-type]
        box = [Profile.latitude.between(min_lat, max_lat)]
        if min_lng is not None and max_lng is not None:
            box.append(Profile.longitude.between(min_lng, max_lng))
        nearby = and_(candidate_has_loc, Profile.exchange_format.in_(["in_person", "both"]), *box, dist_col <= radius)
    viewer_online = viewer.exchange_format in ("online", "both")
    online_ok = Profile.exchange_format.in_(["online", "both"]) if (viewer_online or format == "online") else None

    if format == "in_person":
        reach = nearby
    elif format == "online":
        reach = online_ok
    else:
        parts = [c for c in (nearby, online_ok) if c is not None]
        reach = or_(*parts) if parts else None
    if reach is None:  # e.g. an in-person-only member with no location: nothing is reachable yet
        return DiscoveryPageOut(items=[], total=0, page=page, page_size=page_size, has_more=False, viewer_has_location=viewer_has_loc, radius_km=radius)

    conds = [
        Profile.onboarding_completed.is_(True),
        User.is_active.is_(True),
        UserPreferences.show_in_discovery.is_(True),
        Profile.user_id != me,
        reach,
    ]
    if excluded:
        conds.append(Profile.user_id.notin_(excluded))
    if q and q.strip():
        term = q.strip()
        conds.append(or_(Profile.display_name.ilike(_like(term), escape="\\"), Profile.bio.ilike(_like(term), escape="\\"), _skill_exists(None, text=term)))
    if teaches and teaches.strip():
        conds.append(_skill_exists("offer", text=teaches.strip()))
    if wants and wants.strip():
        conds.append(_skill_exists("want", text=wants.strip()))
    if category:
        conds.append(_skill_exists("offer" if teaches else ("want" if wants else None), category=category))
    if availability:
        conds.append(Profile.availability.contains([availability]))

    cols = [Profile] + ([dist_col.label("distance_km")] if dist_col is not None else [])
    stmt = select(*cols).join(User, User.id == Profile.user_id).join(UserPreferences, UserPreferences.user_id == Profile.user_id).where(*conds)
    order = []
    if dist_col is not None:
        order.append(dist_col.asc().nulls_last())
    order.append(Profile.created_at.desc())
    rows = db.execute(stmt.order_by(*order).limit(CANDIDATE_CAP)).all()

    candidates: list[tuple[Profile, float | None]] = [(r[0], (float(r[1]) if viewer_has_loc and r[1] is not None else None)) for r in rows]

    if sort == "best":
        skills = load_skills(db, [me, *[p.user_id for p, _ in candidates]])
        mine = person_from(viewer, skills[me])
        scored = []
        for p, d in candidates:
            m = compute_match(mine, person_from(p, skills[p.user_id]), d)
            scored.append((-m.score, d if d is not None else 1e9, -p.created_at.timestamp(), p, d))
        scored.sort(key=lambda t: t[:3])
        candidates = [(p, d) for *_, p, d in scored]
    elif sort == "newest":
        candidates.sort(key=lambda t: -t[0].created_at.timestamp())
    # sort == "distance": already ordered by the query

    total = len(candidates)
    start = (page - 1) * page_size
    window = candidates[start : start + page_size]
    return DiscoveryPageOut(
        items=public_profile_views(db, viewer, window),
        total=total,
        page=page,
        page_size=page_size,
        has_more=start + page_size < total,
        viewer_has_location=viewer_has_loc,
        radius_km=radius,
    )


@router.post("/discovery/reset-dismissed", response_model=MessageOut)
def reset_dismissed(user: User = Depends(get_current_user), _: Profile = Depends(require_onboarded), db: Session = Depends(get_db)):
    db.execute(delete(DismissedProfile).where(DismissedProfile.user_id == user.id))
    db.commit()
    return MessageOut(message="People you passed on will show up in Discover again.")


# ------------------------------------------------------------------ safety actions
def _target(db: Session, viewer: Profile, profile_id: uuid.UUID) -> Profile:
    target = db.get(Profile, profile_id)
    if target is None or not target.onboarding_completed:
        raise not_found("We couldn't find that profile.")
    if target.user_id == viewer.user_id:
        raise unprocessable("You can't do that to your own profile.")
    return target


@router.post("/profiles/{profile_id}/dismiss", response_model=MessageOut)
def dismiss(profile_id: uuid.UUID, viewer: Profile = Depends(require_onboarded), db: Session = Depends(get_db)):
    """'Not interested': hides the profile from your Discover feed (persisted)."""
    target = _target(db, viewer, profile_id)
    if not db.scalar(select(DismissedProfile.id).where(DismissedProfile.user_id == viewer.user_id, DismissedProfile.dismissed_user_id == target.user_id)):
        db.add(DismissedProfile(user_id=viewer.user_id, dismissed_user_id=target.user_id))
        db.commit()
    return MessageOut(message="Got it — we won't show you this profile again.")


@router.post("/profiles/{profile_id}/block", response_model=MessageOut)
def block(profile_id: uuid.UUID, viewer: Profile = Depends(require_onboarded), db: Session = Depends(get_db)):
    target = _target(db, viewer, profile_id)
    if not db.scalar(select(Block.id).where(Block.blocker_id == viewer.user_id, Block.blocked_id == target.user_id)):
        db.add(Block(blocker_id=viewer.user_id, blocked_id=target.user_id))
        db.commit()
    return MessageOut(message="Blocked. You won't see each other or be able to message.")


@router.delete("/profiles/{profile_id}/block", response_model=MessageOut)
def unblock(profile_id: uuid.UUID, viewer: Profile = Depends(require_onboarded), db: Session = Depends(get_db)):
    target = db.get(Profile, profile_id)
    if target is None:
        raise not_found("We couldn't find that profile.")
    db.execute(delete(Block).where(Block.blocker_id == viewer.user_id, Block.blocked_id == target.user_id))
    db.commit()
    return MessageOut(message="Unblocked.")


@router.post("/profiles/{profile_id}/report", response_model=MessageOut, status_code=201, dependencies=[rate_limit("report", 10, 3600)])
def report(profile_id: uuid.UUID, body: ReportIn, viewer: Profile = Depends(require_onboarded), db: Session = Depends(get_db)):
    target = _target(db, viewer, profile_id)
    db.add(Report(reporter_id=viewer.user_id, reported_id=target.user_id, conversation_id=body.conversation_id, reason=body.reason, details=body.details))
    db.commit()
    return MessageOut(message="Thank you. Our community team will review this report.")


@router.get("/blocks", response_model=list[BlockedProfileOut])
def list_blocks(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.execute(
        select(Block, Profile).join(Profile, Profile.user_id == Block.blocked_id).where(Block.blocker_id == user.id).order_by(Block.created_at.desc())
    ).all()
    return [BlockedProfileOut(profile_id=p.id, display_name=p.display_name or "Community member", blocked_at=b.created_at) for b, p in rows]
