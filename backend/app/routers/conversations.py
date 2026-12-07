from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import io
import shutil
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..dependencies import get_current_user, require_roles
from ..database import BACKEND_DIR
from ..models import (
    Appointment,
    Conversation,
    ConversationPreference,
    ConversationTypingStatus,
    Message,
    MessageAttachment,
    MessageReaction,
    MessageUserState,
    Notification,
    RepairRequest,
    StatusHistory,
    User,
)
from ..schemas import (
    AppointmentAction,
    AppointmentProposal,
    ConversationPreferenceUpdate,
    MessageCreate,
    MessageEdit,
    MessageForwardInput,
    MessageReactionInput,
    TypingStatusInput,
)

router = APIRouter(prefix="/conversations", tags=["messaging"])
ATTACHMENT_DIR = BACKEND_DIR / "chat-uploads"
ATTACHMENT_DIR.mkdir(parents=True, exist_ok=True)
ALLOWED_REACTIONS = {"👍", "❤️", "😂", "😮", "🙏", "👎"}


def _action_window_minutes() -> int:
    try:
        return max(1, int(os.getenv("FIXFLOW_MESSAGE_ACTION_WINDOW_MINUTES", "15")))
    except ValueError:
        return 15


def _within_action_window(created_at: datetime) -> bool:
    current = datetime.now(timezone.utc)
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    return (current - created_at).total_seconds() <= _action_window_minutes() * 60


def _message_is_hidden(db: Session, message_id: int, user_id: int) -> bool:
    state = db.scalar(
        select(MessageUserState).where(
            MessageUserState.message_id == message_id,
            MessageUserState.user_id == user_id,
        )
    )
    return bool(state and state.hidden_at)


def _add_notification(
    db: Session,
    *,
    recipient_id: int,
    event_key: str,
    kind: str,
    title: str,
    body: str | None = None,
    conversation_id: int | None = None,
    repair_id: int | None = None,
    appointment_id: int | None = None,
) -> Notification | None:
    if conversation_id is not None:
        preference = db.scalar(
            select(ConversationPreference).where(
                ConversationPreference.conversation_id == conversation_id,
                ConversationPreference.user_id == recipient_id,
            )
        )
        if preference and preference.muted:
            return None
    existing = db.scalar(
        select(Notification).where(
            Notification.recipient_id == recipient_id,
            Notification.event_key == event_key,
        )
    )
    if existing:
        return existing
    notification = Notification(
        recipient_id=recipient_id,
        event_key=event_key,
        kind=kind,
        title=title,
        body=body,
        conversation_id=conversation_id,
        repair_id=repair_id,
        appointment_id=appointment_id,
    )
    db.add(notification)
    db.flush()
    return notification


def _serialize_attachment(attachment: MessageAttachment) -> dict:
    return {
        "id": attachment.id,
        "kind": attachment.kind,
        "name": attachment.original_name,
        "mime_type": attachment.mime_type,
        "size_bytes": attachment.size_bytes,
        "duration_seconds": attachment.duration_seconds,
        "url": f"/conversations/attachments/{attachment.id}",
    }


def _conversation_for_participant(db: Session, conversation_id: int, user: User) -> Conversation:
    conversation = db.get(Conversation, conversation_id)
    if not conversation or user.id not in {conversation.customer_id, conversation.technician_id}:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return conversation


def _serialize_message(
    message: Message,
    user_id: int | None = None,
    *,
    show_read_receipt: bool = True,
) -> dict:
    deleted = message.deleted_for_everyone_at is not None
    reply_hidden = bool(
        user_id is not None
        and message.reply_to
        and any(
            state.user_id == user_id and state.hidden_at
            for state in message.reply_to.user_states
        )
    )
    return {
        "id": message.id,
        "conversation_id": message.conversation_id,
        "sender_id": message.sender_id,
        "body": "This message was deleted." if deleted else message.body,
        "kind": message.kind,
        "created_at": message.created_at,
        "read_at": message.read_at if show_read_receipt else None,
        "delivered_at": message.delivered_at,
        "edited_at": message.edited_at,
        "deleted_for_everyone_at": message.deleted_for_everyone_at,
        "reply_to_message_id": message.reply_to_message_id,
        "reply_preview": (
            "This message was deleted."
            if message.reply_to and message.reply_to.deleted_for_everyone_at
            else "Message unavailable."
            if reply_hidden
            else (
                message.reply_to.body
                if message.reply_to and message.reply_to.kind == "text"
                else f"{message.reply_to.kind.title()} message"
                if message.reply_to
                else None
            )
        ),
        "forwarded": message.forwarded_from_message_id is not None,
        "reactions": [
            {"user_id": reaction.user_id, "emoji": reaction.emoji}
            for reaction in message.reactions
        ] if not deleted else [],
        "attachments": [
            _serialize_attachment(attachment)
            for attachment in message.attachments
        ] if not deleted else [],
    }


@router.post("/direct", status_code=status.HTTP_201_CREATED)
def start_direct_conversation(
    technician_id: int,
    db: Session = Depends(get_db),
    customer: User = Depends(get_current_user),
):
    """Start a conversation with a technician without a repair request."""
    if customer.role != "customer":
        raise HTTPException(status_code=403, detail="Only customers can start conversations.")
    technician = db.get(User, technician_id)
    if not technician or technician.role != "technician" or not technician.is_active:
        raise HTTPException(status_code=404, detail="Technician not found.")
    if technician.id == customer.id:
        raise HTTPException(status_code=400, detail="You cannot message your own profile.")
    existing = db.scalar(
        select(Conversation).where(
            Conversation.customer_id == customer.id,
            Conversation.technician_id == technician_id,
        ).order_by(Conversation.created_at.asc(), Conversation.id.asc())
    )
    if existing:
        duplicates = db.scalars(
            select(Conversation).where(
                Conversation.customer_id == customer.id,
                Conversation.technician_id == technician_id,
                Conversation.id != existing.id,
            )
        ).all()
        if duplicates:
            for duplicate in duplicates:
                db.execute(
                    Message.__table__.update()
                    .where(Message.conversation_id == duplicate.id)
                    .values(conversation_id=existing.id)
                )
                if duplicate.request_id is not None and existing.request_id is None:
                    existing.request_id = duplicate.request_id
                db.delete(duplicate)
            db.commit()
        return {"id": existing.id, "created": False}
    conv = Conversation(customer_id=customer.id, technician_id=technician_id, request_id=None)
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return {"id": conv.id, "created": True}


@router.get("")
def list_conversations(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if user.role not in {"customer", "technician"}:
        raise HTTPException(status_code=403, detail="Only customers and technicians can access conversations.")
    participant_column = Conversation.customer_id if user.role == "customer" else Conversation.technician_id
    result = []
    for conversation in db.scalars(
        select(Conversation)
        .where(participant_column == user.id)
        .order_by(Conversation.created_at.desc())
    ):
        last_message = db.scalar(
            select(Message)
            .where(Message.conversation_id == conversation.id)
            .order_by(Message.created_at.desc(), Message.id.desc())
            .limit(1)
        )
        preference = db.scalar(
            select(ConversationPreference).where(
                ConversationPreference.conversation_id == conversation.id,
                ConversationPreference.user_id == user.id,
            )
        )
        peer_id = (
            conversation.technician_id
            if user.id == conversation.customer_id
            else conversation.customer_id
        )
        peer_preference = db.scalar(
            select(ConversationPreference).where(
                ConversationPreference.conversation_id == conversation.id,
                ConversationPreference.user_id == peer_id,
            )
        )
        if last_message and _message_is_hidden(db, last_message.id, user.id):
            last_message = db.scalar(
                select(Message)
                .where(Message.conversation_id == conversation.id)
                .order_by(Message.created_at.desc(), Message.id.desc())
                .limit(50)
            )
            while last_message and _message_is_hidden(db, last_message.id, user.id):
                last_message = db.scalar(
                    select(Message)
                    .where(
                        Message.conversation_id == conversation.id,
                        Message.created_at < last_message.created_at,
                    )
                    .order_by(Message.created_at.desc(), Message.id.desc())
                    .limit(1)
                )
        unread_count = db.scalar(
            select(func.count(Message.id)).where(
                Message.conversation_id == conversation.id,
                Message.sender_id != user.id,
                Message.read_at.is_(None),
            )
            .where(
                ~Message.id.in_(
                    select(MessageUserState.message_id).where(
                        MessageUserState.user_id == user.id,
                        MessageUserState.hidden_at.is_not(None),
                    )
                )
            )
        ) or 0
        if preference and preference.marked_unread_at:
            unread_count = max(unread_count, 1)
        result.append(
            {
                "id": conversation.id,
                "request_id": conversation.request_id,
                "customer_id": conversation.customer_id,
                "technician_id": conversation.technician_id,
                "customer_name": conversation.customer.name,
                "technician_name": conversation.technician.name,
                "status": conversation.repair.status if conversation.repair else None,
                "last_message": (
                    _serialize_message(
                        last_message,
                        user.id,
                        show_read_receipt=(
                            last_message.sender_id != user.id
                            or peer_preference is None
                            or peer_preference.read_receipts
                        ),
                    )
                    if last_message
                    else None
                ),
                "unread_count": int(unread_count),
                "muted": preference.muted if preference else False,
                "pinned": preference.pinned if preference else False,
                "archived": preference.archived if preference else False,
                "read_receipts": preference.read_receipts if preference else True,
                "marked_unread": bool(preference and preference.marked_unread_at),
                "action_window_minutes": _action_window_minutes(),
                "created_at": conversation.created_at,
            }
        )
    result.sort(key=lambda item: not item["pinned"])
    return result


@router.get("/{conversation_id}/messages")
def list_messages(
    conversation_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    conversation = _conversation_for_participant(db, conversation_id, user)
    now = datetime.now(timezone.utc)
    preference = db.scalar(
        select(ConversationPreference).where(
            ConversationPreference.conversation_id == conversation.id,
            ConversationPreference.user_id == user.id,
        )
    )
    incoming = db.scalars(
        select(Message).where(
            Message.conversation_id == conversation.id,
            Message.sender_id != user.id,
        )
    ).all()
    for message in incoming:
        if message.delivered_at is None:
            message.delivered_at = now
        if message.read_at is None:
            message.read_at = now
    db.commit()
    if preference and preference.marked_unread_at:
        preference.marked_unread_at = None
        db.commit()
    messages = db.scalars(
        select(Message)
        .where(Message.conversation_id == conversation.id)
        .order_by(Message.created_at, Message.id)
    ).all()
    peer_id = (
        conversation.technician_id
        if user.id == conversation.customer_id
        else conversation.customer_id
    )
    peer_preference = db.scalar(
        select(ConversationPreference).where(
            ConversationPreference.conversation_id == conversation.id,
            ConversationPreference.user_id == peer_id,
        )
    )
    return [
        _serialize_message(
            message,
            user.id,
            show_read_receipt=(
                message.sender_id != user.id
                or peer_preference is None
                or peer_preference.read_receipts
            ),
        )
        for message in messages
        if not _message_is_hidden(db, message.id, user.id)
    ]


@router.post("/{conversation_id}/messages", status_code=status.HTTP_201_CREATED)
def send_message(
    conversation_id: int,
    payload: MessageCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    conversation = _conversation_for_participant(db, conversation_id, user)
    body = payload.body.strip()
    if not body:
        raise HTTPException(status_code=422, detail="Message cannot be blank.")
    reply_to = None
    if payload.reply_to_message_id is not None:
        reply_to = db.get(Message, payload.reply_to_message_id)
        if (
            not reply_to
            or reply_to.conversation_id != conversation.id
            or reply_to.deleted_for_everyone_at is not None
            or _message_is_hidden(db, reply_to.id, user.id)
        ):
            raise HTTPException(status_code=404, detail="Message to reply to was not found.")
    message = Message(
        conversation_id=conversation.id,
        sender_id=user.id,
        body=body,
        reply_to_message_id=reply_to.id if reply_to else None,
    )
    db.add(message)
    db.flush()
    other_id = (
        conversation.technician_id
        if user.id == conversation.customer_id
        else conversation.customer_id
    )
    sender_label = user.name or ("Customer" if user.role == "customer" else "Technician")
    _add_notification(
        db,
        recipient_id=other_id,
        event_key=f"message:{conversation.id}:{message.id}",
        kind="message",
        title=f"{sender_label} sent you a message.",
        body=body[:500],
        conversation_id=conversation.id,
    )
    db.commit()
    db.refresh(message)
    return _serialize_message(message, user.id)


def _message_for_conversation(db: Session, conversation_id: int, message_id: int) -> Message:
    message = db.get(Message, message_id)
    if not message or message.conversation_id != conversation_id:
        raise HTTPException(status_code=404, detail="Message not found.")
    return message


@router.patch("/{conversation_id}/messages/{message_id}")
def edit_message(
    conversation_id: int,
    message_id: int,
    payload: MessageEdit,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    _conversation_for_participant(db, conversation_id, user)
    message = _message_for_conversation(db, conversation_id, message_id)
    if _message_is_hidden(db, message.id, user.id):
        raise HTTPException(status_code=404, detail="Message not found.")
    if message.sender_id != user.id:
        raise HTTPException(status_code=403, detail="You can only edit your own messages.")
    if message.kind != "text" or message.deleted_for_everyone_at:
        raise HTTPException(status_code=409, detail="This message cannot be edited.")
    if not _within_action_window(message.created_at):
        raise HTTPException(status_code=409, detail="The message edit window has expired.")
    message.body = payload.body.strip()
    if not message.body:
        raise HTTPException(status_code=422, detail="Message cannot be blank.")
    message.edited_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(message)
    return _serialize_message(message, user.id)


@router.post("/{conversation_id}/messages/{message_id}/delete-for-me")
def delete_message_for_me(
    conversation_id: int,
    message_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    _conversation_for_participant(db, conversation_id, user)
    message = _message_for_conversation(db, conversation_id, message_id)
    state = db.scalar(
        select(MessageUserState).where(
            MessageUserState.message_id == message.id,
            MessageUserState.user_id == user.id,
        )
    )
    if state is None:
        state = MessageUserState(message_id=message.id, user_id=user.id)
        db.add(state)
    state.hidden_at = datetime.now(timezone.utc)
    db.commit()
    return {"deleted": True}


@router.post("/{conversation_id}/messages/{message_id}/delete-for-everyone")
def delete_message_for_everyone(
    conversation_id: int,
    message_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    _conversation_for_participant(db, conversation_id, user)
    message = _message_for_conversation(db, conversation_id, message_id)
    if _message_is_hidden(db, message.id, user.id):
        raise HTTPException(status_code=404, detail="Message not found.")
    if message.sender_id != user.id:
        raise HTTPException(status_code=403, detail="You can only delete your own message for everyone.")
    if message.deleted_for_everyone_at:
        return _serialize_message(message, user.id)
    if not _within_action_window(message.created_at):
        raise HTTPException(status_code=409, detail="The message deletion window has expired.")
    message.body = "This message was deleted."
    message.deleted_for_everyone_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(message)
    return _serialize_message(message, user.id)


@router.put("/{conversation_id}/messages/{message_id}/reaction")
def set_message_reaction(
    conversation_id: int,
    message_id: int,
    payload: MessageReactionInput,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    _conversation_for_participant(db, conversation_id, user)
    message = _message_for_conversation(db, conversation_id, message_id)
    if message.deleted_for_everyone_at or _message_is_hidden(db, message.id, user.id):
        raise HTTPException(status_code=409, detail="Deleted messages cannot be reacted to.")
    if payload.emoji not in ALLOWED_REACTIONS:
        raise HTTPException(status_code=422, detail="Choose a supported reaction.")
    reaction = db.scalar(
        select(MessageReaction).where(
            MessageReaction.message_id == message.id,
            MessageReaction.user_id == user.id,
        )
    )
    if reaction is None:
        reaction = MessageReaction(message_id=message.id, user_id=user.id, emoji=payload.emoji)
        db.add(reaction)
    elif reaction.emoji == payload.emoji:
        db.delete(reaction)
    else:
        reaction.emoji = payload.emoji
    db.commit()
    db.refresh(message)
    return _serialize_message(message, user.id)


@router.post("/{conversation_id}/messages/{message_id}/forward", status_code=status.HTTP_201_CREATED)
def forward_message(
    conversation_id: int,
    message_id: int,
    payload: MessageForwardInput,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    _conversation_for_participant(db, conversation_id, user)
    source = _message_for_conversation(db, conversation_id, message_id)
    destination = _conversation_for_participant(db, payload.destination_conversation_id, user)
    if source.deleted_for_everyone_at or _message_is_hidden(db, source.id, user.id):
        raise HTTPException(status_code=409, detail="Deleted messages cannot be forwarded.")
    forwarded = Message(
        conversation_id=destination.id,
        sender_id=user.id,
        body=source.body,
        kind=source.kind,
        forwarded_from_message_id=source.id,
    )
    db.add(forwarded)
    db.flush()
    for attachment in source.attachments:
        original_path = ATTACHMENT_DIR / attachment.stored_name
        if not original_path.is_file():
            raise HTTPException(status_code=404, detail="The media attachment is no longer available.")
        stored_name = f"{uuid.uuid4().hex}{original_path.suffix}"
        shutil.copyfile(original_path, ATTACHMENT_DIR / stored_name)
        db.add(
            MessageAttachment(
                message_id=forwarded.id,
                kind=attachment.kind,
                original_name=attachment.original_name,
                stored_name=stored_name,
                mime_type=attachment.mime_type,
                size_bytes=attachment.size_bytes,
                duration_seconds=attachment.duration_seconds,
            )
        )
    recipient_id = (
        destination.technician_id
        if user.id == destination.customer_id
        else destination.customer_id
    )
    _add_notification(
        db,
        recipient_id=recipient_id,
        event_key=f"forward:{destination.id}:{forwarded.id}",
        kind="message",
        title=f"{user.name} forwarded a message.",
        body=forwarded.body[:500] or None,
        conversation_id=destination.id,
    )
    db.commit()
    db.refresh(forwarded)
    return _serialize_message(forwarded, user.id)


@router.get("/{conversation_id}/search")
def search_messages(
    conversation_id: int,
    q: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    _conversation_for_participant(db, conversation_id, user)
    query = q.strip()
    if len(query) < 2:
        raise HTTPException(status_code=422, detail="Enter at least two characters to search.")
    messages = db.scalars(
        select(Message)
        .where(
            Message.conversation_id == conversation_id,
            Message.kind == "text",
            Message.body.ilike(f"%{query}%"),
            Message.deleted_for_everyone_at.is_(None),
        )
        .order_by(Message.created_at.desc())
        .limit(50)
    ).all()
    return [
        _serialize_message(message, user.id)
        for message in messages
        if not _message_is_hidden(db, message.id, user.id)
    ]


@router.patch("/{conversation_id}/preferences")
def update_conversation_preferences(
    conversation_id: int,
    payload: ConversationPreferenceUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    _conversation_for_participant(db, conversation_id, user)
    preference = db.scalar(
        select(ConversationPreference).where(
            ConversationPreference.conversation_id == conversation_id,
            ConversationPreference.user_id == user.id,
        )
    )
    if preference is None:
        preference = ConversationPreference(conversation_id=conversation_id, user_id=user.id)
        db.add(preference)
    for field in ("muted", "pinned", "archived", "read_receipts"):
        value = getattr(payload, field)
        if value is not None:
            setattr(preference, field, value)
    db.commit()
    return {
        "muted": preference.muted,
        "pinned": preference.pinned,
        "archived": preference.archived,
        "read_receipts": preference.read_receipts,
    }


@router.post("/{conversation_id}/clear-for-me")
def clear_conversation_for_me(
    conversation_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    _conversation_for_participant(db, conversation_id, user)
    messages = db.scalars(select(Message).where(Message.conversation_id == conversation_id)).all()
    existing = {
        state.message_id: state
        for state in db.scalars(
            select(MessageUserState).where(MessageUserState.user_id == user.id)
        ).all()
    }
    now = datetime.now(timezone.utc)
    for message in messages:
        state = existing.get(message.id)
        if state is None:
            db.add(MessageUserState(message_id=message.id, user_id=user.id, hidden_at=now))
        else:
            state.hidden_at = now
    db.commit()
    return {"cleared": True}


@router.post("/{conversation_id}/mark-unread")
def mark_conversation_unread(
    conversation_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    _conversation_for_participant(db, conversation_id, user)
    preference = db.scalar(
        select(ConversationPreference).where(
            ConversationPreference.conversation_id == conversation_id,
            ConversationPreference.user_id == user.id,
        )
    )
    if preference is None:
        preference = ConversationPreference(conversation_id=conversation_id, user_id=user.id)
        db.add(preference)
    preference.marked_unread_at = datetime.now(timezone.utc)
    db.commit()
    return {"marked_unread": True}


@router.post("/{conversation_id}/typing")
def update_typing_status(
    conversation_id: int,
    payload: TypingStatusInput,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    conversation = _conversation_for_participant(db, conversation_id, user)
    typing_status = db.scalar(
        select(ConversationTypingStatus).where(
            ConversationTypingStatus.conversation_id == conversation.id,
            ConversationTypingStatus.user_id == user.id,
        )
    )
    if payload.typing:
        expires_at = datetime.now(timezone.utc) + timedelta(seconds=6)
        if typing_status is None:
            typing_status = ConversationTypingStatus(
                conversation_id=conversation.id,
                user_id=user.id,
                expires_at=expires_at,
            )
            db.add(typing_status)
        else:
            typing_status.expires_at = expires_at
    else:
        if typing_status:
            db.delete(typing_status)
    peer_id = conversation.technician_id if user.id == conversation.customer_id else conversation.customer_id
    db.commit()
    peer_typing = db.scalar(
        select(ConversationTypingStatus.id).where(
            ConversationTypingStatus.conversation_id == conversation.id,
            ConversationTypingStatus.user_id == peer_id,
            ConversationTypingStatus.expires_at > datetime.now(timezone.utc),
        )
    ) is not None
    return {"typing": peer_typing}


@router.get("/{conversation_id}/typing")
def get_typing_status(
    conversation_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    conversation = _conversation_for_participant(db, conversation_id, user)
    peer_id = conversation.technician_id if user.id == conversation.customer_id else conversation.customer_id
    peer_typing = db.scalar(
        select(ConversationTypingStatus.id).where(
            ConversationTypingStatus.conversation_id == conversation.id,
            ConversationTypingStatus.user_id == peer_id,
            ConversationTypingStatus.expires_at > datetime.now(timezone.utc),
        )
    ) is not None
    return {"typing": peer_typing}


@router.post("/{conversation_id}/appointment")
def propose_appointment(
    conversation_id: int,
    payload: AppointmentProposal,
    db: Session = Depends(get_db),
    technician: User = Depends(require_roles("technician")),
):
    conversation = _conversation_for_participant(db, conversation_id, technician)
    if not conversation.request_id:
        raise HTTPException(status_code=409, detail="Link this conversation to a repair request before proposing an appointment.")
    repair = db.get(RepairRequest, conversation.request_id)
    if not repair or repair.status not in {"accepted", "scheduled", "in_progress"}:
        raise HTTPException(status_code=409, detail="Accept the request before proposing an appointment.")
    appointment_time = payload.appointment_time
    if appointment_time.tzinfo is None:
        appointment_time = appointment_time.replace(tzinfo=timezone.utc)
    if appointment_time <= datetime.now(timezone.utc):
        raise HTTPException(status_code=422, detail="Appointment time must be in the future.")
    repair.appointment_time = appointment_time
    if repair.status == "accepted":
        repair.status = "scheduled"
        db.add(StatusHistory(
            repair_id=repair.id,
            actor_id=technician.id,
            status="scheduled",
            note="Appointment proposed in conversation.",
        ))
    appointment = Appointment(
        conversation_id=conversation.id,
        repair_id=repair.id,
        customer_id=conversation.customer_id,
        technician_id=technician.id,
        proposed_time=appointment_time,
        status="CUSTOMER_CONFIRMATION_PENDING",
        proposed_by="technician",
    )
    db.add(appointment)
    db.flush()
    message = Message(
        conversation_id=conversation.id,
        sender_id=technician.id,
        kind="appointment",
        body=f"Appointment proposed for {appointment_time.isoformat()}.",
    )
    db.add(message)
    db.flush()
    _add_notification(
        db,
        recipient_id=conversation.customer_id,
        event_key=f"appointment-proposed:{appointment.id}",
        kind="appointment",
        title=f"{technician.name} proposed an appointment.",
        body=appointment_time.isoformat(),
        conversation_id=conversation.id,
        repair_id=repair.id,
        appointment_id=appointment.id,
    )
    db.commit()
    db.refresh(appointment)
    db.refresh(message)
    return {"appointment": serialize_appointment(appointment), "message": _serialize_message(message)}


def serialize_appointment(appointment: Appointment) -> dict:
    return {
        "id": appointment.id,
        "conversation_id": appointment.conversation_id,
        "repair_id": appointment.repair_id,
        "customer_id": appointment.customer_id,
        "technician_id": appointment.technician_id,
        "proposed_time": appointment.proposed_time,
        "status": appointment.status,
        "proposed_by": appointment.proposed_by,
        "customer_note": appointment.customer_note,
        "created_at": appointment.created_at,
        "updated_at": appointment.updated_at,
    }


@router.get("/{conversation_id}/appointments")
def list_appointments(
    conversation_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    conversation = _conversation_for_participant(db, conversation_id, user)
    appointments = db.scalars(
        select(Appointment)
        .where(Appointment.conversation_id == conversation.id)
        .order_by(Appointment.created_at.desc())
    ).all()
    return [serialize_appointment(appointment) for appointment in appointments]


@router.post("/appointments/{appointment_id}/action")
def appointment_action(
    appointment_id: int,
    payload: AppointmentAction,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    appointment = db.get(Appointment, appointment_id)
    if not appointment:
        raise HTTPException(status_code=404, detail="Appointment not found.")
    if user.id not in {appointment.customer_id, appointment.technician_id}:
        raise HTTPException(status_code=404, detail="Appointment not found.")

    if payload.action == "confirm":
        if user.id != appointment.customer_id:
            raise HTTPException(status_code=403, detail="Only the customer can confirm.")
        appointment.status = "CONFIRMED"
        title = "The appointment was confirmed."
        recipient_id = appointment.technician_id
    elif payload.action == "decline":
        if user.id != appointment.customer_id:
            raise HTTPException(status_code=403, detail="Only the customer can decline.")
        appointment.status = "DECLINED"
        title = "The customer declined the appointment."
        recipient_id = appointment.technician_id
    elif payload.action == "cancel":
        appointment.status = "CANCELLED"
        title = "The appointment was cancelled."
        recipient_id = (
            appointment.technician_id
            if user.id == appointment.customer_id
            else appointment.customer_id
        )
    elif payload.action == "request_change":
        if user.id != appointment.customer_id:
            raise HTTPException(status_code=403, detail="Only the customer can request a change.")
        if not payload.proposed_time:
            raise HTTPException(status_code=422, detail="Choose an alternative date and time.")
        appointment.status = "CHANGE_REQUESTED"
        appointment.proposed_time = payload.proposed_time
        appointment.proposed_by = "customer"
        appointment.customer_note = payload.note
        title = "The customer requested a different appointment time."
        recipient_id = appointment.technician_id
    else:
        raise HTTPException(status_code=422, detail="Invalid appointment action.")

    if payload.note:
        appointment.customer_note = payload.note
    db.flush()
    _add_notification(
        db,
        recipient_id=recipient_id,
        event_key=f"appointment:{appointment.id}:{appointment.status}",
        kind="appointment",
        title=title,
        body=appointment.proposed_time.isoformat(),
        conversation_id=appointment.conversation_id,
        repair_id=appointment.repair_id,
        appointment_id=appointment.id,
    )
    db.commit()
    db.refresh(appointment)
    return serialize_appointment(appointment)


@router.post("/{conversation_id}/attachments", status_code=status.HTTP_201_CREATED)
async def send_attachment(
    conversation_id: int,
    file: UploadFile = File(...),
    body: str = Form(""),
    duration_seconds: int | None = Form(None),
    reply_to_message_id: int | None = Form(None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    conversation = _conversation_for_participant(db, conversation_id, user)
    reply_to = None
    if reply_to_message_id is not None:
        reply_to = db.get(Message, reply_to_message_id)
        if (
            not reply_to
            or reply_to.conversation_id != conversation.id
            or reply_to.deleted_for_everyone_at is not None
            or _message_is_hidden(db, reply_to.id, user.id)
        ):
            raise HTTPException(status_code=404, detail="Message to reply to was not found.")
    data = await file.read(50 * 1024 * 1024 + 1)
    if len(data) > 50 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Attachment must be 50 MB or smaller.")

    mime = (file.content_type or "").lower().split(";", 1)[0].strip()
    image_mimes = {"image/jpeg", "image/png", "image/webp"}
    video_mimes = {"video/mp4", "video/webm"}
    voice_mimes = {"audio/webm", "audio/ogg", "audio/mpeg", "audio/wav", "audio/x-wav", "audio/mp4", "audio/aac"}
    if mime in image_mimes:
        kind = "image"
        max_size = 12 * 1024 * 1024
        try:
            from PIL import Image, UnidentifiedImageError
            image = Image.open(io.BytesIO(data))
            image.verify()
        except (UnidentifiedImageError, OSError) as exc:
            raise HTTPException(status_code=400, detail="The image file is invalid.") from exc
    elif mime in video_mimes:
        kind = "video"
        max_size = 50 * 1024 * 1024
        if mime == "video/mp4" and b"ftyp" not in data[:32]:
            raise HTTPException(status_code=400, detail="The MP4 file is invalid.")
        if mime == "video/webm" and data[:4] != b"\x1a\x45\xdf\xa3":
            raise HTTPException(status_code=400, detail="The WebM file is invalid.")
    elif mime in voice_mimes:
        kind = "voice"
        max_size = 10 * 1024 * 1024
        if len(data) < 500:
            raise HTTPException(status_code=400, detail="The voice recording is empty or too short.")
        if duration_seconds is None or duration_seconds <= 0:
            raise HTTPException(status_code=422, detail="The voice recording duration is required.")
        if duration_seconds is not None and duration_seconds > 300:
            raise HTTPException(status_code=400, detail="Voice messages must be 5 minutes or shorter.")
        if mime == "audio/wav" or mime == "audio/x-wav":
            if data[:4] != b"RIFF" or data[8:12] != b"WAVE":
                raise HTTPException(status_code=400, detail="The WAV file is invalid.")
        elif mime == "audio/mpeg" and not (data[:3] == b"ID3" or data[:1] == b"\xff"):
            raise HTTPException(status_code=400, detail="The MP3 file is invalid.")
        elif mime in {"audio/mp4", "audio/aac"}:
            if b"ftyp" not in data[:32]:
                raise HTTPException(status_code=400, detail="The audio file is invalid.")
        elif mime in {"audio/webm", "audio/ogg"}:
            expected = b"\x1a\x45\xdf\xa3" if mime == "audio/webm" else b"OggS"
            if data[:4] != expected:
                raise HTTPException(status_code=400, detail="The audio file is invalid.")
    else:
        raise HTTPException(status_code=415, detail="Unsupported attachment type.")
    if len(data) > max_size:
        raise HTTPException(status_code=413, detail=f"{kind.title()} attachment is too large.")

    extension = {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
        "video/mp4": ".mp4",
        "video/webm": ".webm",
        "audio/webm": ".webm",
        "audio/ogg": ".ogg",
        "audio/mpeg": ".mp3",
        "audio/wav": ".wav",
        "audio/x-wav": ".wav",
        "audio/mp4": ".m4a",
        "audio/aac": ".aac",
    }[mime]
    stored_name = f"{uuid.uuid4().hex}{extension}"
    path = ATTACHMENT_DIR / stored_name
    path.write_bytes(data)

    message = Message(
        conversation_id=conversation.id,
        sender_id=user.id,
        kind=kind,
        body=body.strip(),
        reply_to_message_id=reply_to.id if reply_to else None,
    )
    db.add(message)
    db.flush()
    db.add(
        MessageAttachment(
            message_id=message.id,
            kind=kind,
            original_name=Path(file.filename or f"attachment{extension}").name[:255],
            stored_name=stored_name,
            mime_type=mime,
            size_bytes=len(data),
            duration_seconds=duration_seconds,
        )
    )
    other_id = conversation.technician_id if user.id == conversation.customer_id else conversation.customer_id
    _add_notification(
        db,
        recipient_id=other_id,
        event_key=f"{kind}:{conversation.id}:{message.id}",
        kind=kind,
        title=f"{user.name} shared a {kind}.",
        body=body.strip() or None,
        conversation_id=conversation.id,
    )
    db.commit()
    db.refresh(message)
    return _serialize_message(message)


@router.get("/attachments/{attachment_id}")
def download_attachment(
    attachment_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    attachment = db.get(MessageAttachment, attachment_id)
    if not attachment:
        raise HTTPException(status_code=404, detail="Attachment not found.")
    message = db.get(Message, attachment.message_id)
    conversation = db.get(Conversation, message.conversation_id) if message else None
    if not conversation or user.id not in {conversation.customer_id, conversation.technician_id}:
        raise HTTPException(status_code=404, detail="Attachment not found.")
    if message.deleted_for_everyone_at or _message_is_hidden(db, message.id, user.id):
        raise HTTPException(status_code=404, detail="Attachment not found.")
    path = ATTACHMENT_DIR / attachment.stored_name
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Attachment is no longer available.")
    return FileResponse(path, media_type=attachment.mime_type, filename=attachment.original_name)
