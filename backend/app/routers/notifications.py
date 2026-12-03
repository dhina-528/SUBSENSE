import uuid
from typing import List
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.core.dependencies import get_current_user, require_roles
from app.db.database import get_db
from app.models.audit_log import AuditLog
from app.models.notification import Notification
from app.models.user import User
from app.schemas.notification import AuditLogResponse, NotificationResponse

router = APIRouter(tags=["Notifications & Audit Logs"])


def _visible_notifications_query(db: Session, user: User):
    if user.role.upper() in {"ADMIN", "STAFF"}:
        return db.query(Notification).filter(
            (Notification.user_id.is_(None)) | (Notification.user_id == user.id)
        )
    return db.query(Notification).filter(Notification.user_id == user.id)


@router.get("/notifications", response_model=List[NotificationResponse])
def list_notifications(
    limit: int = Query(default=50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        _visible_notifications_query(db, current_user)
        .order_by(Notification.created_at.desc())
        .limit(limit)
        .all()
    )


@router.patch("/notifications/{notification_id}/read", response_model=NotificationResponse)
def mark_notification_read(
    notification_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = _visible_notifications_query(db, current_user).filter(Notification.id == notification_id).first()
    if not notif:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    notif.is_read = True
    db.commit()
    db.refresh(notif)
    return notif


@router.post("/notifications/mark-all-read")
def mark_all_notifications_read(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    items = _visible_notifications_query(db, current_user).filter(Notification.is_read.is_(False)).all()
    for item in items:
        item.is_read = True
    db.commit()
    return {"success": True, "updated": len(items)}


@router.delete("/notifications/clear")
def clear_notifications(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    items = _visible_notifications_query(db, current_user).all()
    count = len(items)
    for item in items:
        db.delete(item)
    db.commit()
    return {"success": True, "deleted": count}


@router.get("/audit-logs", response_model=List[AuditLogResponse])
def list_audit_logs(
    limit: int = Query(default=50, ge=1, le=200),
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    return db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit).all()
