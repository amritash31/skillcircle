"""Explainable skill matching.

No ML and no hidden scoring: a match is described by plain-language reasons that the UI
shows to the user. Rules, in order of importance:

1. Reciprocal  — they teach something you want AND you teach something they want.
2. One-way     — they teach something you want, or want something you teach.
3. Compatible exchange format (in person / online) and overlapping availability.
4. Being close by (when both share a location).

Search never *requires* a match; the score is only used to order results.
"""
from dataclasses import dataclass, field


@dataclass
class Person:
    offers: dict[int, str] = field(default_factory=dict)  # skill_id -> skill name
    wants: dict[int, str] = field(default_factory=dict)
    exchange_format: str = "both"
    availability: set[str] = field(default_factory=set)


@dataclass
class MatchResult:
    label: str | None
    score: int
    reciprocal: bool
    they_teach_you: list[str]
    you_teach_them: list[str]
    reasons: list[str]


AVAILABILITY_NAMES = {
    "weekday_mornings": "weekday mornings",
    "weekday_afternoons": "weekday afternoons",
    "weekday_evenings": "weekday evenings",
    "weekends": "weekends",
    "flexible": "flexible times",
}


def formats_compatible(a: str, b: str) -> bool:
    return not ((a == "in_person" and b == "online") or (a == "online" and b == "in_person"))


def _join(names: list[str]) -> str:
    if len(names) <= 2:
        return " and ".join(names)
    return ", ".join(names[:-1]) + " and " + names[-1]


def compute_match(me: Person, other: Person, distance_km: float | None) -> MatchResult:
    they_teach_you = sorted(name for sid, name in other.offers.items() if sid in me.wants)
    you_teach_them = sorted(name for sid, name in me.offers.items() if sid in other.wants)
    reciprocal = bool(they_teach_you and you_teach_them)

    reasons: list[str] = []
    score = 0
    if they_teach_you:
        reasons.append(f"They can teach {_join(they_teach_you)}, which you want to learn.")
    if you_teach_them:
        reasons.append(f"They want to learn {_join(you_teach_them)}, which you can teach.")

    if reciprocal:
        score += 60 + 10 * (min(len(they_teach_you) + len(you_teach_them), 4) - 2)
        label = "Strong reciprocal match"
    elif they_teach_you or you_teach_them:
        score += 30 + 5 * (min(len(they_teach_you) + len(you_teach_them), 3) - 1)
        label = "Good skill match"
    else:
        label = None

    if formats_compatible(me.exchange_format, other.exchange_format):
        score += 10
        if me.exchange_format != "in_person" and other.exchange_format != "in_person" and (they_teach_you or you_teach_them):
            reasons.append("You're both open to learning online.")
    elif they_teach_you or you_teach_them:
        reasons.append("One of you prefers in person and the other online, so you'd need to agree on a format.")

    shared = sorted((me.availability & other.availability) - {"flexible"})
    if shared:
        score += 5
        reasons.append(f"You're both free {_join([AVAILABILITY_NAMES.get(s, s) for s in shared])}.")
    elif "flexible" in me.availability or "flexible" in other.availability:
        score += 2

    if distance_km is not None and distance_km <= 10 and formats_compatible(me.exchange_format, other.exchange_format) and (me.exchange_format != "online" and other.exchange_format != "online"):
        score += 5
        reasons.append("They're nearby, so meeting in person is realistic.")

    return MatchResult(label, min(score, 100), reciprocal, they_teach_you, you_teach_them, reasons)
