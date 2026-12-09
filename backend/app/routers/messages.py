"""One-to-one messaging. Every endpoint checks that the caller is a participant (no IDOR).

Delivery model: clients poll (see frontend). Simple, proxy-friendly and reliable; a WebSocket
channel can be added on top of the same service functions later.
"""
import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user, require_onboarded
from app.errors import ApiError, forbidden, not_found
from app.models import Block, Conversation, ConversationParticipant, Message, Profile, User
from app.ratelimit import check_user_rate, rate_limit
from app.schemas import (
    ChatMessageOut,
    ConversationCreateIn,
    ConversationOut,
    MessageCreateIn,
    MessagesPageOut,
    UnreadCountOut,
)
from app.services.profiles import blocked_user_ids, initials, media_url, pair_key

router = APIRouter(tags=["messages"])


# ------------------------------------------------------------------ helpers
def _participant(db: Session, conversation_id: uuid.UUID, user_id: uuid.UUID) -> ConversationParticipant:
    """The caller's participation row, or 404 (not 403) so conversation ids can't be probed."""
    p = db.scalar(select(ConversationParticipant).where(ConversationParticipant.conversation_id == conversation_id, ConversationParticipant.user_id == user_id))
    if p is None:
        raise not_found("We couldn't find that conversation.")
    return p


def _other_participant(db: Session, conversation_id: uuid.UUID, me: uuid.UUID) -> ConversationParticipant | None:
    return db.scalar(select(ConversationParticipant).where(ConversationParticipant.conversation_id == conversation_id, ConversationParticipant.user_id != me))


def _block_state(db: Session, me: uuid.UUID, other: uuid.UUID) -> tuple[bool, bool]:
    rows = db.execute(select(Block.blocker_id).where(or_(and_(Block.blocker_id == me, Block.blocked_id == other), and_(Block.blocker_id == other, Block.blocked_id == me)))).scalars().all()
    return (me in rows, other in rows)  # (blocked_by_me, blocked_me)


def _msg_out(m: Message, me: uuid.UUID) -> ChatMessageOut:
    return ChatMessageOut(id=m.id, conversation_id=m.conversation_id, sender_is_me=m.sender_id == me, body=m.body, created_at=m.created_at)


def _unread_for(db: Session, conversation_id: uuid.UUID, me: uuid.UUID, last_read: int) -> int:
    return db.scalar(select(func.count()).select_from(Message).where(Message.conversation_id == conversation_id, Message.sender_id != me, Message.id > last_read)) or 0


def _conversation_out(db: Session, conv: Conversation, me: uuid.UUID, mine: ConversationParticipant) -> ConversationOut:
    other_part = _other_participant(db, conv.id, me)
    other_profile = db.scalar(select(Profile).where(Profile.user_id == other_part.user_id)) if other_part else None
    blocked_by_me = blocked_me = False
    if other_part:
        blocked_by_me, blocked_me = _block_state(db, me, other_part.user_id)
    other_active = bool(other_part and db.scalar(select(User.is_active).where(User.id == other_part.user_id)))
    last = db.scalar(select(Message).where(Message.conversation_id == conv.id).order_by(Message.id.desc()).limit(1))
    if other_profile and not blocked_by_me and not blocked_me:
        name, photo, pid = other_profile.display_name or "Community member", media_url(other_profile.photo_media_id, "thumb"), other_profile.id
    elif other_profile:  # blocked either way: show the name but no picture
        name, photo, pid = other_profile.display_name or "Community member", None, None if blocked_me else other_profile.id
    else:
        name, photo, pid = "Former member", None, None
    return ConversationOut(
        id=conv.id,
        other={"profile_id": pid, "display_name": name, "photo_url": photo, "initials": initials(name), "deleted": other_profile is None},  # type: ignore[arg-type]
        last_message=_msg_out(last, me) if last else None,
        unread_count=_unread_for(db, conv.id, me, mine.last_read_message_id),
        can_send=bool(other_part and other_active and not blocked_by_me and not blocked_me),
        blocked_by_me=blocked_by_me,
        blocked_me=blocked_me,
        updated_at=conv.last_message_at or conv.created_at,
    )


def _send(db: Session, conv: Conversation, me: User, body: str) -> Message:
    other = _other_participant(db, conv.id, me.id)
    if other is None:
        raise forbidden("This conversation is no longer available.", code="conversation_closed")
    blocked_by_me, blocked_me = _block_state(db, me.id, other.user_id)
    if blocked_by_me:
        raise forbidden("You've blocked this person. Unblock them to send messages.", code="blocked_by_you")
    if blocked_me:
        raise forbidden("You can't message this person.", code="blocked")
    if not db.scalar(select(User.is_active).where(User.id == other.user_id)):
        raise forbidden("This person is no longer on SkillCircle.", code="recipient_unavailable")
    check_user_rate("send_message", str(me.id), 30, 60)
    msg = Message(conversation_id=conv.id, sender_id=me.id, body=body)
    db.add(msg)
    db.flush()
    conv.last_message_at = msg.created_at
    return msg


# ------------------------------------------------------------------ endpoints
@router.get("/conversations", response_model=list[ConversationOut])
def list_conversations(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    parts = db.scalars(select(ConversationParticipant).where(ConversationParticipant.user_id == user.id)).all()
    if not parts:
        return []
    convs = {c.id: c for c in db.scalars(select(Conversation).where(Conversation.id.in_([p.conversation_id for p in parts])))}
    out = [_conversation_out(db, convs[p.conversation_id], user.id, p) for p in parts if p.conversation_id in convs]
    out.sort(key=lambda c: c.updated_at, reverse=True)
    return out


@router.get("/conversations/unread-count", response_model=UnreadCountOut)
def unread_count(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    total = db.scalar(
        select(func.count())
        .select_from(Message)
        .join(ConversationParticipant, and_(ConversationParticipant.conversation_id == Message.conversation_id, ConversationParticipant.user_id == user.id))
        .where(Message.sender_id != user.id, Message.id > ConversationParticipant.last_read_message_id)
    )
    return UnreadCountOut(unread=total or 0)


@router.post("/conversations", response_model=ConversationOut, status_code=201, dependencies=[rate_limit("start_conversation", 30, 3600)])
def start_conversation(body: ConversationCreateIn, viewer: Profile = Depends(require_onboarded), user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Start (or reopen) the one conversation between you and a member, optionally with a first message."""
    target = db.get(Profile, body.profile_id)
    if target is None or not target.onboarding_completed or target.user_id == user.id:
        raise not_found("We couldn't find that profile.")
    if target.user_id in blocked_user_ids(db, user.id):
        raise forbidden("You can't message this person.", code="blocked")
    if not db.scalar(select(User.is_active).where(User.id == target.user_id)):
        raise not_found("We couldn't find that profile.")

    key = pair_key(user.id, target.user_id)
    conv = db.scalar(select(Conversation).where(Conversation.pair_key == key))
    if conv is None:
        conv = Conversation(pair_key=key, created_by=user.id)
        conv.participants = [ConversationParticipant(user_id=user.id), ConversationParticipant(user_id=target.user_id)]
        db.add(conv)
        try:
            db.flush()
        except IntegrityError:  # the other person started it at the same moment
            db.rollback()
            conv = db.scalar(select(Conversation).where(Conversation.pair_key == key))
            if conv is None:
                raise
    if body.message:
        _send(db, conv, user, body.message)
    db.commit()
    mine = _participant(db, conv.id, user.id)
    return _conversation_out(db, conv, user.id, mine)


@router.get("/conversations/{conversation_id}", response_model=ConversationOut)
def get_conversation(conversation_id: uuid.UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    mine = _participant(db, conversation_id, user.id)
    conv = db.get(Conversation, conversation_id)
    return _conversation_out(db, conv, user.id, mine)  # type: ignore[arg-type]


@router.get("/conversations/{conversation_id}/messages", response_model=MessagesPageOut)
def list_messages(
    conversation_id: uuid.UUID,
    after_id: int | None = Query(None, ge=0, description="Only messages newer than this id (polling)"),
    before_id: int | None = Query(None, ge=1, description="Older messages than this id (history paging)"),
    limit: int = Query(50, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _participant(db, conversation_id, user.id)
    stmt = select(Message).where(Message.conversation_id == conversation_id)
    if after_id is not None:
        rows = db.scalars(stmt.where(Message.id > after_id).order_by(Message.id).limit(limit)).all()
        has_more_before = False
    else:
        if before_id is not None:
            stmt = stmt.where(Message.id < before_id)
        newest_first = db.scalars(stmt.order_by(Message.id.desc()).limit(limit + 1)).all()
        has_more_before = len(newest_first) > limit
        rows = list(reversed(newest_first[:limit]))
    other = _other_participant(db, conversation_id, user.id)
    return MessagesPageOut(items=[_msg_out(m, user.id) for m in rows], has_more_before=has_more_before, other_last_read_message_id=other.last_read_message_id if other else 0)


@router.post("/conversations/{conversation_id}/messages", response_model=ChatMessageOut, status_code=201)
def send_message(conversation_id: uuid.UUID, body: MessageCreateIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _participant(db, conversation_id, user.id)
    conv = db.get(Conversation, conversation_id)
    msg = _send(db, conv, user, body.body)  # type: ignore[arg-type]
    db.commit()
    return _msg_out(msg, user.id)


@router.post("/conversations/{conversation_id}/read", response_model=UnreadCountOut)
def mark_read(conversation_id: uuid.UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    mine = _participant(db, conversation_id, user.id)
    latest = db.scalar(select(func.max(Message.id)).where(Message.conversation_id == conversation_id)) or 0
    if latest > mine.last_read_message_id:
        mine.last_read_message_id = latest
        db.commit()
    return unread_count(user, db)
