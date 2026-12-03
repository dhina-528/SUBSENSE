import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.core.dependencies import get_current_user, get_customer_for_user, require_roles
from app.db.database import get_db
from app.models.customer import Customer
from app.models.subscription import Subscription
from app.models.subscription_history import SubscriptionHistory
from app.models.user import User
from app.schemas.subscription import (
    SubscriptionCreate,
    SubscriptionPauseRequest,
    SubscriptionResponse,
    SubscriptionStatusUpdate,
    SubscriptionUpdate,
)
from app.services.subscription_service import (
    create_subscription,
    transition_subscription_status,
    update_subscription,
)

router = APIRouter(prefix="/subscriptions", tags=["Subscriptions"])


@router.get("", response_model=List[SubscriptionResponse])
def list_subscriptions(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    search: Optional[str] = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=500),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Subscription)

    if current_user.role.upper() == "CUSTOMER":
        own_customer = get_customer_for_user(current_user, db)
        if not own_customer:
            return []
        query = query.filter(Subscription.customer_id == own_customer.id)

    if status_filter and status_filter.upper() != "ALL":
        query = query.filter(Subscription.status == status_filter.upper())

    if search:
        pattern = f"%{search.strip()}%"
        query = query.join(Customer, Subscription.customer_id == Customer.id).filter(
            (Subscription.subscription_number.ilike(pattern))
            | (Customer.company_name.ilike(pattern))
        )

    return query.order_by(Subscription.created_at.desc()).offset(skip).limit(limit).all()


@router.post("", response_model=SubscriptionResponse, status_code=status.HTTP_201_CREATED)
def create_subscription_endpoint(
    data: SubscriptionCreate,
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    return create_subscription(db, data, actor=current_user)


@router.get("/{subscription_id}", response_model=SubscriptionResponse)
def get_subscription(
    subscription_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sub = db.query(Subscription).filter(Subscription.id == subscription_id).first()
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subscription not found")

    if current_user.role.upper() == "CUSTOMER":
        own_customer = get_customer_for_user(current_user, db)
        if not own_customer or sub.customer_id != own_customer.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied to other customer subscriptions")

    return sub


@router.put("/{subscription_id}", response_model=SubscriptionResponse)
def update_subscription_endpoint(
    subscription_id: uuid.UUID,
    data: SubscriptionUpdate,
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    sub = db.query(Subscription).filter(Subscription.id == subscription_id).first()
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subscription not found")
    return update_subscription(db, sub, data, actor=current_user)


@router.patch("/{subscription_id}/status", response_model=SubscriptionResponse)
def update_subscription_status(
    subscription_id: uuid.UUID,
    data: SubscriptionStatusUpdate,
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    sub = db.query(Subscription).filter(Subscription.id == subscription_id).first()
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subscription not found")
    return transition_subscription_status(
        db,
        sub,
        data.status,
        reason=data.reason,
        actor=current_user,
    )


@router.post("/{subscription_id}/pause", response_model=SubscriptionResponse)
def pause_subscription(
    subscription_id: uuid.UUID,
    data: Optional[SubscriptionPauseRequest] = None,
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    sub = db.query(Subscription).filter(Subscription.id == subscription_id).first()
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subscription not found")
    reason = data.reason if data else "Paused by operator"
    return transition_subscription_status(db, sub, "PAUSED", reason=reason, actor=current_user)


@router.post("/{subscription_id}/resume", response_model=SubscriptionResponse)
def resume_subscription(
    subscription_id: uuid.UUID,
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    sub = db.query(Subscription).filter(Subscription.id == subscription_id).first()
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subscription not found")
    return transition_subscription_status(db, sub, "ACTIVE", reason="Subscription resumed", actor=current_user)


@router.post("/{subscription_id}/close", response_model=SubscriptionResponse)
def close_subscription(
    subscription_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sub = db.query(Subscription).filter(Subscription.id == subscription_id).first()
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subscription not found")

    if current_user.role.upper() == "CUSTOMER":
        own_customer = get_customer_for_user(current_user, db)
        if not own_customer or sub.customer_id != own_customer.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        return transition_subscription_status(
            db,
            sub,
            "CLOSED",
            reason="Cancelled by customer via portal",
            actor=current_user,
        )

    return transition_subscription_status(db, sub, "CLOSED", reason="Closed by staff/admin", actor=current_user)


@router.get("/{subscription_id}/lifecycle-history")
def get_subscription_lifecycle_history(
    subscription_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sub = db.query(Subscription).filter(Subscription.id == subscription_id).first()
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subscription not found")
    if current_user.role.upper() == "CUSTOMER":
        own_customer = get_customer_for_user(current_user, db)
        if not own_customer or sub.customer_id != own_customer.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")

    entries = (
        db.query(SubscriptionHistory)
        .filter(SubscriptionHistory.subscription_id == sub.id)
        .order_by(SubscriptionHistory.changed_at.desc())
        .all()
    )
    return [
        {
            "id": str(e.id),
            "subscription_id": str(e.subscription_id),
            "from_status": e.from_status,
            "to_status": e.to_status,
            "reason": e.reason,
            "changed_at": e.changed_at,
        }
        for e in entries
    ]
