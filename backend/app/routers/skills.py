"""Skill catalogue: browse, popular suggestions, and autocomplete search."""
from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.models import Skill, User, UserSkill
from app.schemas import SkillOut
from app.services.skills import slugify

router = APIRouter(prefix="/skills", tags=["skills"])


def _like(term: str) -> str:
    return "%" + term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


@router.get("", response_model=list[SkillOut])
def list_skills(
    category: str | None = Query(None, max_length=40),
    popular: bool = False,
    limit: int = Query(60, ge=1, le=200),
    offset: int = Query(0, ge=0),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """The catalogue (optionally by category). `popular=true` orders by how many members use a skill."""
    stmt = select(Skill)
    if category:
        stmt = stmt.where(Skill.category == category)
    if popular:
        used = select(UserSkill.skill_id, func.count().label("n")).group_by(UserSkill.skill_id).subquery()
        stmt = stmt.join(used, used.c.skill_id == Skill.id).order_by(used.c.n.desc(), Skill.name)
    else:
        stmt = stmt.order_by(Skill.category, Skill.name)
    return db.scalars(stmt.limit(limit).offset(offset)).all()


@router.get("/search", response_model=list[SkillOut])
def search_skills(q: str = Query(..., min_length=1, max_length=60), limit: int = Query(10, ge=1, le=30), _: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Autocomplete: prefix matches first, then substring matches."""
    term = q.strip()
    if not term:
        return []
    prefix = Skill.name.ilike(_like(term)[1:], escape="\\")  # strip leading % -> prefix match
    stmt = (
        select(Skill)
        .where(Skill.name.ilike(_like(term), escape="\\") | (Skill.slug == slugify(term)))
        .order_by(prefix.desc(), func.length(Skill.name), Skill.name)
        .limit(limit)
    )
    return db.scalars(stmt).all()
