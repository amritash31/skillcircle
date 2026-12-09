from app import email as email_mod
from app.models import User
from app.security import hash_password, verify_password
from tests.conftest import PASSWORD


def test_register_login_me_logout(api):
    r = api.register("Ana@Example.com")
    assert r.status_code == 201 and r.json()["onboarding_completed"] is False
    assert api.get("/auth/me").json()["email"] == "Ana@example.com"
    assert "HttpOnly" in r.headers["set-cookie"]
    assert api.post("/auth/logout").status_code == 200
    assert api.get("/auth/me").status_code == 401
    assert api.login("ana@example.com").status_code == 200  # email is case-insensitive


def test_duplicate_normalized_email(api):
    from tests.conftest import Api
    assert api.register("dup@example.com").status_code == 201
    r = Api().register("  DUP@example.com ".strip())
    assert r.status_code == 409 and r.json()["error"]["code"] == "email_taken"


def test_password_validation(api):
    r = api.post("/auth/register", json={"email": "a@b.co", "password": PASSWORD, "password_confirm": "different-one!"})
    assert r.status_code == 422
    r = api.post("/auth/register", json={"email": "a@b.co", "password": "short", "password_confirm": "short"})
    assert r.status_code == 422 and r.json()["error"]["code"] == "validation_error"


def test_login_failure_is_generic(api):
    api.register("x@example.com")
    from tests.conftest import Api
    other = Api()
    a = other.login("x@example.com", "wrong-password-1!")
    b = other.login("nobody@example.com", "wrong-password-1!")
    assert a.status_code == b.status_code == 401
    assert a.json()["error"]["message"] == b.json()["error"]["message"]


def test_argon2id_and_no_hash_leak(api, db):
    r = api.register("hash@example.com")
    user = db.query(User).one()
    assert user.password_hash.startswith("$argon2id$")
    assert verify_password(PASSWORD, user.password_hash)
    assert not verify_password("nope", user.password_hash)
    blob = r.text + api.get("/auth/me").text + api.get("/profiles/me").text
    assert user.password_hash not in blob and "password_hash" not in blob


def test_protected_and_csrf(api):
    assert api.get("/profiles/me").status_code == 401
    assert api.get("/discovery").status_code == 401
    assert api.get("/conversations").status_code == 401
    api.register("c@example.com")
    api.csrf = None  # cookie present, header missing
    r = api.patch("/profiles/me", json={"display_name": "Nope"})
    assert r.status_code == 403 and r.json()["error"]["code"] == "csrf_failed"


def test_logout_invalidates_session_server_side(api):
    api.register("s@example.com")
    old_cookie = api.c.cookies.get("sc_session")
    api.post("/auth/logout")
    api.c.cookies.set("sc_session", old_cookie)
    assert api.get("/auth/me").status_code == 401


def test_password_reset_flow(api):
    from tests.conftest import Api
    api.register("reset@example.com")
    email_mod.outbox.clear()
    assert api.post("/auth/forgot-password", json={"email": "reset@example.com"}).status_code == 200
    assert Api().post("/auth/forgot-password", json={"email": "ghost@example.com"}).status_code == 200  # no enumeration
    assert len(email_mod.outbox) == 1
    token = email_mod.outbox[0].body.split("token=")[1].split()[0]
    new = "Brand-New-Pass-77!"
    assert Api().post("/auth/reset-password", json={"token": token, "password": new, "password_confirm": new}).status_code == 200
    assert api.get("/auth/me").status_code == 401  # old sessions revoked
    assert Api().login("reset@example.com", new).status_code == 200
    assert Api().login("reset@example.com").status_code == 401
    r = Api().post("/auth/reset-password", json={"token": token, "password": new, "password_confirm": new})
    assert r.status_code == 400  # single use


def test_rate_limit_login(api):
    from app.config import get_settings
    s = get_settings()
    s.rate_limit_enabled = True
    try:
        codes = [api.post("/auth/login", json={"email": "a@b.co", "password": "x"}).status_code for _ in range(12)]
    finally:
        s.rate_limit_enabled = False
    assert 429 in codes


def test_health(api):
    assert api.get("/health").json()["status"] == "ok"
