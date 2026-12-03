from datetime import datetime, timezone
from decimal import Decimal
from typing import Optional
from fastapi import HTTPException, status
from sqlalchemy.orm import Session
from app.models.invoice import Invoice
from app.models.payment import Payment
from app.models.user import User
from app.schemas.payment import PaymentCreate
from app.services.audit_service import create_notification, log_audit

ALLOWED_PAYMENT_METHODS = {"CREDIT_CARD", "BANK_TRANSFER", "ACH", "CHECK", "CASH"}


def generate_payment_number(db: Session) -> str:
    """Generate unique sequential payment number like PAY-2026-0001."""
    year = datetime.now(timezone.utc).year
    prefix = f"PAY-{year}-"
    existing = (
        db.query(Payment.payment_number)
        .filter(Payment.payment_number.like(f"{prefix}%"))
        .all()
    )
    max_seq = 0
    for (num,) in existing:
        try:
            max_seq = max(max_seq, int(num.split("-")[-1]))
        except ValueError:
            continue
    return f"{prefix}{max_seq + 1:04d}"


def process_payment(
    db: Session,
    data: PaymentCreate,
    actor: Optional[User] = None,
) -> Payment:
    if not data.invoice_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invoice ID is required for payment recording",
        )

    method = data.payment_method.upper()
    if method not in ALLOWED_PAYMENT_METHODS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid payment method '{data.payment_method}'. Allowed: {sorted(ALLOWED_PAYMENT_METHODS)}",
        )

    invoice = db.query(Invoice).filter(Invoice.id == data.invoice_id).first()
    if not invoice:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invoice not found",
        )

    if invoice.status == "CANCELLED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot record payment against a cancelled invoice",
        )

    if invoice.status == "DRAFT":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invoice must be confirmed before recording payments",
        )

    if invoice.status == "PAID":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invoice is already fully paid",
        )

    outstanding = (invoice.total_amount - invoice.paid_amount).quantize(Decimal("0.01"))
    if data.amount > outstanding:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Payment amount (${data.amount}) exceeds outstanding balance (${outstanding})",
        )

    payment = Payment(
        payment_number=generate_payment_number(db),
        invoice_id=invoice.id,
        amount=data.amount.quantize(Decimal("0.01")),
        payment_method=method,
        payment_date=data.get_payment_date(),
        note=data.note or "Simulated development payment settlement",
    )
    db.add(payment)
    db.flush()

    invoice.paid_amount = (invoice.paid_amount + payment.amount).quantize(Decimal("0.01"))
    if invoice.paid_amount >= invoice.total_amount:
        invoice.status = "PAID"

    log_audit(
        db,
        action="PAYMENT_RECORD",
        entity_type="payment",
        entity_id=str(payment.id),
        details=f"Recorded {payment.payment_number} (${payment.amount}) via {method} against {invoice.invoice_number}",
        actor=actor,
    )
    create_notification(
        db,
        title="Payment Recorded",
        message=f"Payment {payment.payment_number} (${payment.amount}) reconciled against {invoice.invoice_number}.",
        notif_type="success",
        entity_type="payment",
        entity_id=str(payment.id),
    )

    db.commit()
    db.refresh(payment)
    db.refresh(invoice)
    return payment
