"""Test setup. Uses the separate `skillcircle_test` database and a temp upload dir; never touches dev data."""
import io
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

_TMP = tempfile.mkdtemp(prefix="sc-test-uploads-")
os.environ.update(
    DATABASE_URL=os.environ.get("TEST_DATABASE_URL", "postgresql+psycopg://skillcircle:skillcircle_dev@localhost:5432/skillcircle_test"),
    ENVIRONMENT="test",
    UPLOAD_DIR=_TMP,
    RATE_LIMIT_ENABLED="false",
    APP_SECRET_KEY="test-secret-test-secret-test-secret-123456",
    DEMO_MODE="true",
    VERIFICATION_PROVIDER="demo",
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app import models  # noqa: E402,F401
from app.config import get_settings  # noqa: E402
from app.db import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.ratelimit import reset_rate_limits  # noqa: E402
from app.seed import seed_catalogue  # noqa: E402

assert "skillcircle_test" in str(engine.url), "Refusing to run tests against a non-test database"
PASSWORD = "Sup3r-Secret-Pass!"


@pytest.fixture(scope="session", autouse=True)
def _schema():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield
    shutil.rmtree(_TMP, ignore_errors=True)


@pytest.fixture(autouse=True)
def _clean_db():
    names = ", ".join(f'"{t.name}"' for t in Base.metadata.sorted_tables)
    with engine.begin() as c:
        c.execute(text(f"TRUNCATE {names} RESTART IDENTITY CASCADE"))
    with SessionLocal() as db:
        seed_catalogue(db)
        db.commit()
    reset_rate_limits()
    for sub in ("photos", "videos"):
        shutil.rmtree(Path(_TMP) / sub, ignore_errors=True)
    yield


@pytest.fixture
def db():
    with SessionLocal() as s:
        yield s


# ------------------------------------------------------------------ media fixtures
def png_bytes(size=(400, 400), color=(200, 80, 60), fmt="PNG") -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, fmt)
    return buf.getvalue()


@pytest.fixture(scope="session")
def mp4_bytes() -> bytes:
    if not shutil.which("ffmpeg"):
        pytest.skip("ffmpeg not installed")
    out = Path(_TMP) / "clip.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=blue:s=320x240:r=15:d=2",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", str(out)], check=True)
    return out.read_bytes()


# ------------------------------------------------------------------ API client helpers
class Api:
    """A TestClient (own cookie jar) that adds the CSRF header automatically."""

    def __init__(self):
        self.c = TestClient(app)
        self.csrf = None
        self.session = None

    def _h(self):
        return {"X-CSRF-Token": self.csrf} if self.csrf else {}

    def get(self, url, **kw):
        return self.c.get("/api" + url, **kw)

    def post(self, url, **kw):
        return self.c.post("/api" + url, headers=self._h(), **kw)

    def patch(self, url, **kw):
        return self.c.patch("/api" + url, headers=self._h(), **kw)

    def delete(self, url, **kw):
        return self.c.delete("/api" + url, headers=self._h(), **kw)

    def register(self, email, password=PASSWORD):
        r = self.post("/auth/register", json={"email": email, "password": password, "password_confirm": password})
        if r.status_code == 201:
            self.session, self.csrf = r.json(), r.json()["csrf_token"]
        return r

    def login(self, email, password=PASSWORD):
        r = self.post("/auth/login", json={"email": email, "password": password})
        if r.status_code == 200:
            self.session, self.csrf = r.json(), r.json()["csrf_token"]
        return r

    def step(self, step, data):
        return self.post("/onboarding/steps", json={"step": step, "data": data})

    def upload_video(self, data, name="clip.mp4", ctype="video/mp4", skills="Photography", caption="Hello"):
        return self.post("/profiles/me/videos", files={"file": (name, data, ctype)}, data={"skills": skills, "caption": caption})

    def upload_photo(self, data, name="me.png", ctype="image/png"):
        return self.post("/profiles/me/photo", files={"file": (name, data, ctype)})


@pytest.fixture
def api():
    return Api()


def onboard(api: Api, email, name, offers, wants, loc=(12.9716, 77.5946), fmt="both", mp4=None, radius=25, finish=True):
    """Register and run the whole onboarding API flow."""
    assert api.register(email).status_code == 201
    steps = [
        ("name", {"display_name": name}),
        ("birthdate", {"date_of_birth": "1995-05-05", "age_confirmed": True}),
        ("gender", {"gender": "prefer_not_to_say"}),
        ("sexuality", {"sexuality": "prefer_not_to_say"}),
        ("pronouns", {"pronouns": "they/them"}),
        ("about", {"bio": f"Hi, I'm {name} and I love to share skills."}),
        ("teach", {"skills": [{"name": o} for o in offers]}),
        ("learn", {"skills": [{"name": w} for w in wants]}),
        ("levels", {"offers": [{"name": o, "level": "advanced"} for o in offers], "wants": []}),
        ("location", {"mode": "online_only"} if loc is None else {"mode": "physical", "latitude": loc[0], "longitude": loc[1], "location_label": "Test City", "discovery_radius_km": radius}),
        ("format", {"exchange_format": fmt}),
        ("availability", {"availability": ["weekends"]}),
        ("requirements", {"requirements": "", "interests": []}),
        ("photo", {"photo_choice": "skipped"}),
        ("videos", {"acknowledged": True}),
    ]
    for s, d in steps:
        if s == "videos":
            if not finish:
                break
            assert api.upload_video(mp4, skills=offers[0]).status_code == 201  # server refuses this step without a video
        r = api.step(s, d)
        assert r.status_code == 200, (s, r.text)
    if finish:
        r = api.post("/onboarding/complete")
        assert r.status_code == 200 and r.json()["completed"], r.text
    return api


@pytest.fixture
def make_member(mp4_bytes):
    def _make(email, name="Test Person", offers=("Photography",), wants=("Painting",), **kw):
        return onboard(Api(), email, name, list(offers), list(wants), mp4=mp4_bytes, **kw)
    return _make


def profile_id(api: Api) -> str:
    return api.session["profile_id"]
