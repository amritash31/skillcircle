"""S3-compatible storage, tested against moto's in-memory S3 (no network, no real bucket)."""
import boto3
import pytest
from moto import mock_aws

from app import storage as storage_mod
from app.models import ProfileMedia
from app.storage import S3Storage

from .conftest import PASSWORD, onboard, png_bytes

BUCKET = "skillcircle-test"


@pytest.fixture
def s3(monkeypatch):
    with mock_aws():
        boto3.client("s3", region_name="us-east-1").create_bucket(Bucket=BUCKET)
        st = S3Storage(BUCKET, region="us-east-1", endpoint_url=None, access_key_id="x", secret_access_key="y", prefix="sc")
        monkeypatch.setattr(storage_mod, "_build", lambda: st)
        yield st


def test_s3_roundtrip_range_and_delete(s3, tmp_path):
    s3.put_bytes("photos/u1/a.jpg", b"0123456789")
    f = tmp_path / "v.bin"
    f.write_bytes(b"abcdefghij")
    s3.put_file("videos/u1/v.mp4", f)
    assert s3.exists("photos/u1/a.jpg") and not s3.exists("photos/u1/nope.jpg")
    assert s3.size("videos/u1/v.mp4") == 10
    assert b"".join(s3.read_range("videos/u1/v.mp4", 2, 5)) == b"cdef"
    with s3.open("photos/u1/a.jpg") as body:
        assert body.read() == b"0123456789"
    # objects live under the configured prefix
    keys = [o["Key"] for o in boto3.client("s3", region_name="us-east-1").list_objects_v2(Bucket=BUCKET)["Contents"]]
    assert set(keys) == {"sc/photos/u1/a.jpg", "sc/videos/u1/v.mp4"}
    s3.delete("photos/u1/a.jpg")
    assert not s3.exists("photos/u1/a.jpg")
    s3.delete_prefix("videos/u1/")
    assert not s3.exists("videos/u1/v.mp4")


def test_s3_rejects_unsafe_keys(s3):
    for bad in ("../x", "a//b", "/abs", "A/UPPER", "a/../b"):
        with pytest.raises(ValueError):
            s3.put_bytes(bad, b"x")
    assert s3.exists("../x") is False


def test_upload_and_serve_through_api_with_s3(s3, api, mp4_bytes, db):
    onboard(api, "cloud@example.com", "Cloud Person", ["Photography"], ["Painting"], mp4=mp4_bytes)
    assert api.upload_photo(png_bytes()).status_code == 200
    # nothing was written to local disk keys; everything is in the bucket
    rows = db.query(ProfileMedia).all()
    assert rows and all(s3.exists(r.storage_key) for r in rows)

    me = api.get("/profiles/me").json()
    v = me["videos"][0]
    video_url = v.get("video_url") or v["url"]
    full = api.c.get(video_url)
    assert full.status_code == 200 and full.content == mp4_bytes
    part = api.c.get(video_url, headers={"Range": "bytes=0-99"})
    assert part.status_code == 206 and part.content == mp4_bytes[:100]
    assert part.headers["content-range"] == f"bytes 0-99/{len(mp4_bytes)}"
    tail = api.c.get(video_url, headers={"Range": "bytes=-50"})
    assert tail.status_code == 206 and tail.content == mp4_bytes[-50:]
    assert api.c.get(video_url, headers={"Range": f"bytes={len(mp4_bytes) + 5}-"}).status_code == 416

    # account deletion removes the objects
    r = api.c.request("DELETE", "/api/account", headers={"X-CSRF-Token": api.csrf}, json={"password": PASSWORD, "confirm": "DELETE"})
    assert r.status_code == 200
    s3_keys = boto3.client("s3", region_name="us-east-1").list_objects_v2(Bucket=BUCKET).get("Contents", [])
    assert s3_keys == []
