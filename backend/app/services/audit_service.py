from typing import Optional
import uuid
from sqlalchemy.orm import Session
from app.models.audit_log import AuditLog
from app.models.notification import Notification
from app.models.user import User


def log_audit(
    db: Session,
    *,
    action: str,
    entity_type: str,
    entity_id: Optional[str] = None,
    details: Optional[str] = None,
    actor: Optional[User] = None,
) -> AuditLog:
    """Create an audit log record in the current database session."""
    entry = AuditLog(
        actor_user_id=actor.id if actor else None,
        actor_email=actor.email if actor else None,
        actor_role=actor.role if actor else None,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id is not None else None,
        details=details,
    )
    db.add(entry)
    return entry


def create_notification(
    db: Session,
    *,
    title: str,
    message: str,
    notif_type: str = "info",
    user_id: Optional[uuid.UUID] = None,
    entity_type: Optional[str] = None,
    entity_id: Optional[str] = None,
) -> Notification:
    """Create an in-app notification record in the current database session."""
    notif = Notification(
        user_id=user_id,
        title=title,
        message=message,
        type=notif_type,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id is not None else None,
        is_read=False,
    )
    db.add(notif)
    return notif
