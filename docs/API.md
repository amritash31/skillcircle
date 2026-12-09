# SkillCircle API

Live, interactive documentation (try-it-out) is served by the running backend at **http://localhost:8000/docs**; the machine-readable spec is at `/openapi.json` (import it into Postman/Insomnia for a ready-made collection).

## Conventions

- All endpoints live under `/api`. JSON in/out except uploads (`multipart/form-data`).
- Auth is cookie based. `POST /api/auth/login` (or `/register`) sets an HttpOnly `sc_session` cookie and a readable `sc_csrf` cookie; send its value as the `X-CSRF-Token` header on every non-GET request.
- Errors: `{"error": {"code", "message", "details": [{"field", "message"}]}}` with proper HTTP status (401 unauthenticated, 403 forbidden / CSRF / onboarding incomplete, 404 not found or not visible to you, 409 conflict, 413 too large, 422 validation, 429 rate limited).
- Lists are paginated (`page`, `page_size`) and return `{items, total, page, page_size, has_more}`.

## Try it with curl

```bash
# log in and keep cookies in a jar
curl -s -c jar.txt -X POST localhost:8000/api/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"meera@demo.skillcircle.local","password":"DemoPass-2026!"}'
CSRF=$(grep sc_csrf jar.txt | awk '{print $7}')

# nearby people who teach guitar
curl -s -b jar.txt 'localhost:8000/api/discovery?teaches=guitar&radius_km=50'

# start a conversation (writes need the CSRF header)
curl -s -b jar.txt -X POST localhost:8000/api/conversations -H "X-CSRF-Token: $CSRF" -H 'Content-Type: application/json' \
  -d '{"profile_id":"<profile id from discovery>","message":"Hi! Want to swap skills?"}'
```

## Endpoints

| Method | Path | Summary |
|---|---|---|
| DELETE | `/api/account` | Delete Account |
| POST | `/api/auth/forgot-password` | Forgot Password |
| POST | `/api/auth/login` | Login |
| POST | `/api/auth/logout` | Logout |
| GET | `/api/auth/me` | Me |
| POST | `/api/auth/register` | Register |
| POST | `/api/auth/reset-password` | Reset Password |
| GET | `/api/blocks` | List Blocks |
| GET | `/api/config` | Public Config |
| GET | `/api/conversations` | List Conversations |
| POST | `/api/conversations` | Start Conversation |
| GET | `/api/conversations/unread-count` | Unread Count |
| GET | `/api/conversations/{conversation_id}` | Get Conversation |
| GET | `/api/conversations/{conversation_id}/messages` | List Messages |
| POST | `/api/conversations/{conversation_id}/messages` | Send Message |
| POST | `/api/conversations/{conversation_id}/read` | Mark Read |
| GET | `/api/discovery` | Discover |
| POST | `/api/discovery/reset-dismissed` | Reset Dismissed |
| POST | `/api/feedback` | Submit Feedback |
| GET | `/api/health` | Health |
| GET | `/api/media/{media_id}` | Get Media |
| POST | `/api/onboarding/complete` | Complete |
| GET | `/api/onboarding/progress` | Get Progress |
| POST | `/api/onboarding/steps` | Save Step |
| GET | `/api/preferences` | Get Preferences |
| PATCH | `/api/preferences` | Patch Preferences |
| GET | `/api/profiles/me` | Get My Profile |
| PATCH | `/api/profiles/me` | Patch My Profile |
| POST | `/api/profiles/me/photo` | Upload Photo |
| DELETE | `/api/profiles/me/photo` | Delete Photo |
| GET | `/api/profiles/me/verification` | Get Verification |
| POST | `/api/profiles/me/verification` | Start Verification |
| DELETE | `/api/profiles/me/verification` | Delete Verification Data |
| POST | `/api/profiles/me/verification/demo-resolve` | Demo Resolve Verification |
| GET | `/api/profiles/me/videos` | List My Videos |
| POST | `/api/profiles/me/videos` | Upload Video |
| PATCH | `/api/profiles/me/videos/{video_id}` | Patch Video |
| DELETE | `/api/profiles/me/videos/{video_id}` | Delete Video |
| GET | `/api/profiles/{profile_id}` | Get Public Profile |
| POST | `/api/profiles/{profile_id}/block` | Block |
| DELETE | `/api/profiles/{profile_id}/block` | Unblock |
| POST | `/api/profiles/{profile_id}/dismiss` | Dismiss |
| POST | `/api/profiles/{profile_id}/report` | Report |
| GET | `/api/skills` | List Skills |
| GET | `/api/skills/search` | Search Skills |
