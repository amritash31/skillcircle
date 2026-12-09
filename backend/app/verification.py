"""Pluggable profile-verification providers.

IMPORTANT HONESTY NOTES
-----------------------
* A profile photo alone does not prove anyone's identity, and this app does NOT do face
  recognition or any biometric matching.
* Only a provider that really confirms a check may produce the status "verified".
* The bundled `DemoProvider` confirms nothing. It exists so the whole flow (consent ->
  pending -> result -> badge) can be exercised locally. A demo result is stored with
  provider="demo" and the UI labels it "Demo verification (simulated)".

To integrate a real provider (hosted ID-check / liveness vendor):
  1. Subclass `VerificationProvider`, implement `start()` to create a session at the vendor
     (the vendor collects and stores any documents/selfies, not this app) and return its
     reference id (+ optionally a redirect URL).
  2. Add a signed-webhook endpoint that calls `services.verification.record_result(...)`
     with the vendor's outcome.
  3. Register it in `PROVIDERS` and set VERIFICATION_PROVIDER=<name>.
"""
import secrets
from abc import ABC, abstractmethod
from dataclasses import dataclass

from app.config import get_settings


@dataclass
class StartResult:
    external_ref: str
    redirect_url: str | None = None
    note: str | None = None


class VerificationProvider(ABC):
    name: str
    is_simulated: bool = False

    @abstractmethod
    def start(self, *, user_id: str) -> StartResult: ...


class DemoProvider(VerificationProvider):
    name = "demo"
    is_simulated = True

    def start(self, *, user_id: str) -> StartResult:
        return StartResult(
            external_ref=f"demo-{secrets.token_hex(6)}",
            note="Demo mode: no real identity check is performed and no documents or photos are collected.",
        )


PROVIDERS: dict[str, type[VerificationProvider]] = {"demo": DemoProvider}


def get_provider() -> VerificationProvider:
    name = get_settings().verification_provider
    cls = PROVIDERS.get(name)
    if cls is None:
        raise RuntimeError(f"Unknown VERIFICATION_PROVIDER '{name}'. Registered: {', '.join(PROVIDERS)}")
    return cls()
