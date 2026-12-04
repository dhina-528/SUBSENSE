import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import List, Optional
from dateutil.relativedelta import relativedelta
from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.models.customer import Customer
from app.models.invoice import Invoice, InvoiceLine
from app.models.product import Product
from app.models.subscription import Subscription
from app.models.user import User
from app.schemas.invoice import BillingRunResponse, InvoiceCreate
from app.services.audit_service import create_notification, log_audit
from app.services.email_service import send_invoice_notification_email
from app.utils.date_utils import get_next_period_dates


def generate_invoice_number(db: Session) -> str:
    """Generate unique sequential invoice number like INV-2026-0001."""
    year = datetime.now(timezone.utc).year
    prefix = f"INV-{year}-"
    existing = (
        db.query(Invoice.invoice_number)
        .filter(Invoice.invoice_number.like(f"{prefix}%"))
        .all()
    )
    max_seq = 0
    for (num,) in existing:
        try:
            max_seq = max(max_seq, int(num.split("-")[-1]))
        except ValueError:
            continue
    return f"{prefix}{max_seq + 1:04d}"


def calculate_due_date(issue_date: date, payment_terms: str) -> date:
    """Determine invoice due date based on payment terms."""
    terms = payment_terms.lower()
    if "15" in terms:
        return issue_date + relativedelta(days=15)
    if "30" in terms:
        return issue_date + relativedelta(days=30)
    if "60" in terms:
        return issue_date + relativedelta(days=60)
    if "end of month" in terms:
        return issue_date + relativedelta(day=31)
    return issue_date


def _notify_invoice_email(invoice: Invoice, event: str) -> None:
    if invoice.customer and invoice.customer.email:
        send_invoice_notification_email(
            to_email=invoice.customer.email,
            customer_name=invoice.customer.contact_name or invoice.customer.company_name,
            invoice_number=invoice.invoice_number,
            total_amount=f"{invoice.total_amount:.2f}",
            due_date=str(invoice.due_date),
            event=event,
        )


def generate_invoice_for_subscription(
    db: Session,
    subscription: Subscription,
    period_start: date,
    period_end: date,
    issue_date: Optional[date] = None,
    actor: Optional[User] = None,
) -> Optional[Invoice]:
    """
    Generate a recurring invoice for an active subscription.
    Enforces idempotency via pre-check and DB UniqueConstraint(subscription_id, period_start, period_end).
    """
    if not issue_date:
        issue_date = date.today()

    existing = (
        db.query(Invoice)
        .filter(
            Invoice.subscription_id == subscription.id,
            Invoice.period_start == period_start,
            Invoice.period_end == period_end,
        )
        .first()
    )
    if existing:
        return None

    due_date = calculate_due_date(issue_date, subscription.payment_terms)

    invoice = Invoice(
        invoice_number=generate_invoice_number(db),
        subscription_id=subscription.id,
        customer_id=subscription.customer_id,
        status="DRAFT",
        issue_date=issue_date,
        due_date=due_date,
        period_start=period_start,
        period_end=period_end,
        subtotal=subscription.subtotal,
        tax_amount=subscription.tax_total,
        discount_amount=subscription.discount_total,
        total_amount=subscription.grand_total,
        paid_amount=Decimal("0.00"),
        notes=f"Auto-generated recurring invoice for period {period_start} to {period_end}",
    )
    db.add(invoice)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        return None

    for s_line in subscription.lines:
        db.add(
            InvoiceLine(
                invoice_id=invoice.id,
                product_id=s_line.product_id,
                variant_id=s_line.variant_id,
                description=f"Subscription billing ({subscription.subscription_number})",
                quantity=s_line.quantity,
                unit_price=s_line.unit_price,
                tax_rate=s_line.tax_rate,
                discount_amount=s_line.discount_amount,
                amount=s_line.total,
            )
        )

    subscription.next_billing_date = period_end
    if subscription.auto_close and period_end >= subscription.expiry_date:
        subscription.status = "CLOSED"

    log_audit(
        db,
        action="INVOICE_GENERATE",
        entity_type="invoice",
        entity_id=str(invoice.id),
        details=f"Generated {invoice.invoice_number} for {subscription.subscription_number} ({period_start}..{period_end})",
        actor=actor,
    )
    create_notification(
        db,
        title="Recurring Invoice Drafted",
        message=f"Draft invoice {invoice.invoice_number} generated for {subscription.subscription_number}.",
        notif_type="info",
        entity_type="invoice",
        entity_id=str(invoice.id),
    )

    db.commit()
    db.refresh(invoice)
    _notify_invoice_email(invoice, "DRAFTED")
    return invoice


def execute_billing_run(
    db: Session,
    as_of_date: Optional[date] = None,
    actor: Optional[User] = None,
) -> BillingRunResponse:
    """
    Scan all ACTIVE subscriptions due for billing on or before as_of_date,
    generating recurring invoices without duplicate periods.
    """
    if not as_of_date:
        as_of_date = date.today()

    active_subs = (
        db.query(Subscription)
        .filter(
            Subscription.status == "ACTIVE",
            Subscription.start_date <= as_of_date,
            Subscription.expiry_date > as_of_date,
        )
        .all()
    )

    created_ids: List[uuid.UUID] = []
    total_amount = Decimal("0.00")
    skipped_count = 0

    for sub in active_subs:
        billing_start = sub.next_billing_date or sub.start_date
        if billing_start > as_of_date:
            continue

        _, billing_end = get_next_period_dates(billing_start, sub.plan.billing_frequency)
        if billing_end > sub.expiry_date:
            billing_end = sub.expiry_date

        invoice = generate_invoice_for_subscription(
            db=db,
            subscription=sub,
            period_start=billing_start,
            period_end=billing_end,
            issue_date=as_of_date,
            actor=actor,
        )

        if invoice:
            created_ids.append(invoice.id)
            total_amount += invoice.total_amount
        else:
            skipped_count += 1

    return BillingRunResponse(
        invoices_generated=len(created_ids),
        total_amount=total_amount,
        invoice_ids=created_ids,
        skipped_existing=skipped_count,
    )


def create_manual_invoice(
    db: Session,
    data: InvoiceCreate,
    actor: Optional[User] = None,
) -> Invoice:
    customer = db.query(Customer).filter(Customer.id == data.customer_id).first()
    if not customer:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found")

    if data.period_end < data.period_start:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="period_end must be >= period_start")
    if data.due_date < data.issue_date:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="due_date must be >= issue_date")

    if data.subscription_id:
        existing = (
            db.query(Invoice)
            .filter(
                Invoice.subscription_id == data.subscription_id,
                Invoice.period_start == data.period_start,
                Invoice.period_end == data.period_end,
            )
            .first()
        )
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An invoice already exists for this subscription billing period.",
            )

    subtotal = Decimal("0.00")
    tax_amount = Decimal("0.00")
    discount_amount = Decimal("0.00")
    resolved_lines = []

    for line in data.lines:
        product = db.query(Product).filter(Product.id == line.product_id).first()
        if not product:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Product {line.product_id} not found")
        line_base = (line.unit_price * Decimal(line.quantity)).quantize(Decimal("0.01"))
        disc = min(line.discount_amount, line_base).quantize(Decimal("0.01"))
        after_disc = line_base - disc
        tax = ((after_disc * line.tax_rate) / Decimal("100.00")).quantize(Decimal("0.01"))
        line_total = (after_disc + tax).quantize(Decimal("0.01"))

        subtotal += line_base
        discount_amount += disc
        tax_amount += tax
        resolved_lines.append({
            "product_id": line.product_id,
            "variant_id": line.variant_id,
            "description": line.description or product.name,
            "quantity": line.quantity,
            "unit_price": line.unit_price,
            "tax_rate": line.tax_rate,
            "discount_amount": disc,
            "amount": line_total,
        })

    total_amount = (subtotal - discount_amount + tax_amount).quantize(Decimal("0.01"))

    invoice = Invoice(
        invoice_number=generate_invoice_number(db),
        subscription_id=data.subscription_id,
        customer_id=data.customer_id,
        status="DRAFT",
        issue_date=data.issue_date,
        due_date=data.due_date,
        period_start=data.period_start,
        period_end=data.period_end,
        subtotal=subtotal,
        tax_amount=tax_amount,
        discount_amount=discount_amount,
        total_amount=total_amount,
        paid_amount=Decimal("0.00"),
        notes=data.notes,
    )
    db.add(invoice)
    try:
        db.flush()

        for line_dict in resolved_lines:
            db.add(InvoiceLine(invoice_id=invoice.id, **line_dict))

        log_audit(
            db,
            action="INVOICE_CREATE",
            entity_type="invoice",
            entity_id=str(invoice.id),
            details=f"Created manual invoice {invoice.invoice_number}",
            actor=actor,
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Invoice uniqueness conflict (duplicate invoice number or subscription billing period).",
        ) from exc
    db.refresh(invoice)
    return invoice


def confirm_invoice(
    db: Session,
    invoice: Invoice,
    actor: Optional[User] = None,
) -> Invoice:
    if invoice.status == "CONFIRMED":
        return invoice
    if invoice.status != "DRAFT":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Only DRAFT invoices can be confirmed (current status: {invoice.status}).",
        )
    invoice.status = "CONFIRMED"
    log_audit(
        db,
        action="INVOICE_CONFIRM",
        entity_type="invoice",
        entity_id=str(invoice.id),
        details=f"Confirmed invoice {invoice.invoice_number} (${invoice.total_amount})",
        actor=actor,
    )
    create_notification(
        db,
        title="Invoice Confirmed",
        message=f"Invoice {invoice.invoice_number} (${invoice.total_amount}) confirmed and ready for payment.",
        notif_type="info",
        entity_type="invoice",
        entity_id=str(invoice.id),
    )
    db.commit()
    db.refresh(invoice)
    _notify_invoice_email(invoice, "CONFIRMED")
    return invoice


def cancel_invoice(
    db: Session,
    invoice: Invoice,
    actor: Optional[User] = None,
) -> Invoice:
    if invoice.status == "CANCELLED":
        return invoice
    if invoice.status == "PAID" or (invoice.paid_amount or Decimal("0.00")) > Decimal("0.00"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invoices with recorded payments cannot be cancelled.",
        )
    invoice.status = "CANCELLED"
    log_audit(
        db,
        action="INVOICE_CANCEL",
        entity_type="invoice",
        entity_id=str(invoice.id),
        details=f"Cancelled invoice {invoice.invoice_number}",
        actor=actor,
    )
    db.commit()
    db.refresh(invoice)
    _notify_invoice_email(invoice, "CANCELLED")
    return invoice
