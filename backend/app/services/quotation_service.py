from datetime import date, datetime, timezone
from decimal import Decimal
from typing import List, Optional
from fastapi import HTTPException, status
from sqlalchemy.orm import Session
from app.models.customer import Customer
from app.models.plan import Plan
from app.models.product import Product, ProductVariant
from app.models.quotation import Quotation, QuotationLine
from app.models.subscription import Subscription, SubscriptionLine
from app.models.user import User
from app.schemas.quotation import (
    QuotationConvertRequest,
    QuotationCreate,
    QuotationLineCreate,
    QuotationUpdate,
)
from app.services.audit_service import create_notification, log_audit
from app.services.subscription_service import (
    generate_subscription_number,
    record_subscription_history,
)
from app.utils.date_utils import get_next_period_dates


def generate_quotation_number(db: Session) -> str:
    """Generate unique sequential quotation number like QT-2026-0001."""
    year = datetime.now(timezone.utc).year
    prefix = f"QT-{year}-"
    existing = (
        db.query(Quotation.quotation_number)
        .filter(Quotation.quotation_number.like(f"{prefix}%"))
        .all()
    )
    max_seq = 0
    for (num,) in existing:
        try:
            max_seq = max(max_seq, int(num.split("-")[-1]))
        except ValueError:
            continue
    return f"{prefix}{max_seq + 1:04d}"


def calculate_quotation_totals(
    db: Session,
    lines_data: List[QuotationLineCreate],
) -> tuple[Decimal, Decimal, Decimal, Decimal, list[dict]]:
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
        after_disc = line_base - disc
        tax = ((after_disc * line_in.tax_rate) / Decimal("100.00")).quantize(Decimal("0.01"))
        line_total = (after_disc + tax).quantize(Decimal("0.01"))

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


def create_quotation(
    db: Session,
    data: QuotationCreate,
    actor: Optional[User] = None,
) -> Quotation:
    customer = db.query(Customer).filter(Customer.id == data.customer_id, Customer.is_active.is_(True)).first()
    if not customer:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Customer not found or inactive")

    plan = db.query(Plan).filter(Plan.id == data.plan_id, Plan.is_active.is_(True)).first()
    if not plan:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Plan not found or inactive")

    subtotal, tax_total, discount_total, grand_total, resolved_lines = calculate_quotation_totals(db, data.lines)

    quote = Quotation(
        quotation_number=generate_quotation_number(db),
        customer_id=data.customer_id,
        plan_id=data.plan_id,
        status="DRAFT",
        valid_until=data.valid_until,
        payment_terms=data.payment_terms,
        subtotal=subtotal,
        tax_total=tax_total,
        discount_total=discount_total,
        grand_total=grand_total,
        notes=data.notes,
    )
    db.add(quote)
    db.flush()

    for line_dict in resolved_lines:
        db.add(QuotationLine(quotation_id=quote.id, **line_dict))

    log_audit(
        db,
        action="QUOTATION_CREATE",
        entity_type="quotation",
        entity_id=str(quote.id),
        details=f"Created quotation {quote.quotation_number} for {customer.company_name}",
        actor=actor,
    )
    db.commit()
    db.refresh(quote)
    return quote


def update_quotation(
    db: Session,
    quote: Quotation,
    data: QuotationUpdate,
    actor: Optional[User] = None,
) -> Quotation:
    if quote.status == "ACCEPTED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Converted/accepted quotations cannot be modified.",
        )

    if data.valid_until is not None:
        quote.valid_until = data.valid_until
    if data.payment_terms is not None:
        quote.payment_terms = data.payment_terms
    if data.status is not None:
        normalized = data.status.upper()
        if normalized not in {"DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED"}:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid quotation status")
        quote.status = normalized
    if data.notes is not None:
        quote.notes = data.notes

    if data.lines is not None:
        subtotal, tax_total, discount_total, grand_total, resolved_lines = calculate_quotation_totals(db, data.lines)
        quote.subtotal = subtotal
        quote.tax_total = tax_total
        quote.discount_total = discount_total
        quote.grand_total = grand_total
        db.query(QuotationLine).filter(QuotationLine.quotation_id == quote.id).delete()
        for line_dict in resolved_lines:
            db.add(QuotationLine(quotation_id=quote.id, **line_dict))

    log_audit(
        db,
        action="QUOTATION_UPDATE",
        entity_type="quotation",
        entity_id=str(quote.id),
        details=f"Updated quotation {quote.quotation_number}",
        actor=actor,
    )
    db.commit()
    db.refresh(quote)
    return quote


def convert_quotation_to_subscription(
    db: Session,
    quote: Quotation,
    data: QuotationConvertRequest,
    actor: Optional[User] = None,
) -> Subscription:
    if quote.status == "ACCEPTED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Quotation has already been converted into a subscription.",
        )
    if quote.status in {"REJECTED", "EXPIRED"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Quotation in '{quote.status}' status cannot be converted.",
        )

    target_status = (data.target_status or "CONFIRMED").upper()
    if target_status not in {"CONFIRMED", "ACTIVE"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="target_status must be 'CONFIRMED' or 'ACTIVE'",
        )

    start_date = data.start_date or date.today()
    plan = db.query(Plan).filter(Plan.id == quote.plan_id).first()
    frequency = plan.billing_frequency if plan else "MONTHLY"
    _, expiry_date = get_next_period_dates(start_date, frequency)

    sub = Subscription(
        subscription_number=generate_subscription_number(db),
        customer_id=quote.customer_id,
        plan_id=quote.plan_id,
        quotation_id=quote.id,
        status=target_status,
        start_date=start_date,
        expiry_date=expiry_date,
        next_billing_date=start_date if target_status == "ACTIVE" else None,
        payment_terms=quote.payment_terms,
        subtotal=quote.subtotal,
        tax_total=quote.tax_total,
        discount_total=quote.discount_total,
        grand_total=quote.grand_total,
        auto_close=plan.can_auto_close if plan else False,
    )
    db.add(sub)
    db.flush()

    for q_line in quote.lines:
        db.add(
            SubscriptionLine(
                subscription_id=sub.id,
                product_id=q_line.product_id,
                variant_id=q_line.variant_id,
                quantity=q_line.quantity,
                unit_price=q_line.unit_price,
                tax_rate=q_line.tax_rate,
                discount_amount=q_line.discount_amount,
                total=q_line.total,
            )
        )

    quote.status = "ACCEPTED"

    record_subscription_history(
        db,
        subscription_id=sub.id,
        from_status=None,
        to_status=target_status,
        reason=f"Converted from quotation {quote.quotation_number}",
        actor=actor,
    )
    log_audit(
        db,
        action="QUOTATION_CONVERT",
        entity_type="quotation",
        entity_id=str(quote.id),
        details=f"Converted {quote.quotation_number} -> {sub.subscription_number} ({target_status})",
        actor=actor,
    )
    create_notification(
        db,
        title="Quotation Converted",
        message=f"{quote.quotation_number} converted to {sub.subscription_number} ({target_status}).",
        notif_type="success",
        entity_type="subscription",
        entity_id=str(sub.id),
    )

    db.commit()
    db.refresh(sub)
    return sub
