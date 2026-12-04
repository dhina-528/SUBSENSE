from datetime import date, datetime, timezone
from decimal import Decimal
import hashlib
from typing import Optional
import uuid
from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.invoice import Invoice
from app.models.payment import Payment, PaymentWebhookEvent
from app.models.user import User
from app.schemas.payment import (
    CheckoutSessionCreateRequest,
    CheckoutSessionResponse,
    PaymentCreate,
)
from app.services.audit_service import create_notification, log_audit
from app.services.email_service import send_invoice_notification_email
from app.services.payment_gateway import get_payment_provider

ALLOWED_PAYMENT_METHODS = {"CREDIT_CARD", "BANK_TRANSFER", "ACH", "CHECK", "CASH", "RAZORPAY", "STRIPE"}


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


def _get_invoice_for_update(db: Session, invoice_id: uuid.UUID) -> Optional[Invoice]:
    query = db.query(Invoice).filter(Invoice.id == invoice_id)
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        query = query.with_for_update()
    return query.first()


def _validate_payable_invoice(db: Session, invoice_id: uuid.UUID, amount: Optional[Decimal] = None) -> Invoice:
    invoice = _get_invoice_for_update(db, invoice_id)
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
    if amount is not None and amount > outstanding:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Payment amount (${amount}) exceeds outstanding balance (${outstanding})",
        )
    return invoice


def reconcile_gateway_payment(
    db: Session,
    *,
    invoice: Invoice,
    amount: Decimal,
    method: str,
    provider_name: str,
    provider_order_id: Optional[str],
    provider_transaction_id: Optional[str],
    payment_date: date,
    note: str,
    currency: str = "USD",
    actor: Optional[User] = None,
) -> tuple[Payment, bool]:
    """
    Idempotently record a settled payment against an invoice.
    Returns (Payment, created_new) where created_new=False on duplicate transaction replay.
    """
    if provider_transaction_id:
        existing_txn = (
            db.query(Payment)
            .filter(Payment.provider_transaction_id == provider_transaction_id)
            .first()
        )
        if existing_txn:
            return existing_txn, False

    if invoice.status == "PAID":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invoice is already fully paid",
        )

    locked_invoice = _get_invoice_for_update(db, invoice.id) or invoice
    invoice = locked_invoice

    outstanding = (invoice.total_amount - invoice.paid_amount).quantize(Decimal("0.01"))
    settled_amount = min(amount.quantize(Decimal("0.01")), outstanding)
    if settled_amount <= Decimal("0.00"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invoice has no outstanding payable balance.",
        )
    if (invoice.paid_amount + settled_amount).quantize(Decimal("0.01")) > invoice.total_amount:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Invoice settlement would exceed invoice total.",
        )

    payment = Payment(
        payment_number=generate_payment_number(db),
        invoice_id=invoice.id,
        customer_id=invoice.customer_id,
        amount=settled_amount,
        currency=currency,
        payment_method=method,
        payment_date=payment_date,
        status="COMPLETED",
        provider=provider_name,
        provider_order_id=provider_order_id,
        provider_transaction_id=provider_transaction_id,
        note=note,
    )
    db.add(payment)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        if provider_transaction_id:
            existing_txn = (
                db.query(Payment)
                .filter(Payment.provider_transaction_id == provider_transaction_id)
                .first()
            )
            if existing_txn:
                return existing_txn, False
        raise

    invoice.paid_amount = (invoice.paid_amount + payment.amount).quantize(Decimal("0.01"))
    if invoice.paid_amount >= invoice.total_amount:
        invoice.status = "PAID"

    log_audit(
        db,
        action="PAYMENT_RECORD",
        entity_type="payment",
        entity_id=str(payment.id),
        details=(
            f"Recorded {payment.payment_number} (${payment.amount}) via {method} "
            f"[provider={provider_name}] against {invoice.invoice_number}"
        ),
        actor=actor,
    )
    create_notification(
        db,
        title="Payment Settled",
        message=f"Payment {payment.payment_number} (${payment.amount}) reconciled against {invoice.invoice_number}.",
        notif_type="success",
        entity_type="payment",
        entity_id=str(payment.id),
    )

    db.commit()
    db.refresh(payment)
    db.refresh(invoice)

    if invoice.customer and invoice.customer.email:
        send_invoice_notification_email(
            to_email=invoice.customer.email,
            customer_name=invoice.customer.contact_name or invoice.customer.company_name,
            invoice_number=invoice.invoice_number,
            total_amount=f"{payment.amount:.2f}",
            due_date=str(invoice.due_date),
            event=invoice.status,
        )

    return payment, True


def process_payment(
    db: Session,
    data: PaymentCreate,
    actor: Optional[User] = None,
) -> Payment:
    """Explicit simulated development settlement path (blocked in production or non-simulated mode)."""
    if not settings.simulated_payments_allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Direct simulated payments are disabled in production or when an external gateway is active.",
        )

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

    invoice = _validate_payable_invoice(db, data.invoice_id, data.amount)
    payment, _ = reconcile_gateway_payment(
        db,
        invoice=invoice,
        amount=data.amount,
        method=method,
        provider_name=settings.normalized_payment_provider,
        provider_order_id=None,
        provider_transaction_id=None,
        payment_date=data.get_payment_date(),
        note=data.note or "Simulated demo payment settlement",
        currency=settings.RAZORPAY_CURRENCY.strip().upper() or "INR",
        actor=actor,
    )
    return payment


def create_gateway_checkout_session(
    db: Session,
    data: CheckoutSessionCreateRequest,
    actor: Optional[User] = None,
) -> CheckoutSessionResponse:
    invoice = _validate_payable_invoice(db, data.invoice_id)
    outstanding = (invoice.total_amount - invoice.paid_amount).quantize(Decimal("0.01"))
    provider = get_payment_provider()

    base_url = settings.FRONTEND_URL.rstrip("/")
    success_url = data.success_url or f"{base_url}/payments?session_id={{CHECKOUT_SESSION_ID}}&invoice_id={invoice.id}"
    cancel_url = data.cancel_url or f"{base_url}/payments?cancelled=true&invoice_id={invoice.id}"
    customer_email = invoice.customer.email if invoice.customer else (actor.email if actor else "billing@subsense.io")

    session_res = provider.create_checkout_session(
        invoice_id=str(invoice.id),
        invoice_number=invoice.invoice_number,
        amount=outstanding,
        currency=settings.STRIPE_CURRENCY,
        customer_email=customer_email,
        success_url=success_url,
        cancel_url=cancel_url,
    )

    log_audit(
        db,
        action="PAYMENT_SESSION_CREATE",
        entity_type="invoice",
        entity_id=str(invoice.id),
        details=f"Created {session_res.provider} checkout session for {invoice.invoice_number}",
        actor=actor,
    )
    db.commit()

    return CheckoutSessionResponse(
        provider=session_res.provider,
        is_simulated=session_res.is_simulated,
        session_id=session_res.session_id,
        checkout_url=session_res.checkout_url,
        status=session_res.status,
        amount=session_res.amount,
        currency=session_res.currency,
        invoice_id=invoice.id,
    )


def verify_and_settle_checkout(
    db: Session,
    *,
    invoice_id: uuid.UUID,
    session_id: str,
    actor: Optional[User] = None,
) -> Payment:
    provider = get_payment_provider()
    verification = provider.verify_payment(session_id)

    if verification.invoice_id and str(verification.invoice_id) != str(invoice_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Payment session does not belong to the requested invoice.",
        )

    if not verification.paid:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=f"Gateway payment has not completed yet (status: {verification.status}).",
        )

    # Check replay before invoice status check so repeated verify requests stay idempotent
    if verification.provider_transaction_id:
        existing_txn = (
            db.query(Payment)
            .filter(Payment.provider_transaction_id == verification.provider_transaction_id)
            .first()
        )
        if existing_txn:
            return existing_txn

    invoice = _validate_payable_invoice(db, invoice_id)
    outstanding = (invoice.total_amount - invoice.paid_amount).quantize(Decimal("0.01"))
    settled_amount = verification.amount_paid if verification.amount_paid is not None else outstanding
    method = "STRIPE" if verification.provider == "stripe" else "CREDIT_CARD"
    note_prefix = "Verified Stripe checkout" if verification.provider == "stripe" else "Simulated checkout verification"

    payment, _ = reconcile_gateway_payment(
        db,
        invoice=invoice,
        amount=settled_amount,
        method=method,
        provider_name=verification.provider,
        provider_order_id=verification.session_id,
        provider_transaction_id=verification.provider_transaction_id,
        payment_date=date.today(),
        note=f"{note_prefix} ({verification.session_id})",
        actor=actor,
    )
    return payment


def process_gateway_webhook(
    db: Session,
    *,
    provider_name: str,
    raw_body: bytes,
    signature_header: str,
) -> dict:
    if provider_name.strip().lower() == "razorpay":
        from app.services.razorpay_service import handle_razorpay_webhook

        return handle_razorpay_webhook(
            db,
            raw_body=raw_body,
            signature_header=signature_header,
        )
    provider = get_payment_provider(provider_name)
    event = provider.verify_and_parse_webhook(raw_body=raw_body, signature_header=signature_header)

    if not event.event_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Webhook event missing id.")

    existing_event = (
        db.query(PaymentWebhookEvent)
        .filter(PaymentWebhookEvent.event_id == event.event_id)
        .first()
    )
    if existing_event:
        return {
            "received": True,
            "deduplicated": True,
            "event_id": event.event_id,
            "event_type": event.event_type,
        }

    payload_hash = hashlib.sha256(raw_body).hexdigest()
    webhook_record = PaymentWebhookEvent(
        provider=event.provider,
        event_id=event.event_id,
        event_type=event.event_type,
        payload_hash=payload_hash,
        processing_status=event.status,
    )
    db.add(webhook_record)

    settled_payment_number: Optional[str] = None
    if event.status == "COMPLETED" and event.invoice_id:
        try:
            inv_uuid = uuid.UUID(str(event.invoice_id))
        except ValueError:
            inv_uuid = None

        if inv_uuid:
            invoice = _get_invoice_for_update(db, inv_uuid)
            if invoice and invoice.status == "CONFIRMED":
                outstanding = (invoice.total_amount - invoice.paid_amount).quantize(Decimal("0.01"))
                amount_to_apply = event.amount_paid if event.amount_paid is not None else outstanding
                payment, _ = reconcile_gateway_payment(
                    db,
                    invoice=invoice,
                    amount=amount_to_apply,
                    method="STRIPE",
                    provider_name=event.provider,
                    provider_order_id=event.provider_order_id,
                    provider_transaction_id=event.provider_transaction_id,
                    payment_date=date.today(),
                    note=f"Webhook verified settlement ({event.event_type})",
                )
                settled_payment_number = payment.payment_number
                try:
                    db.commit()
                except IntegrityError:
                    db.rollback()
                    if db.query(PaymentWebhookEvent).filter(PaymentWebhookEvent.event_id == event.event_id).first():
                        return {
                            "received": True,
                            "deduplicated": True,
                            "event_id": event.event_id,
                            "event_type": event.event_type,
                        }
                    raise
                return {
                    "received": True,
                    "deduplicated": False,
                    "event_id": event.event_id,
                    "event_type": event.event_type,
                    "payment_number": settled_payment_number,
                }

    elif event.status == "FAILED" and event.invoice_id:
        try:
            inv_uuid = uuid.UUID(str(event.invoice_id))
        except ValueError:
            inv_uuid = None
        if inv_uuid:
            invoice = db.query(Invoice).filter(Invoice.id == inv_uuid).first()
            if invoice:
                failed_payment = Payment(
                    payment_number=generate_payment_number(db),
                    invoice_id=invoice.id,
                    customer_id=invoice.customer_id,
                    amount=Decimal("0.01"),
                    currency="USD",
                    payment_method="STRIPE",
                    payment_date=date.today(),
                    status="FAILED",
                    provider=event.provider,
                    provider_order_id=event.provider_order_id,
                    provider_transaction_id=event.provider_transaction_id,
                    failure_reason=event.failure_reason or "Payment failed at gateway",
                    note=f"Gateway payment failed ({event.event_type})",
                )
                db.add(failed_payment)
                create_notification(
                    db,
                    title="Payment Attempt Failed",
                    message=f"Gateway reported a failed payment attempt on {invoice.invoice_number}.",
                    notif_type="alert",
                    entity_type="invoice",
                    entity_id=str(invoice.id),
                )

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        if db.query(PaymentWebhookEvent).filter(PaymentWebhookEvent.event_id == event.event_id).first():
            return {
                "received": True,
                "deduplicated": True,
                "event_id": event.event_id,
                "event_type": event.event_type,
            }
        raise
    return {
        "received": True,
        "deduplicated": False,
        "event_id": event.event_id,
        "event_type": event.event_type,
        "payment_number": settled_payment_number,
    }
