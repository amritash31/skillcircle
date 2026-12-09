"""Small in-memory sliding-window rate limiter.

Good enough for a single-process dev/demo server. In production with several workers
or servers, replace the store with Redis (or put a limiter in your reverse proxy);
see README "Production notes".
"""
import threading
import time
from collections import defaultdict, deque
from collections.abc import Callable

from fastapi import Depends, Request

from app.config import get_settings
from app.errors import ApiError

_lock = threading.Lock()
_hits: dict[str, deque] = defaultdict(deque)


def reset_rate_limits() -> None:
    with _lock:
        _hits.clear()


def _client_key(request: Request) -> str:
    # NOTE: behind a reverse proxy configure uvicorn --proxy-headers so request.client is the real client.
    return request.client.host if request.client else "unknown"


def rate_limit(name: str, limit: int, window_seconds: int) -> Callable:
    """Dependency factory: allow `limit` requests per `window_seconds` per client (and per user when logged in)."""

    async def dependency(request: Request) -> None:
        if not get_settings().rate_limit_enabled:
            return
        key = f"{name}:{_client_key(request)}"
        now = time.monotonic()
        with _lock:
            q = _hits[key]
            while q and q[0] <= now - window_seconds:
                q.popleft()
            if len(q) >= limit:
                retry = int(window_seconds - (now - q[0])) + 1
                raise ApiError(429, "rate_limited", "You're doing that a bit too fast. Please try again shortly.", {"retry_after_seconds": retry})
            q.append(now)

    return Depends(dependency)


def check_user_rate(name: str, user_id: str, limit: int, window_seconds: int) -> None:
    """Imperative per-user limit (used for message sending where we know the user)."""
    if not get_settings().rate_limit_enabled:
        return
    key = f"{name}:user:{user_id}"
    now = time.monotonic()
    with _lock:
        q = _hits[key]
        while q and q[0] <= now - window_seconds:
            q.popleft()
        if len(q) >= limit:
            retry = int(window_seconds - (now - q[0])) + 1
            raise ApiError(429, "rate_limited", "You're sending messages very quickly. Please slow down a little.", {"retry_after_seconds": retry})
        q.append(now)
