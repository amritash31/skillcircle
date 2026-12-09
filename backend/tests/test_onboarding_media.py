from pathlib import Path

from app.config import get_settings
from app.models import ProfileMedia
from tests.conftest import Api, onboard, png_bytes


def test_progress_and_resume(api):
    api.register("o@example.com")
    p = api.get("/onboarding/progress").json()
    assert p["current_step"] == "name" and not p["completed"]
    assert api.step("name", {"display_name": "Olu"}).status_code == 200
    api.post("/auth/logout")
    api.login("o@example.com")
    p = api.get("/onboarding/progress").json()
    assert p["completed_steps"] == ["name"] and p["current_step"] == "birthdate"
    assert "Olu" in str(p["draft"])


def test_step_validation(api):
    api.register("v@example.com")
    assert api.step("name", {"display_name": "x"}).status_code == 422
    assert api.step("birthdate", {"date_of_birth": "2015-01-01", "age_confirmed": True}).status_code == 422  # under 18
    assert api.step("birthdate", {"date_of_birth": "1990-01-01", "age_confirmed": False}).status_code == 422
    assert api.step("gender", {"gender": "self_describe"}).status_code == 422
    assert api.step("about", {"bio": "short"}).status_code == 422
    assert api.step("location", {"mode": "physical"}).status_code == 422
    assert api.step("nonsense", {}).status_code == 422
    assert api.step("sexuality", {"sexuality": None}).status_code == 200  # optional


def test_cannot_bypass_onboarding(api):
    api.register("b@example.com")
    r = api.get("/discovery")
    assert r.status_code == 403 and r.json()["error"]["code"] == "onboarding_incomplete"
    r = api.post("/onboarding/complete")
    assert r.status_code in (400, 409, 422) and api.get("/discovery").status_code == 403


def test_complete_requires_video(api):
    onboard(api, "nov@example.com", "No Video", ["Photography"], ["Painting"], finish=False)
    r = api.post("/onboarding/complete")
    assert r.status_code in (400, 409, 422)
    assert api.get("/discovery").status_code == 403


def test_complete_with_video_and_photo_optional(api, mp4_bytes):
    onboard(api, "ok@example.com", "Okay Person", ["Photography"], ["Painting"], mp4=mp4_bytes)
    assert api.get("/discovery").status_code == 200
    me = api.get("/profiles/me").json()
    assert me["photo_url"] is None and len(me["videos"]) == 1 and me["onboarding_completed"]


def test_photo_upload_valid_and_replace(api, db):
    api.register("p@example.com")
    r = api.upload_photo(png_bytes())
    assert r.status_code == 200 and r.json()["photo_url"]
    first = db.query(ProfileMedia).one()
    first_id, first_key = first.id, first.storage_key
    assert api.upload_photo(png_bytes(color=(1, 2, 3)), "b.png").status_code == 200
    db.expire_all()
    rows = db.query(ProfileMedia).all()
    assert len(rows) == 1 and rows[0].id != first_id
    assert not (Path(get_settings().upload_dir) / first_key).exists()
    assert api.delete("/profiles/me/photo").json()["photo_url"] is None


def test_photo_rejections(api):
    api.register("pr@example.com")
    assert api.upload_photo(b"MZ\x90\x00 fake exe", "evil.jpg", "image/jpeg").status_code == 422
    assert api.upload_photo(b"<?php echo 1; ?>", "x.php", "image/png").status_code in (415, 422)
    assert api.upload_photo(png_bytes(), "x.exe", "image/png").status_code in (415, 422)  # extension not allowed
    assert api.upload_photo(b"", "e.png").status_code in (400, 422)
    s = get_settings()
    old = s.max_image_size_mb
    s.max_image_size_mb = 0
    try:
        assert api.upload_photo(png_bytes(), "big.png").status_code == 413
    finally:
        s.max_image_size_mb = old


def test_filename_not_trusted(api, db):
    api.register("fn@example.com")
    api.upload_photo(png_bytes(), "../../etc/passwd.png")
    m = db.query(ProfileMedia).one()
    assert ".." not in m.storage_key and m.storage_key.startswith("photos/")


def test_video_upload_validation(api, mp4_bytes):
    api.register("vv@example.com")
    assert api.step("teach", {"skills": [{"name": "Photography"}, {"name": "Guitar"}]}).status_code == 200
    assert api.upload_video(b"not a video at all" * 50, "a.mp4").status_code in (415, 422)
    assert api.upload_video(mp4_bytes, "a.exe").status_code in (415, 422)
    assert api.upload_video(png_bytes(), "a.mp4").status_code in (415, 422)
    s = get_settings()
    old = s.max_video_duration_seconds
    s.max_video_duration_seconds = 1
    try:
        assert api.upload_video(mp4_bytes).status_code == 422  # clip is 2s
    finally:
        s.max_video_duration_seconds = old
    old = s.max_video_size_mb
    s.max_video_size_mb = 0
    try:
        assert api.upload_video(mp4_bytes).status_code == 413
    finally:
        s.max_video_size_mb = old
    r = api.upload_video(mp4_bytes, skills="Photography, Guitar")
    assert r.status_code == 201 and {s["name"] for s in r.json()["skills"]}  # linked to skills


def test_video_delete_rules_and_limit(make_member, api, mp4_bytes):
    m = make_member("vd@example.com")
    vids = m.get("/profiles/me/videos").json()
    assert m.delete(f"/profiles/me/videos/{vids[0]['id']}").status_code == 409  # last video of a completed profile
    v2 = m.upload_video(mp4_bytes, skills="Photography").json()
    assert m.delete(f"/profiles/me/videos/{vids[0]['id']}").status_code == 200
    assert m.patch(f"/profiles/me/videos/{v2['id']}", json={"caption": "New", "visibility": "private"}).json()["visibility"] == "private"
    s = get_settings()
    old = s.max_videos_per_user
    s.max_videos_per_user = 1
    try:
        assert m.upload_video(mp4_bytes).status_code == 409
    finally:
        s.max_videos_per_user = old


def test_media_authorization(make_member, mp4_bytes):
    a = make_member("a@example.com", "Alice")
    b = make_member("b@example.com", "Bob")
    a.upload_photo(png_bytes())
    pa = a.get("/profiles/me").json()
    # b can see a's public thumb/preview and public video, but never the original
    assert b.get(pa["photo_preview_url"][4:]).status_code == 200
    assert b.get(pa["photo_url"][4:].replace("thumb", "file")).status_code == 404
    vid = pa["videos"][0]
    assert b.get(vid["url"][4:]).status_code == 200
    a.patch(f"/profiles/me/videos/{vid['id']}", json={"visibility": "private"})
    assert b.get(vid["url"][4:]).status_code == 404
    assert a.get(vid["url"][4:]).status_code == 200
    assert Api().get(vid["url"][4:]).status_code == 401
    # blocking hides media too
    b.post(f"/profiles/{pa['id']}/block")
    assert b.get(pa["photo_preview_url"][4:]).status_code == 404


def test_verification_flow_is_labelled_simulated(make_member):
    m = make_member("ver@example.com")
    assert m.post("/profiles/me/verification", json={"consent": False}).status_code == 422
    r = m.post("/profiles/me/verification", json={"consent": True})
    assert r.status_code in (200, 201) and r.json()["status"] == "pending"
    r = m.post("/profiles/me/verification/demo-resolve", json={"outcome": "verified"})
    assert r.status_code == 200
    v = m.get("/profiles/me").json()["verification"]
    assert v["status"] == "verified" and v["is_simulated"] is True
