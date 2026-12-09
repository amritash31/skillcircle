# SkillCircle

A community-first **skill bartering** platform: swap what you know for what you want to learn. No payments are involved in discovering people or messaging them. *(The product name is configurable: set `APP_NAME` in `backend/.env`.)*

> **Everyone has something to teach and something to learn.**

| Layer | Stack |
|---|---|
| Frontend | React + TypeScript + Vite, Tailwind CSS, React Router, React Hook Form + Zod, Google Maps JavaScript API (with a labelled fallback) |
| Backend | Python, FastAPI, SQLAlchemy 2, Alembic, Pydantic, Argon2id, JWT-in-HttpOnly-cookie sessions + CSRF |
| Database | PostgreSQL 16 |
| Files | Backend-managed local storage behind a `StorageBackend` interface (S3 path documented below) |
| Tests | pytest (backend), Vitest + React Testing Library (frontend) |

## What works

Landing page · sign-up / log-in / log-out / session restore · forgot & reset password · 15-step one-question-at-a-time onboarding with server-side saved progress and resume · optional profile photo · **mandatory skill video** (progress bar, caps, privacy warning) · consent-based verification flow (simulated in demo mode) · discovery with search, filters, map/list, nearby filtering by radius · reciprocal "Good skill match" logic · full profile pages with playable videos · Not Interested / Block / Report · real one-to-one messaging with unread counts and polling updates · edit profile, visibility controls, settings, account deletion · About / Help / Feedback / Privacy / Community Guidelines · 404.

## Quick start (local development)

**Prerequisites:** Python 3.12+, Node 20+, PostgreSQL 16 (via Docker *or* a local install), `ffmpeg` (only needed to generate demo videos and to run the video tests).

```bash
# 1. Database (choose ONE)
docker compose up -d db                      # Docker
#   …or create it on a local Postgres:
#   createuser -P skillcircle   # password: skillcircle_dev
#   createdb -O skillcircle skillcircle && createdb -O skillcircle skillcircle_test

# 2. One-time setup: venv, deps, .env files, migrations, skill catalogue
bash scripts/setup.sh

# 3. (optional) fictional demo community, clearly labelled as demo data
npm run db:seed          # = cd backend && .venv/bin/python -m app.seed

# 4. Run API + web app together
npm run dev
```

Prefer two terminals? `npm run backend` and `npm run frontend`.

| What | URL |
|---|---|
| Web app | http://localhost:5173 |
| API | http://localhost:8000/api |
| Swagger / OpenAPI docs | http://localhost:8000/docs |
| Health check | http://localhost:8000/api/health |

**Demo login** (after seeding): `meera@demo.skillcircle.local` / `DemoPass-2026!` (also kabir@, anika@, dev@, sara@, rohan@, tara@, imran@, priya@, neel@, aditi@, arjun@, lena@ at the same domain). These 13 accounts are **fictional**: their avatars and videos are generated placeholders, and the UI marks them "Demo account". Remove them with `cd backend && .venv/bin/python -m app.seed --reset-demo` (re-creates) or delete users where `is_demo = true`.

Or sign up with your own email. Password-reset emails are printed in the API terminal and saved in `backend/dev_outbox/`.

### Manual database commands

```bash
cd backend
.venv/bin/alembic upgrade head          # create / update tables
.venv/bin/alembic downgrade base        # drop everything
.venv/bin/python -m app.seed --catalogue   # skill catalogue only (safe anywhere)
```

## Environment variables

**Required** (defaults exist for local dev; production refuses to start with the insecure default secret):

| File | Variable | Purpose |
|---|---|---|
| `backend/.env` | `DATABASE_URL` | PostgreSQL URL (`postgresql+psycopg://…`) |
| `backend/.env` | `APP_SECRET_KEY` | Signs session tokens. Generate: `python -c "import secrets; print(secrets.token_urlsafe(48))"` |
| `backend/.env` | `FRONTEND_ORIGIN` | Allowed CORS origin (default `http://localhost:5173`) |
| `backend/.env` | `UPLOAD_DIR` | Where uploaded files are stored (default `./uploads`) |

**Common, with safe defaults:** `MAX_IMAGE_SIZE_MB`, `MAX_VIDEO_SIZE_MB`, `MAX_VIDEO_DURATION_SECONDS`, `ALLOWED_VIDEO_FORMATS`, `MAX_VIDEOS_PER_USER`, `ENVIRONMENT`, `SESSION_TTL_HOURS`, `COOKIE_SAMESITE`, `DEMO_MODE`.

**Optional integrations** (the app runs fully without any of these):

| Variable | Without it |
|---|---|
| `frontend/.env` → `VITE_GOOGLE_MAPS_API_KEY` | A simple, clearly-labelled **demo map** is shown instead of Google Maps; location can be entered from a preset city list |
| `backend/.env` → `EMAIL_BACKEND=smtp` + `SMTP_*` | Reset emails go to the server log / `dev_outbox/` |
| `VERIFICATION_PROVIDER` | `demo` = **simulated** verification, always labelled as such |
| `DONATION_URL` | Settings → Donation says donations aren't set up yet |
| `GOOGLE_MAPS_SERVER_API_KEY` | Not used by the current code. Reserved for a future server-side Google API; never exposed to the browser |

Frontend-only: `VITE_API_BASE_URL` (default `/api`, proxied to `DEV_API_PROXY_TARGET`, default `http://localhost:8000`).

## Google Maps setup (optional)

1. In Google Cloud Console create (or pick) a project and enable billing.
2. Enable **Maps JavaScript API** and **Geocoding API** (the latter powers "type your area").
3. Create an **API key** → restrict it:
   - *Application restrictions:* HTTP referrers → `http://localhost:5173/*` (add your production origin later).
   - *API restrictions:* only the two APIs above.
4. Put it in `frontend/.env` as `VITE_GOOGLE_MAPS_API_KEY=…` and restart `npm run dev`.

If the key is rejected the UI says so and keeps working with the demo map. Nobody's exact coordinates are ever sent to other members: the API returns coordinates rounded to a ~2 km grid cell and a distance label such as "About 3 km away".

## Privacy & safety design

- Optional details (gender, sexuality, pronouns, age) are **private by default** and individually controllable.
- Public profile responses never include email, date of birth, exact coordinates, password hashes or tokens.
- Photos/videos are served through authenticated endpoints with ownership/visibility/block checks; originals of photos are owner-only; the storage folder isn't publicly mounted.
- Uploads: server-side sniffing of real file contents (never the client's filename/MIME), size and duration limits, generated safe storage names.
- Sessions: Argon2id passwords, HttpOnly cookie, SameSite, CSRF token on every write, server-side session revocation on logout/password reset.
- Rate limits on auth, messaging and other writes (in-memory; swap for Redis when running several servers).
- **Videos are stored exactly as uploaded**: there is no transcoding and no automated moderation. Don't assume either exists.

### Verification is simulated in demo mode

`VERIFICATION_PROVIDER=demo` records consent and lets you *simulate* approve/fail; the badge then reads **"Verified (demo)"**. Nothing is checked, no documents or biometrics are collected, and a profile photo never counts as identity proof. To integrate a real provider, implement `VerificationProvider` in `backend/app/verification.py` (`start()` returns a hosted-check URL/handle; a webhook route marks the request verified/failed) and register it in `get_provider()`.

### Using cloud file storage (S3 / Cloudflare R2 / Backblaze B2 / MinIO)

Local disk is the default. To store photos and videos in an S3-compatible bucket instead, set these in `backend/.env` and restart the API:

```
STORAGE_BACKEND=s3
S3_BUCKET=your-private-bucket
S3_REGION=ap-south-1
S3_ACCESS_KEY_ID=...            # or leave empty to use an IAM role / ~/.aws credentials
S3_SECRET_ACCESS_KEY=...
# S3_ENDPOINT_URL=https://<account>.r2.cloudflarestorage.com   (R2 / B2 / MinIO only)
# S3_KEY_PREFIX=skillcircle     (optional folder in the bucket)
# S3_ADDRESSING_STYLE=path      (MinIO)
```

Notes:
- Keep the bucket **private** (block all public access). Files are still served through the authorised `/api/media/{id}` endpoint, which checks ownership and visibility and supports Range requests so videos can seek.
- The IAM user needs `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject`, `s3:ListBucket` on the bucket.
- Existing local files are **not** migrated automatically. Copy `backend/uploads/` into the bucket (same key names, e.g. `aws s3 sync backend/uploads s3://your-bucket/`) before switching, or start fresh.
- Tested against a mocked S3 (moto) only. It has not been run against a real AWS/R2 account, so try it with a test bucket first.
- Every video is streamed through the API server. For heavy traffic, serving via pre-signed URLs or a CDN is a good later upgrade.

## Tests and checks

```bash
npm run test:backend       # 34 tests, use the separate `skillcircle_test` database
npm run test:frontend      # 21 tests (Vitest + Testing Library)
cd frontend && npm run typecheck && npm run build
```

Backend tests refuse to run unless the database name contains `skillcircle_test`; they use a temp upload folder, so your dev data and files are never touched.

## Project layout

```
skillcircle/
├── docker-compose.yml        PostgreSQL for local dev
├── package.json              root convenience scripts (dev, test, db:*)
├── scripts/                  setup.sh, dev.sh
├── backend/
│   ├── app/
│   │   ├── main.py           FastAPI app, CORS, security headers
│   │   ├── config.py         env-driven settings
│   │   ├── models.py         SQLAlchemy models (users, profiles, skills, media, chat, safety…)
│   │   ├── schemas.py        Pydantic request/response models
│   │   ├── security.py deps.py ratelimit.py errors.py
│   │   ├── storage.py        StorageBackend + LocalStorage
│   │   ├── verification.py   VerificationProvider + DemoProvider
│   │   ├── email.py          console / SMTP adapter
│   │   ├── seed.py           skill catalogue + fictional demo community
│   │   ├── routers/          auth, onboarding, profiles, media, discovery, messages, skills, misc
│   │   └── services/         geo, matching, onboarding, profiles, media, skills
│   ├── alembic/versions/     migrations
│   └── tests/                pytest suite
└── frontend/
    └── src/
        ├── lib/              api client, auth context, maps loader, types
        ├── components/       design system (ui.tsx), layouts, MapView, uploaders, cards…
        ├── pages/            Landing, Auth, Onboarding, Discover, ProfileView, Messages, MyProfile, EditProfile, Settings, Static
        └── test/             Vitest suites
```

More detail: [`docs/API.md`](docs/API.md) (endpoint summary + curl examples), [`backend/README.md`](backend/README.md), [`frontend/README.md`](frontend/README.md).

## Product notes

- The original brief mentions paid plans. Per the project instructions, **this build has no payments, subscriptions or paywalls**; connecting and messaging are free. Donations are an optional, separate setting (`DONATION_URL`).
- Messaging uses 4-second polling (reliable, simple). The thread component is the only place to swap in WebSockets later.
- Discovery uses a PostgreSQL bounding-box + great-circle (haversine) query rather than PostGIS, to keep setup simple. PostGIS would be a drop-in upgrade at larger scale.
