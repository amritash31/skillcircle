# SkillCircle backend

FastAPI + SQLAlchemy 2 + Alembic + PostgreSQL.

```bash
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env            # then edit if needed
.venv/bin/alembic upgrade head
.venv/bin/python -m app.seed    # optional demo data (needs ffmpeg)
.venv/bin/uvicorn app.main:app --reload --port 8000
```

- Interactive docs: http://localhost:8000/docs · OpenAPI JSON: http://localhost:8000/openapi.json
- Tests: `.venv/bin/pytest -q` (uses the `skillcircle_test` database; create it first: `createdb -O skillcircle skillcircle_test`).
- New migration after changing models: `.venv/bin/alembic revision --autogenerate -m "describe change"` and review the file.
- Configuration is read from environment variables / `.env` (see `.env.example`, `app/config.py`).
- Errors share one shape: `{"error": {"code": "...", "message": "...", "details": [{"field": "...", "message": "..."}]}}`.
- Auth: log in → `sc_session` HttpOnly cookie + `sc_csrf` cookie. Send the CSRF value as `X-CSRF-Token` on every POST/PATCH/DELETE.
- `ffprobe`/`ffmpeg` are optional but recommended: with them the video duration limit is enforced and poster frames are generated. Without them uploads are still content-sniffed, but duration can not be checked (install ffmpeg for production).
