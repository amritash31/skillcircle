"""Pydantic request/response schemas. ORM objects are never returned directly."""
import re
import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field, StringConstraints, field_validator, model_validator

from app import constants as C
from app.security import validate_password_strength

_CTRL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def clean_line(v: str) -> str:
    """Single-line text: strip control characters and collapse whitespace."""
    return re.sub(r"\s+", " ", _CTRL.sub("", v)).strip()


def clean_block(v: str) -> str:
    """Multi-line text: strip control characters (keep newlines/tabs) and trim."""
    return _CTRL.sub("", v).strip()


Line = Annotated[str, AfterValidator(clean_line)]
Block = Annotated[str, AfterValidator(clean_block)]

GENDER_KEYS = tuple(k for k, _ in C.GENDER_OPTIONS)
SEXUALITY_KEYS = tuple(k for k, _ in C.SEXUALITY_OPTIONS)
AVAILABILITY_KEYS = tuple(k for k, _ in C.AVAILABILITY_OPTIONS)
ExchangeFormat = Literal["in_person", "online", "both"]
SkillLevel = Literal["beginner", "intermediate", "advanced", "expert"]
ReportReason = Literal["harassment", "spam", "fake_profile", "inappropriate_content", "unsafe_behavior", "other"]


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ============================================================ auth
class RegisterIn(BaseModel):
    email: EmailStr
    password: str
    password_confirm: str

    @field_validator("password")
    @classmethod
    def _strength(cls, v: str) -> str:
        err = validate_password_strength(v)
        if err:
            raise ValueError(err)
        return v

    @model_validator(mode="after")
    def _match(self):
        if self.password != self.password_confirm:
            raise ValueError("Passwords don't match.")
        return self


class LoginIn(BaseModel):
    email: Annotated[str, StringConstraints(min_length=3, max_length=320)]
    password: Annotated[str, StringConstraints(min_length=1, max_length=256)]


class ForgotPasswordIn(BaseModel):
    email: Annotated[str, StringConstraints(min_length=3, max_length=320)]


class ResetPasswordIn(BaseModel):
    token: Annotated[str, StringConstraints(min_length=10, max_length=200)]
    password: str
    password_confirm: str

    @field_validator("password")
    @classmethod
    def _strength(cls, v: str) -> str:
        err = validate_password_strength(v)
        if err:
            raise ValueError(err)
        return v

    @model_validator(mode="after")
    def _match(self):
        if self.password != self.password_confirm:
            raise ValueError("Passwords don't match.")
        return self


class DeleteAccountIn(BaseModel):
    password: Annotated[str, StringConstraints(min_length=1, max_length=256)]
    confirm: Literal["DELETE"]


class SessionOut(BaseModel):
    user_id: uuid.UUID
    email: str
    profile_id: uuid.UUID
    display_name: str | None
    photo_url: str | None
    onboarding_completed: bool
    is_demo: bool
    csrf_token: str


class MessageOut(BaseModel):
    message: str


# ============================================================ skills
class SkillOut(ORM):
    id: int
    name: str
    slug: str
    category: str


class SkillRef(BaseModel):
    name: Annotated[Line, StringConstraints(min_length=2, max_length=60)]


class SkillDetailIn(BaseModel):
    name: Annotated[Line, StringConstraints(min_length=2, max_length=60)]
    level: SkillLevel | None = None
    description: Annotated[Line, StringConstraints(max_length=300)] | None = None


class UserSkillOut(BaseModel):
    skill: SkillOut
    level: str | None
    description: str | None


# ============================================================ onboarding steps
class NameStep(BaseModel):
    display_name: Annotated[Line, StringConstraints(min_length=2, max_length=60)]


class BirthdateStep(BaseModel):
    date_of_birth: date
    age_confirmed: bool

    @model_validator(mode="after")
    def _adult(self):
        today = date.today()
        dob = self.date_of_birth
        age = today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))
        if age < 0 or age > 120:
            raise ValueError("Please enter a valid date of birth.")
        if age < 18:
            raise ValueError("You must be 18 or older to join the community.")
        if not self.age_confirmed:
            raise ValueError("Please confirm that you are 18 or older.")
        return self


class GenderStep(BaseModel):
    gender: Literal[GENDER_KEYS]  # type: ignore[valid-type]
    gender_custom: Annotated[Line, StringConstraints(max_length=40)] | None = None
    show_on_profile: bool = False

    @model_validator(mode="after")
    def _custom(self):
        if self.gender == "self_describe" and not (self.gender_custom or "").strip():
            raise ValueError("Please describe your gender, or choose another option.")
        return self


class SexualityStep(BaseModel):
    sexuality: Literal[SEXUALITY_KEYS] | None = None  # type: ignore[valid-type]
    sexuality_custom: Annotated[Line, StringConstraints(max_length=40)] | None = None
    show_on_profile: bool = False

    @model_validator(mode="after")
    def _custom(self):
        if self.sexuality == "self_describe" and not (self.sexuality_custom or "").strip():
            raise ValueError("Please describe, or choose another option.")
        return self


class PronounsStep(BaseModel):
    pronouns: Annotated[Line, StringConstraints(min_length=1, max_length=40)]
    show_on_profile: bool = True

    @field_validator("pronouns")
    @classmethod
    def _not_placeholder(cls, v: str) -> str:
        if v == "custom":
            raise ValueError("Please type your pronouns.")
        return v


class AboutStep(BaseModel):
    bio: Annotated[Block, StringConstraints(min_length=10, max_length=500)]


class TeachStep(BaseModel):
    skills: Annotated[list[SkillRef], Field(min_length=1, max_length=10)]


class LearnStep(BaseModel):
    skills: Annotated[list[SkillRef], Field(min_length=1, max_length=10)]


class LevelsStep(BaseModel):
    offers: Annotated[list[SkillDetailIn], Field(min_length=1, max_length=10)]
    wants: Annotated[list[SkillDetailIn], Field(max_length=10)] = []

    @model_validator(mode="after")
    def _levels_required_for_offers(self):
        for s in self.offers:
            if not s.level:
                raise ValueError(f"Please choose your experience level for {s.name}.")
        return self


class LocationStep(BaseModel):
    mode: Literal["physical", "online_only"]
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    location_label: Annotated[Line, StringConstraints(max_length=120)] | None = None
    discovery_radius_km: int = Field(default=25, ge=1, le=500)
    share_approx_location: bool = True

    @model_validator(mode="after")
    def _need_coords(self):
        if self.mode == "physical" and (self.latitude is None or self.longitude is None):
            raise ValueError("Choose your area (share your location or search for it), or pick online only.")
        return self


class FormatStep(BaseModel):
    exchange_format: ExchangeFormat


class AvailabilityStep(BaseModel):
    availability: Annotated[list[Literal[AVAILABILITY_KEYS]], Field(min_length=1, max_length=6)]  # type: ignore[valid-type]
    learning_arrangements: Annotated[Block, StringConstraints(max_length=500)] | None = None

    @field_validator("availability")
    @classmethod
    def _unique(cls, v: list[str]) -> list[str]:
        return list(dict.fromkeys(v))


class RequirementsStep(BaseModel):
    requirements: Annotated[Block, StringConstraints(max_length=500)] | None = None
    interests: Annotated[list[Annotated[Line, StringConstraints(min_length=1, max_length=30)]], Field(max_length=10)] = []


class PhotoStep(BaseModel):
    photo_choice: Literal["uploaded", "skipped"]


class VideosStep(BaseModel):
    acknowledged: bool = True


STEP_MODELS: dict[str, type[BaseModel]] = {
    "name": NameStep,
    "birthdate": BirthdateStep,
    "gender": GenderStep,
    "sexuality": SexualityStep,
    "pronouns": PronounsStep,
    "about": AboutStep,
    "teach": TeachStep,
    "learn": LearnStep,
    "levels": LevelsStep,
    "location": LocationStep,
    "format": FormatStep,
    "availability": AvailabilityStep,
    "requirements": RequirementsStep,
    "photo": PhotoStep,
    "videos": VideosStep,
}

STEP_META: list[dict] = [
    {"key": "name", "title": "What should we call you?"},
    {"key": "birthdate", "title": "When were you born?"},
    {"key": "gender", "title": "How do you identify?"},
    {"key": "sexuality", "title": "Sexuality (optional)"},
    {"key": "pronouns", "title": "Your pronouns"},
    {"key": "about", "title": "A little about you"},
    {"key": "teach", "title": "What can you teach?"},
    {"key": "learn", "title": "What do you want to learn?"},
    {"key": "levels", "title": "How experienced are you?"},
    {"key": "location", "title": "Where are you based?"},
    {"key": "format", "title": "In person, online, or both?"},
    {"key": "availability", "title": "When are you free?"},
    {"key": "requirements", "title": "Anything we should know?"},
    {"key": "photo", "title": "Add a photo"},
    {"key": "videos", "title": "Show us your skill"},
]


class OnboardingStepIn(BaseModel):
    step: Literal[tuple(STEP_MODELS.keys())]  # type: ignore[valid-type]
    data: dict = {}


class OnboardingProgressOut(BaseModel):
    steps: list[dict]
    completed_steps: list[str]
    current_step: str | None
    completed: bool
    draft: dict
    video_count: int
    missing: list[str]


# ============================================================ profile (private & public views)
class VideoOut(BaseModel):
    id: uuid.UUID
    caption: str | None
    visibility: str
    skills: list[SkillOut]
    url: str
    poster_url: str | None
    duration_seconds: float | None
    content_type: str
    size_bytes: int
    created_at: datetime


class VideoPatchIn(BaseModel):
    caption: Annotated[Line, StringConstraints(max_length=300)] | None = None
    visibility: Literal["public", "private"] | None = None
    skills: Annotated[list[SkillRef], Field(min_length=1, max_length=5)] | None = None


class VerificationOut(BaseModel):
    status: Literal["unverified", "pending", "verified", "failed"]
    provider: str | None = None
    is_simulated: bool = False
    verified_at: datetime | None = None


class OwnProfileOut(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str | None
    date_of_birth: date | None
    age: int | None
    gender: str | None
    sexuality: str | None
    pronouns: str | None
    bio: str | None
    offers: list[UserSkillOut]
    wants: list[UserSkillOut]
    exchange_format: str
    availability: list[str]
    learning_arrangements: str | None
    requirements: str | None
    interests: list[str]
    location_label: str | None
    latitude: float | None
    longitude: float | None
    has_location: bool
    discovery_radius_km: int
    photo_url: str | None
    photo_preview_url: str | None
    videos: list[VideoOut]
    verification: VerificationOut
    onboarding_completed: bool
    completed_steps: list[str]
    preferences: "PreferencesOut"
    created_at: datetime


class ProfilePatchIn(BaseModel):
    """Edit Profile. Any subset of fields; the same validation as onboarding applies."""

    display_name: Annotated[Line, StringConstraints(min_length=2, max_length=60)] | None = None
    bio: Annotated[Block, StringConstraints(min_length=10, max_length=500)] | None = None
    pronouns: Annotated[Line, StringConstraints(min_length=1, max_length=40)] | None = None
    gender: Literal[GENDER_KEYS] | None = None  # type: ignore[valid-type]
    gender_custom: Annotated[Line, StringConstraints(max_length=40)] | None = None
    sexuality: Literal[SEXUALITY_KEYS] | None = None  # type: ignore[valid-type]
    sexuality_custom: Annotated[Line, StringConstraints(max_length=40)] | None = None
    exchange_format: ExchangeFormat | None = None
    availability: Annotated[list[Literal[AVAILABILITY_KEYS]], Field(min_length=1, max_length=6)] | None = None  # type: ignore[valid-type]
    learning_arrangements: Annotated[Block, StringConstraints(max_length=500)] | None = None
    requirements: Annotated[Block, StringConstraints(max_length=500)] | None = None
    interests: Annotated[list[Annotated[Line, StringConstraints(min_length=1, max_length=30)]], Field(max_length=10)] | None = None
    offers: Annotated[list[SkillDetailIn], Field(min_length=1, max_length=10)] | None = None
    wants: Annotated[list[SkillDetailIn], Field(min_length=1, max_length=10)] | None = None
    location: LocationStep | None = None

    @model_validator(mode="after")
    def _offers_need_levels(self):
        for s in self.offers or []:
            if not s.level:
                raise ValueError(f"Please choose your experience level for {s.name}.")
        return self


class MatchOut(BaseModel):
    label: str | None
    score: int
    reciprocal: bool
    they_teach_you: list[str]
    you_teach_them: list[str]
    reasons: list[str]


class ApproxLocation(BaseModel):
    latitude: float
    longitude: float
    note: str = "Approximate area only (centre of a ~2 km grid cell), not a real address."


class PublicProfileOut(BaseModel):
    id: uuid.UUID
    display_name: str
    bio: str | None
    pronouns: str | None
    gender: str | None
    sexuality: str | None
    age: int | None
    photo_url: str | None
    photo_preview_url: str | None
    initials: str
    verification: VerificationOut
    offers: list[UserSkillOut]
    wants: list[UserSkillOut]
    exchange_format: str
    availability: list[str]
    learning_arrangements: str | None
    requirements: str | None
    interests: list[str]
    location_label: str | None
    distance_label: str | None
    distance_km: float | None
    approx_location: ApproxLocation | None
    videos: list[VideoOut]
    match: MatchOut
    has_conversation: bool = False
    is_demo: bool = False


class DiscoveryPageOut(BaseModel):
    items: list[PublicProfileOut]
    total: int
    page: int
    page_size: int
    has_more: bool
    viewer_has_location: bool
    radius_km: int


# ============================================================ safety / misc
class ReportIn(BaseModel):
    reason: ReportReason
    details: Annotated[Block, StringConstraints(max_length=1000)] | None = None
    conversation_id: uuid.UUID | None = None


class BlockedProfileOut(BaseModel):
    profile_id: uuid.UUID
    display_name: str
    blocked_at: datetime


class PreferencesOut(ORM):
    show_gender: bool
    show_sexuality: bool
    show_pronouns: bool
    show_age: bool
    show_in_discovery: bool
    share_approx_location: bool
    email_notifications: bool


class PreferencesPatchIn(BaseModel):
    show_gender: bool | None = None
    show_sexuality: bool | None = None
    show_pronouns: bool | None = None
    show_age: bool | None = None
    show_in_discovery: bool | None = None
    share_approx_location: bool | None = None
    email_notifications: bool | None = None


class FeedbackIn(BaseModel):
    category: Literal["idea", "bug", "praise", "safety", "other"] = "other"
    message: Annotated[Block, StringConstraints(min_length=5, max_length=3000)]
    contact_email: EmailStr | None = None


class VerificationStartIn(BaseModel):
    consent: bool

    @field_validator("consent")
    @classmethod
    def _must_consent(cls, v: bool) -> bool:
        if not v:
            raise ValueError("Verification only starts if you agree to it.")
        return v


class DemoVerificationResolveIn(BaseModel):
    outcome: Literal["verified", "failed"]


# ============================================================ messaging
class ParticipantOut(BaseModel):
    profile_id: uuid.UUID | None
    display_name: str
    photo_url: str | None
    initials: str
    deleted: bool = False


class ChatMessageOut(BaseModel):
    id: int
    conversation_id: uuid.UUID
    sender_is_me: bool
    body: str
    created_at: datetime


class ConversationOut(BaseModel):
    id: uuid.UUID
    other: ParticipantOut
    last_message: ChatMessageOut | None
    unread_count: int
    can_send: bool
    blocked_by_me: bool
    blocked_me: bool
    updated_at: datetime


class ConversationCreateIn(BaseModel):
    profile_id: uuid.UUID
    message: Annotated[Block, StringConstraints(min_length=1, max_length=2000)] | None = None


class MessageCreateIn(BaseModel):
    body: Annotated[Block, StringConstraints(min_length=1, max_length=2000)]


class MessagesPageOut(BaseModel):
    items: list[ChatMessageOut]
    has_more_before: bool
    other_last_read_message_id: int


class UnreadCountOut(BaseModel):
    unread: int


OwnProfileOut.model_rebuild()
