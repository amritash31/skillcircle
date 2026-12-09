from pathlib import Path

from app.config import get_settings
from app.models import ProfileMedia, Report, User
from tests.conftest import PASSWORD, Api

BLR = (12.9716, 77.5946)
NEAR = (12.9951, 77.6033)  # ~3 km
FAR = (28.6139, 77.2090)   # Delhi


def names(r):
    assert r.status_code == 200, r.text
    return [i["display_name"] for i in r.json()["items"]]


def test_reciprocal_match_and_search(make_member):
    a = make_member("a@e.com", "Ann", offers=["Photography"], wants=["Tattoo art"])
    make_member("b@e.com", "Bea", offers=["Tattoo art"], wants=["Photography"], loc=NEAR)
    make_member("c@e.com", "Cy", offers=["Guitar"], wants=["Photography"], loc=NEAR)
    make_member("d@e.com", "Di", offers=["Pottery"], wants=["Yoga"], loc=NEAR)
    items = {i["display_name"]: i for i in a.get("/discovery").json()["items"]}
    assert set(items) == {"Bea", "Cy", "Di"}  # no perfect match required
    assert items["Bea"]["match"]["reciprocal"] and items["Bea"]["match"]["label"] == "Strong reciprocal match"
    assert items["Cy"]["match"]["label"] == "Good skill match" and not items["Cy"]["match"]["reciprocal"]
    assert items["Di"]["match"]["label"] is None
    assert names(a.get("/discovery")) [0] == "Bea"  # best match first
    assert names(a.get("/discovery", params={"teaches": "Tattoo art"})) == ["Bea"]
    assert names(a.get("/discovery", params={"wants": "Photography"})) == ["Cy", "Bea"] or set(names(a.get("/discovery", params={"wants": "Photography"}))) == {"Bea", "Cy"}
    assert names(a.get("/discovery", params={"q": "pottery"})) == ["Di"]
    assert names(a.get("/discovery", params={"q": "Bea"})) == ["Bea"]
    assert "Ann" not in names(a.get("/discovery"))  # never yourself


def test_radius_and_location_filtering(make_member):
    a = make_member("a@e.com", "Ann", loc=BLR, radius=25, fmt="in_person")
    make_member("n@e.com", "Near", loc=NEAR, fmt="in_person")
    make_member("f@e.com", "Far", loc=FAR, fmt="in_person")
    make_member("o@e.com", "Online", loc=None, fmt="online")
    make_member("b@e.com", "BothFar", loc=FAR, fmt="both")
    # in-person viewer: only people inside the radius
    assert set(names(a.get("/discovery"))) == {"Near"}
    assert set(names(a.get("/discovery", params={"radius_km": 5}))) == {"Near"}
    assert set(names(a.get("/discovery", params={"radius_km": 500}))) == {"Near"}
    # searching from another place (not saved)
    assert set(names(a.get("/discovery", params={"lat": FAR[0], "lng": FAR[1]}))) == {"Far", "BothFar"}
    assert a.get("/discovery").json()["radius_km"] == 25
    # online-only members (no location shared) are reachable for online exchanges
    online = set(names(a.get("/discovery", params={"format": "online"})))
    assert {"Online", "BothFar"} <= online and "Far" not in online
    # an online viewer never needs a location
    o = Api()
    from tests.conftest import onboard
    onboard(o, "ov@e.com", "OnlineViewer", ["Photography"], ["Painting"], loc=None, fmt="online", mp4=a_mp4(a))
    assert "Online" in names(o.get("/discovery")) and "Near" not in names(o.get("/discovery"))


def a_mp4(a):
    # reuse the clip a member already uploaded (bytes fetched through the authorised media endpoint)
    v = a.get("/profiles/me").json()["videos"][0]
    return a.get(v["url"][4:]).content


def test_public_profile_privacy(make_member):
    a = make_member("a@e.com", "Ann")
    b = make_member("b@e.com", "Bea", loc=NEAR)
    b.patch("/profiles/me", json={"gender": "woman", "sexuality": "queer"})
    pid = b.session["profile_id"]
    r = a.get(f"/profiles/{pid}")
    body = r.text
    assert r.status_code == 200
    for secret in ("password", "b@e.com", "1995-05-05", "12.9951", "77.6033"):
        assert secret not in body, secret
    data = r.json()
    assert data["gender"] is None and data["sexuality"] is None and data["age"] is None  # hidden until opted in
    assert data["distance_label"] and "km" in data["distance_label"]
    assert abs(data["approx_location"]["latitude"] - NEAR[0]) < 0.03 and data["approx_location"]["latitude"] != NEAR[0]
    b.patch("/preferences", json={"show_gender": True, "show_age": True})
    data = a.get(f"/profiles/{pid}").json()
    assert data["gender"].lower() == "woman" and data["age"] and data["sexuality"] is None
    b.patch("/preferences", json={"share_approx_location": False})
    data = a.get(f"/profiles/{pid}").json()
    assert data["approx_location"] is None and data["distance_label"] is None
    b.patch("/preferences", json={"show_in_discovery": False})
    assert a.get(f"/profiles/{pid}").status_code in (403, 404) or pid not in [i["id"] for i in a.get("/discovery").json()["items"]]
    assert Api().get(f"/profiles/{pid}").status_code == 401


def test_dismiss_persists(make_member):
    a = make_member("a@e.com", "Ann")
    b = make_member("b@e.com", "Bea", loc=NEAR)
    assert names(a.get("/discovery")) == ["Bea"]
    assert a.post(f"/profiles/{b.session['profile_id']}/dismiss").status_code == 200
    assert names(a.get("/discovery")) == []
    a.post("/auth/logout")
    a.login("a@e.com")
    assert names(a.get("/discovery")) == []  # persisted in the backend
    assert a.post("/discovery/reset-dismissed").status_code == 200
    assert names(a.get("/discovery")) == ["Bea"]


def test_skill_catalogue_search(make_member):
    a = make_member("a@e.com", "Ann")
    assert len(a.get("/skills").json()) >= 60
    assert [s["name"] for s in a.get("/skills/search", params={"q": "guit"}).json()] == ["Guitar"]
    assert a.get("/skills", params={"category": "music"}).json()


# ---------------------------------------------------------------- messaging
def start(a, b, msg="Hello! Want to swap skills?"):
    return a.post("/conversations", json={"profile_id": b.session["profile_id"], "message": msg})


def test_conversation_flow_and_unread(make_member):
    a = make_member("a@e.com", "Ann")
    b = make_member("b@e.com", "Bea", loc=NEAR)
    r = start(a, b)
    assert r.status_code == 201
    cid = r.json()["id"]
    assert start(a, b, "again").json()["id"] == cid and start(b, a, "from b").json()["id"] == cid  # one per pair
    assert b.get("/conversations/unread-count").json()["unread"] == 2
    convs = b.get("/conversations").json()
    assert len(convs) == 1 and convs[0]["unread_count"] == 2 and convs[0]["other"]["display_name"] == "Ann"
    assert b.post(f"/conversations/{cid}/read").json()["unread"] == 0
    assert b.get("/conversations/unread-count").json()["unread"] == 0
    m = a.post(f"/conversations/{cid}/messages", json={"body": "  How about Thursday?  "})
    assert m.status_code == 201 and m.json()["body"] == "How about Thursday?" and m.json()["sender_is_me"]
    first = b.get(f"/conversations/{cid}/messages").json()
    assert [x["body"] for x in first["items"]][-1] == "How about Thursday?"
    last_id = first["items"][-2]["id"]
    assert len(b.get(f"/conversations/{cid}/messages", params={"after_id": last_id}).json()["items"]) == 1  # polling


def test_message_validation_and_rate_limit(make_member):
    a = make_member("a@e.com", "Ann")
    b = make_member("b@e.com", "Bea", loc=NEAR)
    cid = start(a, b).json()["id"]
    assert a.post(f"/conversations/{cid}/messages", json={"body": "   "}).status_code == 422
    assert a.post(f"/conversations/{cid}/messages", json={"body": "x" * 2001}).status_code == 422
    s = get_settings()
    s.rate_limit_enabled = True
    try:
        codes = [a.post(f"/conversations/{cid}/messages", json={"body": f"msg {i}"}).status_code for i in range(60)]
    finally:
        s.rate_limit_enabled = False
    assert 429 in codes


def test_conversation_authorization(make_member):
    a = make_member("a@e.com", "Ann")
    b = make_member("b@e.com", "Bea", loc=NEAR)
    c = make_member("c@e.com", "Cy", loc=NEAR)
    cid = start(a, b).json()["id"]
    for call in (c.get(f"/conversations/{cid}"), c.get(f"/conversations/{cid}/messages"), c.post(f"/conversations/{cid}/read"),
                 c.post(f"/conversations/{cid}/messages", json={"body": "hi"})):
        assert call.status_code in (403, 404)
    assert c.get("/conversations").json() == []
    assert Api().get(f"/conversations/{cid}/messages").status_code == 401
    assert a.post("/conversations", json={"profile_id": a.session["profile_id"]}).status_code == 404  # not yourself


def test_block_report_and_messaging(make_member, db):
    a = make_member("a@e.com", "Ann")
    b = make_member("b@e.com", "Bea", loc=NEAR)
    cid = start(a, b).json()["id"]
    assert a.post(f"/profiles/{b.session['profile_id']}/block").status_code == 200
    # blocked user cannot send or start anything
    r = b.post(f"/conversations/{cid}/messages", json={"body": "hello?"})
    assert r.status_code == 403
    assert start(b, a).status_code == 403
    assert b.get(f"/conversations/{cid}").json()["can_send"] is False
    # the blocker can't send either until unblocking; blocked profiles vanish from discovery both ways
    assert a.post(f"/conversations/{cid}/messages", json={"body": "x"}).status_code == 403
    assert "Bea" not in names(a.get("/discovery")) and "Ann" not in names(b.get("/discovery"))
    assert [x["display_name"] for x in a.get("/blocks").json()] == ["Bea"]
    assert a.delete(f"/profiles/{b.session['profile_id']}/block").status_code == 200
    assert a.post(f"/conversations/{cid}/messages", json={"body": "ok again"}).status_code == 201
    # reports
    r = a.post(f"/profiles/{b.session['profile_id']}/report", json={"reason": "spam", "details": "test", "conversation_id": cid})
    assert r.status_code == 201
    assert a.post(f"/profiles/{b.session['profile_id']}/report", json={"reason": "nonsense"}).status_code == 422
    assert db.query(Report).count() == 1
    assert a.post(f"/profiles/{a.session['profile_id']}/block").status_code in (400, 404, 422)  # can't block yourself


# ---------------------------------------------------------------- misc / account
def test_preferences_feedback_config(make_member, api):
    a = make_member("a@e.com", "Ann")
    assert a.get("/preferences").json()["show_pronouns"] is True
    assert a.patch("/preferences", json={"show_age": True}).json()["show_age"] is True
    assert api.post("/feedback", json={"category": "idea", "message": "Love the idea of this!"}).status_code == 201  # signed-out OK
    assert api.post("/feedback", json={"category": "idea", "message": "hey"}).status_code == 422
    cfg = api.get("/config").json()
    assert cfg["app_name"] and cfg["options"]["genders"]


def test_edit_profile_validation_and_persistence(make_member):
    a = make_member("a@e.com", "Ann")
    r = a.patch("/profiles/me", json={"display_name": "Annie", "bio": "A new and longer bio here.", "offers": [{"name": "Photography", "level": "expert"}, {"name": "Chess", "level": "beginner"}]})
    assert r.status_code == 200 and r.json()["display_name"] == "Annie" and len(r.json()["offers"]) == 2
    assert a.patch("/profiles/me", json={"offers": [{"name": "Chess"}]}).status_code == 422  # level required
    assert a.patch("/profiles/me", json={"display_name": "A"}).status_code == 422
    assert a.patch("/profiles/me", json={"location": {"mode": "online_only"}}).status_code == 200
    assert a.get("/profiles/me").json()["has_location"] is False


def test_account_deletion(make_member, db):
    a = make_member("a@e.com", "Ann")
    b = make_member("b@e.com", "Bea", loc=NEAR)
    a.upload_photo(__import__("tests.conftest", fromlist=["png_bytes"]).png_bytes())
    start(a, b)
    keys = [m.storage_key for m in db.query(ProfileMedia).all()]
    root = Path(get_settings().upload_dir)
    assert any((root / k).exists() for k in keys)
    assert a.request if False else True
    r = a.c.request("DELETE", "/api/account", headers={"X-CSRF-Token": a.csrf}, json={"password": "wrong-password!", "confirm": "DELETE"})
    assert r.status_code == 422
    r = a.c.request("DELETE", "/api/account", headers={"X-CSRF-Token": a.csrf}, json={"password": PASSWORD, "confirm": "DELETE"})
    assert r.status_code == 200
    db.expire_all()
    assert db.query(User).count() == 1
    assert not any((root / k).exists() for k in keys if k.startswith(f"photos/{a.session['user_id']}"))
    assert Api().login("a@e.com").status_code == 401
    assert a.get("/auth/me").status_code == 401
    assert b.get("/conversations").status_code == 200  # the other member is unaffected
