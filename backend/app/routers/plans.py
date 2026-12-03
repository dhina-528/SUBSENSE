import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.core.dependencies import get_current_user, require_roles
from app.db.database import get_db
from app.models.plan import Plan
from app.models.user import User
from app.schemas.plan import PlanCreate, PlanResponse, PlanUpdate
from app.services.audit_service import log_audit

router = APIRouter(prefix="/plans", tags=["Subscription Plans"])

ALLOWED_FREQUENCIES = {"DAILY", "WEEKLY", "MONTHLY", "YEARLY"}


@router.get("", response_model=List[PlanResponse])
def list_plans(
    billing_frequency: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    include_inactive: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Plan)
    if not include_inactive:
        query = query.filter(Plan.is_active.is_(True))
    if billing_frequency and billing_frequency.upper() != "ALL":
        query = query.filter(Plan.billing_frequency == billing_frequency.upper())
    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter((Plan.name.ilike(pattern)) | (Plan.description.ilike(pattern)))
    return query.order_by(Plan.price.asc()).all()


@router.post("", response_model=PlanResponse, status_code=status.HTTP_201_CREATED)
def create_plan(
    data: PlanCreate,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    freq = (data.billing_frequency or "MONTHLY").upper()
    if freq not in ALLOWED_FREQUENCIES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid billing_frequency '{data.billing_frequency}'. Allowed: {sorted(ALLOWED_FREQUENCIES)}",
        )
    if data.available_to and data.available_to < data.available_from:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="available_to must be on or after available_from",
        )

    plan = Plan(
        name=data.name.strip(),
        description=data.description,
        billing_frequency=freq,
        price=data.price,
        min_quantity=data.min_quantity,
        available_from=data.available_from,
        available_to=data.available_to,
        can_auto_close=data.can_auto_close,
        can_pause=data.can_pause,
        can_renew_early=data.can_renew_early,
        is_active=True,
    )
    db.add(plan)
    db.flush()

    log_audit(
        db,
        action="PLAN_CREATE",
        entity_type="plan",
        entity_id=str(plan.id),
        details=f"Created plan {plan.name} ({freq})",
        actor=current_user,
    )
    db.commit()
    db.refresh(plan)
    return plan


@router.get("/{plan_id}", response_model=PlanResponse)
def get_plan(
    plan_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    plan = db.query(Plan).filter(Plan.id == plan_id).first()
    if not plan:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan not found")
    return plan


@router.put("/{plan_id}", response_model=PlanResponse)
def update_plan(
    plan_id: uuid.UUID,
    data: PlanUpdate,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    plan = db.query(Plan).filter(Plan.id == plan_id).first()
    if not plan:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan not found")

    if data.name is not None:
        plan.name = data.name.strip()
    if data.description is not None:
        plan.description = data.description
    if data.billing_frequency is not None:
        freq = data.billing_frequency.upper()
        if freq not in ALLOWED_FREQUENCIES:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid billing_frequency")
        plan.billing_frequency = freq
    if data.price is not None:
        plan.price = data.price
    if data.min_quantity is not None:
        plan.min_quantity = data.min_quantity
    if data.available_from is not None:
        plan.available_from = data.available_from
    if data.available_to is not None:
        plan.available_to = data.available_to
    if data.can_auto_close is not None:
        plan.can_auto_close = data.can_auto_close
    if data.can_pause is not None:
        plan.can_pause = data.can_pause
    if data.can_renew_early is not None:
        plan.can_renew_early = data.can_renew_early
    if data.is_active is not None:
        plan.is_active = data.is_active

    log_audit(
        db,
        action="PLAN_UPDATE",
        entity_type="plan",
        entity_id=str(plan.id),
        details=f"Updated plan {plan.name}",
        actor=current_user,
    )
    db.commit()
    db.refresh(plan)
    return plan


@router.delete("/{plan_id}", status_code=status.HTTP_200_OK)
def deactivate_plan(
    plan_id: uuid.UUID,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    plan = db.query(Plan).filter(Plan.id == plan_id).first()
    if not plan:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan not found")

    plan.is_active = False
    log_audit(
        db,
        action="PLAN_DEACTIVATE",
        entity_type="plan",
        entity_id=str(plan.id),
        details=f"Deactivated plan {plan.name}",
        actor=current_user,
    )
    db.commit()
    return {"success": True, "message": "Plan deactivated"}
