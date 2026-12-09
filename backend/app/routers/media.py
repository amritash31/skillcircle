"""Authorised media delivery. The upload directory is never exposed as a static directory."""
import uuid
from typing import Literal

from fastapi import APIRouter, Depends
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.errors import not_found
from app.models import Profile, ProfileMedia, SkillVideo, User
from app.services.profiles import can_view_member
from app.storage import get_storage

router = APIRouter(tags=["media"])

_HEADERS = {
    "Cache-Control": "private, max-age=300",
    "X-Content-Type-Options": "nosniff",
    # Even if a file were somehow interpreted as active content, this sandboxes it.
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Cross-Origin-Resource-Policy": "same-site",
}


@router.get("/media/{media_id}")
def get_media(
    media_id: uuid.UUID,
    variant: Literal["file", "preview", "thumb", "poster"] | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    photo variants: `preview` (default) and `thumb` are re-encoded without metadata and visible to other
    members; `file` (the original upload) is for its owner only.
    video variants: `file` (default) and `poster`; other members only see videos marked public.
    """
    media = db.get(ProfileMedia, media_id)
    if media is None:
        raise not_found()
    is_owner = media.user_id == user.id

    if not is_owner:
        owner_profile = db.scalar(select(Profile).where(Profile.user_id == media.user_id))
        if owner_profile is None or not can_view_member(db, user.id, owner_profile):
            raise not_found()
        if media.kind == "photo":
            if owner_profile.photo_media_id != media.id or variant == "file":
                raise not_found()
        else:
            sv = db.scalar(select(SkillVideo).where(SkillVideo.media_id == media.id))
            if sv is None or sv.visibility != "public":
                raise not_found()

    if media.kind == "photo":
        variant = variant or "preview"
        key, ctype = {"file": (media.storage_key, media.content_type), "preview": (media.preview_key, "image/jpeg"), "thumb": (media.thumb_key, "image/jpeg")}.get(variant, (None, None))
    else:
        variant = variant or "file"
        key, ctype = {"file": (media.storage_key, media.content_type), "poster": (media.thumb_key, "image/jpeg"), "thumb": (media.thumb_key, "image/jpeg")}.get(variant, (None, None))
    if not key or not ctype:
        raise not_found()

    storage = get_storage()
    path = storage.local_path(key)
    if path is not None:
        return FileResponse(path, media_type=ctype, headers=_HEADERS)  # supports HTTP Range for video seeking
    if not storage.exists(key):
        raise not_found()
    f = storage.open(key)

    def _iter():
        try:
            while chunk := f.read(1024 * 256):
                yield chunk
        finally:
            f.close()

    return StreamingResponse(_iter(), media_type=ctype, headers=_HEADERS)
