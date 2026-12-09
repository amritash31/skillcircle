# SkillCircle frontend

React + TypeScript + Vite + Tailwind.

```bash
cd frontend
cp .env.example .env
npm install
npm run dev          # http://localhost:5173 (proxies /api to the backend on :8000)
npm test             # Vitest
npm run typecheck
npm run build        # production bundle in dist/
```

- `VITE_API_BASE_URL` defaults to `/api`. For a separately hosted API set the full URL and make sure the backend `FRONTEND_ORIGIN` / CORS and cookie settings (`COOKIE_SAMESITE=none`, `COOKIE_SECURE=true`) allow it.
- `VITE_GOOGLE_MAPS_API_KEY` is optional. Without it the demo map fallback is shown (see root README for key setup and restrictions). Keys prefixed `VITE_` are public by design: restrict them by website and API in Google Cloud Console.
- Design tokens (colours, fonts, radii) live in `tailwind.config.js`; reusable primitives in `src/components/ui.tsx`.
