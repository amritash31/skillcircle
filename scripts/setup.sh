#!/usr/bin/env bash
# One-time setup: Python venv + deps, frontend deps, env files, migrations, skill catalogue.
# Prerequisite: a running PostgreSQL that matches backend/.env (see README: `docker compose up -d db`).
set -euo pipefail
cd "$(dirname "$0")/.."

echo "==> Backend: virtualenv + dependencies"
cd backend
[ -d .venv ] || python3 -m venv .venv
.venv/bin/pip install --quiet --upgrade pip
.venv/bin/pip install --quiet -r requirements.txt
[ -f .env ] || { cp .env.example .env; echo "   created backend/.env from .env.example"; }

echo "==> Backend: database migrations"
.venv/bin/alembic upgrade head
.venv/bin/python -m app.seed --catalogue
cd ..

echo "==> Frontend: dependencies"
cd frontend
[ -f .env ] || { cp .env.example .env; echo "   created frontend/.env from .env.example"; }
npm install --no-fund --no-audit
cd ..

echo
echo "Setup complete. Optional demo community:  npm run db:seed   (needs ffmpeg)"
echo "Start everything:                         npm run dev"
