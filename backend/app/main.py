"""FastAPI application entry point.

Run with:  uvicorn app.main:app --reload --port 8000
Interactive API docs:  http://localhost:8000/docs
"""
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.errors import register_error_handlers
from app.routers import auth, discovery, media, messages, misc, onboarding, profiles, skills


@asynccontextmanager
async def lifespan(_: FastAPI):
    get_settings().assert_safe_for_production()
    yield


def create_app() -> FastAPI:
    s = get_settings()
    app = FastAPI(
        title=f"{s.app_name} API",
        version="1.0.0",
        description="Community-first skill bartering. No payments are involved in connecting or messaging.",
        lifespan=lifespan,
        docs_url="/docs",
        openapi_url="/openapi.json",
    )
    register_error_handlers(app)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=s.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-CSRF-Token"],
        max_age=600,
    )

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)")
        if s.is_production:
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        # The Swagger UI loads assets from a CDN, so only lock down the JSON API itself.
        if request.url.path.startswith("/api/") and "content-security-policy" not in response.headers:
            response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
        return response

    api = APIRouter(prefix="/api")
    for module in (auth, onboarding, profiles, skills, discovery, messages, media, misc):
        api.include_router(module.router)
    app.include_router(api)
    return app


app = create_app()
