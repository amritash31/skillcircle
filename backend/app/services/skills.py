"""Skill catalogue helpers: canonical slugs, get-or-create, and replacing a user's skill list."""
import re
import unicodedata
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.errors import unprocessable
from app.models import Skill, UserSkill


def slugify(name: str) -> str:
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    s = s.lower().replace("+", " plus ").replace("#", " sharp ").replace("&", " and ")
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s[:80]


def get_or_create_skill(db: Session, name: str) -> Skill:
    slug = slugify(name)
    if not slug:
        raise unprocessable("Skill names need at least one letter or number.")
    skill = db.scalar(select(Skill).where(Skill.slug == slug))
    if skill:
        return skill
    skill = Skill(name=name.strip()[:60], slug=slug, category="other", is_custom=True)
    try:
        with db.begin_nested():
            db.add(skill)
            db.flush()
    except IntegrityError:  # created concurrently
        skill = db.scalar(select(Skill).where(Skill.slug == slug))
        assert skill is not None
    return skill


@dataclass
class SkillInput:
    name: str
    level: str | None = None
    description: str | None = None


def set_user_skills(db: Session, user_id, kind: str, items: list[SkillInput], *, keep_existing_details: bool = True) -> None:
    """Replace the user's `kind` ('offer'|'want') skill list with `items`, preserving details for skills that remain."""
    existing = {us.skill_id: us for us in db.scalars(select(UserSkill).where(UserSkill.user_id == user_id, UserSkill.kind == kind))}
    wanted: dict[int, SkillInput] = {}
    for item in items:
        skill = get_or_create_skill(db, item.name)
        wanted.setdefault(skill.id, item)
    for skill_id, us in list(existing.items()):
        if skill_id not in wanted:
            db.delete(us)
    for skill_id, item in wanted.items():
        us = existing.get(skill_id)
        if us is None:
            db.add(UserSkill(user_id=user_id, skill_id=skill_id, kind=kind, level=item.level, description=item.description))
        else:
            if item.level is not None or not keep_existing_details:
                us.level = item.level
            if item.description is not None or not keep_existing_details:
                us.description = item.description
    db.flush()


def update_skill_details(db: Session, user_id, kind: str, items: list[SkillInput]) -> None:
    """Set level/description on skills the user already has; unknown skills are an error."""
    existing = {us.skill.slug: us for us in db.scalars(select(UserSkill).where(UserSkill.user_id == user_id, UserSkill.kind == kind))}
    for item in items:
        us = existing.get(slugify(item.name))
        if us is None:
            raise unprocessable(f"'{item.name}' isn't in your {'teach' if kind == 'offer' else 'learn'} list yet — go back and add it first.")
        us.level = item.level
        us.description = item.description
    db.flush()
