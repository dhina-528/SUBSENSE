import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import List, Optional
from fastapi import HTTPException, status
from sqlalchemy.orm import Session
from app.models.customer import Customer
from app.models.plan import Plan
from app.models.product import Product, ProductVariant
from app.models.subscription import Subscription, SubscriptionLine
from app.models.subscription_history import SubscriptionHistory
from app.models.user import User
from app.schemas.subscription import SubscriptionCreate, SubscriptionLineCreate, SubscriptionUpdate
from app.services.audit_service import create_notification, log_audit

VALID_TRANSITIONS = {
    "DRAFT": ["QUOTATION", "CONFIRMED", "ACTIVE", "CLOSED"],
    "QUOTATION": ["CONFIRMED", "CLOSED"],
    "CONFIRMED": ["ACTIVE", "CLOSED"],
    "ACTIVE": ["PAUSED", "CLOSED"],
    "PAUSED": ["ACTIVE", "CLOSED"],
    "CLOSED": [],  # Terminal state
}


def generate_subscription_number(db: Session) -> str:
    """Generate unique sequential subscription number like SUB-2026-0001."""
    year = datetime.now(timezone.utc).year
    prefix = f"SUB-{year}-"
    existing = (
        db.query(Subscription.subscription_number)
        .filter(Subscription.subscription_number.like(f"{prefix}%"))
        .all()
    )
    max_seq = 0
    for (num,) in existing:
        try:
            max_seq = max(max_seq, int(num.split("-")[-1]))
        except ValueError:
            continue
    return f"{prefix}{max_seq + 1:04d}"


def validate_subscription_transition(current_status: str, new_status: str):
    curr = current_status.upper()
    nxt = new_status.upper()
    if curr == nxt:
        return
    allowed = VALID_TRANSITIONS.get(curr, [])
    if nxt not in allowed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid subscription transition: cannot transition from '{curr}' to '{nxt}'. Allowed: {allowed}",
        )


def calculate_subscription_totals(
    db: Session,
    lines_data: List[SubscriptionLineCreate],
) -> tuple[Decimal, Decimal, Decimal, Decimal, list[dict]]:
    """Compute subtotal, tax_total, discount_total, grand_total, and resolved line dicts."""
    subtotal = Decimal("0.00")
    tax_total = Decimal("0.00")
    discount_total = Decimal("0.00")
    resolved_lines = []

    for line_in in lines_data:
        product = db.query(Product).filter(Product.id == line_in.product_id).first()
        if not product or not product.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Product {line_in.product_id} not found or inactive",
            )

        unit_price = line_in.unit_price
        if unit_price is None or unit_price == Decimal("0.00"):
            unit_price = product.sales_price
            if line_in.variant_id:
                variant = (
                    db.query(ProductVariant)
                    .filter(
                        ProductVariant.id == line_in.variant_id,
                        ProductVariant.product_id == product.id,
                    )
                    .first()
                )
                if variant and variant.is_active:
                    unit_price += variant.additional_price

        qty = line_in.quantity
        line_base = (unit_price * Decimal(qty)).quantize(Decimal("0.01"))
        disc = min(line_in.discount_amount, line_base).quantize(Decimal("0.01"))
        line_after_disc = line_base - disc
        tax = ((line_after_disc * line_in.tax_rate) / Decimal("100.00")).quantize(Decimal("0.01"))
        line_total = (line_after_disc + tax).quantize(Decimal("0.01"))

        subtotal += line_base
        discount_total += disc
        tax_total += tax

        resolved_lines.append({
            "product_id": line_in.product_id,
            "variant_id": line_in.variant_id,
            "quantity": qty,
            "unit_price": unit_price,
            "tax_rate": line_in.tax_rate,
            "discount_amount": disc,
            "total": line_total,
        })

    grand_total = (subtotal - discount_total + tax_total).quantize(Decimal("0.01"))
    return subtotal, tax_total, discount_total, grand_total, resolved_lines


def record_subscription_history(
    db: Session,
    *,
    subscription_id: uuid.UUID,
    from_status: Optional[str],
    to_status: str,
    reason: Optional[str] = None,
    actor: Optional[User] = None,
) -> SubscriptionHistory:
    entry = SubscriptionHistory(
        subscription_id=subscription_id,
        from_status=from_status,
        to_status=to_status,
        reason=reason,
        changed_by_user_id=actor.id if actor else None,
    )
    db.add(entry)
    return entry


def create_subscription(
    db: Session,
    data: SubscriptionCreate,
    actor: Optional[User] = None,
) -> Subscription:
    customer = db.query(Customer).filter(Customer.id == data.customer_id).first()
    if not customer or not customer.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Customer not found or inactive",
        )

    plan = db.query(Plan).filter(Plan.id == data.plan_id).first()
    if not plan or not plan.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Plan not found or inactive",
        )

    if data.expiry_date <= data.start_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Expiry date must be after start date",
        )

    total_qty = sum(line.quantity for line in data.lines)
    if data.lines and total_qty < plan.min_quantity:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Plan '{plan.name}' requires a minimum quantity of {plan.min_quantity}.",
        )

    subtotal, tax_total, discount_total, grand_total, resolved_lines = calculate_subscription_totals(
        db, data.lines
    )

    req_status = (data.status or "DRAFT").upper()
    if req_status not in VALID_TRANSITIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid initial subscription status '{req_status}'",
        )

    next_billing = data.start_date if req_status == "ACTIVE" else None

    sub = Subscription(
        subscription_number=generate_subscription_number(db),
        customer_id=data.customer_id,
        plan_id=data.plan_id,
        quotation_id=data.quotation_id,
        status=req_status,
        start_date=data.start_date,
        expiry_date=data.expiry_date,
        next_billing_date=next_billing,
        payment_terms=data.payment_terms,
        subtotal=subtotal,
        tax_total=tax_total,
        discount_total=discount_total,
        grand_total=grand_total,
        auto_close=data.auto_close or plan.can_auto_close,
    )
    db.add(sub)
    db.flush()

    for line_dict in resolved_lines:
        db.add(SubscriptionLine(subscription_id=sub.id, **line_dict))

    record_subscription_history(
        db,
        subscription_id=sub.id,
        from_status=None,
        to_status=req_status,
        reason="Subscription created",
        actor=actor,
    )
    log_audit(
        db,
        action="SUBSCRIPTION_CREATE",
        entity_type="subscription",
        entity_id=str(sub.id),
        details=f"Created subscription {sub.subscription_number} ({req_status})",
        actor=actor,
    )
    if req_status in {"CONFIRMED", "ACTIVE"}:
        create_notification(
            db,
            title=f"Subscription {req_status.title()}",
            message=f"{sub.subscription_number} for {customer.company_name} is now {req_status}.",
            notif_type="success",
            entity_type="subscription",
            entity_id=str(sub.id),
        )

    db.commit()
    db.refresh(sub)
    return sub


def update_subscription(
    db: Session,
    subscription: Subscription,
    data: SubscriptionUpdate,
    actor: Optional[User] = None,
) -> Subscription:
    if subscription.status == "CLOSED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Closed subscriptions cannot be modified.",
        )

    if data.plan_id is not None:
        plan = db.query(Plan).filter(Plan.id == data.plan_id, Plan.is_active.is_(True)).first()
        if not plan:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Plan not found or inactive")
        subscription.plan_id = data.plan_id

    if data.start_date is not None:
        subscription.start_date = data.start_date
    if data.expiry_date is not None:
        subscription.expiry_date = data.expiry_date
    if subscription.expiry_date <= subscription.start_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Expiry date must be after start date",
        )
    if data.payment_terms is not None:
        subscription.payment_terms = data.payment_terms
    if data.auto_close is not None:
        subscription.auto_close = data.auto_close

    if data.lines is not None:
        subtotal, tax_total, discount_total, grand_total, resolved_lines = calculate_subscription_totals(
            db, data.lines
        )
        subscription.subtotal = subtotal
        subscription.tax_total = tax_total
        subscription.discount_total = discount_total
        subscription.grand_total = grand_total
        db.query(SubscriptionLine).filter(SubscriptionLine.subscription_id == subscription.id).delete()
        for line_dict in resolved_lines:
            db.add(SubscriptionLine(subscription_id=subscription.id, **line_dict))

    log_audit(
        db,
        action="SUBSCRIPTION_UPDATE",
        entity_type="subscription",
        entity_id=str(subscription.id),
        details=f"Updated subscription {subscription.subscription_number}",
        actor=actor,
    )
    db.commit()
    db.refresh(subscription)
    return subscription


def transition_subscription_status(
    db: Session,
    subscription: Subscription,
    new_status: str,
    reason: Optional[str] = None,
    actor: Optional[User] = None,
) -> Subscription:
    target = new_status.upper()
    previous = subscription.status.upper()
    validate_subscription_transition(previous, target)

    if target == "PAUSED" and subscription.plan and not subscription.plan.can_pause:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Plan '{subscription.plan.name}' does not allow pausing subscriptions.",
        )

    subscription.status = target
    if target == "PAUSED":
        subscription.pause_reason = reason or "Paused by operator"
    elif target == "ACTIVE":
        subscription.pause_reason = None
        if not subscription.next_billing_date:
            subscription.next_billing_date = subscription.start_date

    if previous != target:
        record_subscription_history(
            db,
            subscription_id=subscription.id,
            from_status=previous,
            to_status=target,
            reason=reason or f"Status transitioned from {previous} to {target}",
            actor=actor,
        )
        log_audit(
            db,
            action="SUBSCRIPTION_STATUS_CHANGE",
            entity_type="subscription",
            entity_id=str(subscription.id),
            details=f"{subscription.subscription_number}: {previous} -> {target}",
            actor=actor,
        )
        create_notification(
            db,
            title=f"Subscription {target.title()}",
            message=f"{subscription.subscription_number} transitioned from {previous} to {target}.",
            notif_type="warning" if target in {"PAUSED", "CLOSED"} else "success",
            entity_type="subscription",
            entity_id=str(subscription.id),
        )

    db.commit()
    db.refresh(subscription)
    return subscription
