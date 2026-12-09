"""Application settings, loaded from environment variables / backend/.env.

Required for the app to start: DATABASE_URL, APP_SECRET_KEY.
Everything else has a safe development default or is an optional integration.
"""
from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent

_INSECURE_DEFAULT_SECRET = "dev-only-insecure-secret-change-me"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"), env_file_encoding="utf-8", extra="ignore"
    )

    # --- Branding (name is configurable) ---
    app_name: str = "SkillCircle"
    donation_url: str = ""  # optional; empty means "donations not configured yet"

    # --- Core ---
    environment: str = "development"  # development | test | production
    database_url: str = "postgresql+psycopg://skillcircle:skillcircle_dev@localhost:5432/skillcircle"
    app_secret_key: str = _INSECURE_DEFAULT_SECRET
    frontend_origin: str = "http://localhost:5173"
    extra_cors_origins: str = ""  # comma separated

    # --- Sessions / cookies ---
    session_ttl_hours: int = 24 * 7
    cookie_secure: bool | None = None  # None => True only in production
    cookie_samesite: str = "lax"
    cookie_domain: str | None = None

    # --- Passwords / reset ---
    password_min_length: int = 10
    password_reset_ttl_minutes: int = 30

    # --- Storage & uploads ---
    storage_backend: str = "local"  # local | s3 (any S3-compatible service)
    s3_bucket: str = ""
    s3_region: str | None = None
    s3_endpoint_url: str | None = None  # set for R2 / MinIO / B2; leave empty for AWS
    s3_access_key_id: str | None = None  # empty => boto3 default credential chain
    s3_secret_access_key: str | None = None
    s3_key_prefix: str = ""  # optional folder inside the bucket
    s3_addressing_style: str = "auto"  # use "path" for MinIO
    upload_dir: str = str(BACKEND_DIR / "uploads")
    max_image_size_mb: int = 8
    max_video_size_mb: int = 100
    max_video_duration_seconds: int = 90
    allowed_video_formats: str = "mp4,webm,mov"
    max_videos_per_user: int = 6

    # --- Verification provider ---
    verification_provider: str = "demo"  # demo | (your provider)

    # --- Email ---
    email_backend: str = "console"  # console | smtp
    email_from: str = "no-reply@skillcircle.local"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_use_tls: bool = True

    # --- Rate limiting (per client, in-memory; see README for production notes) ---
    rate_limit_enabled: bool = True

    # --- Optional: server-side Google key. Not needed by the current code. ---
    google_maps_server_api_key: str = ""

    # --- Demo mode: enables seed-friendly behaviour such as the simulated verification result ---
    demo_mode: bool = True

    @field_validator("cookie_samesite")
    @classmethod
    def _samesite(cls, v: str) -> str:
        v = v.lower()
        if v not in {"lax", "strict", "none"}:
            raise ValueError("cookie_samesite must be lax, strict or none")
        return v

    # ---- derived helpers ----
    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def use_secure_cookies(self) -> bool:
        return self.is_production if self.cookie_secure is None else self.cookie_secure

    @property
    def cors_origins(self) -> list[str]:
        origins = [self.frontend_origin]
        origins += [o.strip() for o in self.extra_cors_origins.split(",") if o.strip()]
        return origins

    @property
    def video_formats(self) -> set[str]:
        return {f.strip().lower() for f in self.allowed_video_formats.split(",") if f.strip()}

    @property
    def max_image_bytes(self) -> int:
        return self.max_image_size_mb * 1024 * 1024

    @property
    def max_video_bytes(self) -> int:
        return self.max_video_size_mb * 1024 * 1024

    @property
    def upload_path(self) -> Path:
        p = Path(self.upload_dir)
        return p if p.is_absolute() else (BACKEND_DIR / p)

    def assert_safe_for_production(self) -> None:
        if self.is_production:
            if self.app_secret_key == _INSECURE_DEFAULT_SECRET or len(self.app_secret_key) < 32:
                raise RuntimeError("APP_SECRET_KEY must be a random string of 32+ characters in production")
            if not self.use_secure_cookies:
                raise RuntimeError("Secure cookies must be enabled in production")


@lru_cache
def get_settings() -> Settings:
    return Settings()
