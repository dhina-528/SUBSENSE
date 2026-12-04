from datetime import date
from decimal import Decimal
import hashlib
import logging
from typing import Optional
import uuid

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.customer import Customer
from app.models.invoice import Invoice
from app.models.payment import Payment, PaymentWebhookEvent
from app.models.user import User
from app.schemas.payment import (
    PaymentResponse,
    RazorpayOrderCreateResponse,
    RazorpayVerifyRequest,
    RazorpayVerifyResponse,
)
from app.services.audit_service import create_notification, log_audit
from app.services.email_service import send_invoice_notification_email
from app.services.payment_gateway.razorpay_provider import (
    RazorpayPaymentProvider,
    inr_to_paise,
    paise_to_inr,
)
from app.services.payment_service import generate_payment_number

logger = logging.getLogger(__name__)


def _ensure_razorpay_active_mode() -> None:
    if settings.normalized_payment_provider != "razorpay":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Razorpay checkout is inactive under PAYMENT_PROVIDER='{settings.PAYMENT_PROVIDER}'. "
                "Switch PAYMENT_PROVIDER=razorpay to initiate live/test Razorpay transactions."
            ),
        )


def _get_razorpay_provider() -> RazorpayPaymentProvider:
    return RazorpayPaymentProvider(
        key_id=settings.RAZORPAY_KEY_ID,
        key_secret=settings.RAZORPAY_KEY_SECRET,
        webhook_secret=settings.RAZORPAY_WEBHOOK_SECRET,
    )


def _assert_invoice_ownership_for_actor(db: Session, invoice: Invoice, actor: Optional[User]) -> None:
    if actor and actor.role.upper() == "CUSTOMER":
        own_customer = db.query(Customer).filter(Customer.user_id == actor.id).first()
        if not own_customer or invoice.customer_id != own_customer.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: customers can only pay their own invoices.",
            )


def _get_invoice_for_update(db: Session, invoice_id: uuid.UUID) -> Optional[Invoice]:
    query = db.query(Invoice).filter(Invoice.id == invoice_id)
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        query = query.with_for_update()
    return query.first()


def _apply_invoice_settlement(
    db: Session,
    *,
    invoice: Invoice,
    payment: Payment,
    amount_inr: Decimal,
    actor: Optional[User],
) -> None:
    if (invoice.paid_amount + amount_inr).quantize(Decimal("0.01")) > invoice.total_amount:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Invoice has already been settled.",
        )
    invoice.paid_amount = (invoice.paid_amount + amount_inr).quantize(Decimal("0.01"))
    if invoice.paid_amount >= invoice.total_amount:
        invoice.status = "PAID"
    db.flush()

    log_audit(
        db,
        action="RAZORPAY_PAYMENT_VERIFIED",
        entity_type="Payment",
        entity_id=str(payment.id),
        details=f"Verified Razorpay payment {payment.payment_number} ({payment.provider_transaction_id}) for invoice {invoice.invoice_number} INR {amount_inr}",
        actor=actor,
    )
    target_user_id = actor.id if actor else (invoice.customer.user_id if invoice.customer else None)
    if target_user_id:
        create_notification(
            db,
            user_id=target_user_id,
            title="Razorpay Payment Confirmed",
            message=f"Payment {payment.payment_number} of INR {amount_inr} settled invoice {invoice.invoice_number}.",
            notif_type="success",
            entity_type="Invoice",
            entity_id=str(invoice.id),
        )


def _notify_razorpay_settlement_email(invoice: Invoice, amount_inr: Decimal) -> None:
    if invoice.customer and invoice.customer.email:
        send_invoice_notification_email(
            to_email=invoice.customer.email,
            customer_name=invoice.customer.contact_name or invoice.customer.company_name,
            invoice_number=invoice.invoice_number,
            total_amount=f"{amount_inr:.2f}",
            due_date=str(invoice.due_date),
            event=invoice.status,
            currency="INR",
        )


def create_razorpay_order_for_invoice(
    db: Session,
    *,
    invoice_id: uuid.UUID,
    actor: User,
) -> RazorpayOrderCreateResponse:
    _ensure_razorpay_active_mode()
    provider = _get_razorpay_provider()
    provider._ensure_api_keys()

    invoice = _get_invoice_for_update(db, invoice_id)
    if not invoice:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invoice not found")

    _assert_invoice_ownership_for_actor(db, invoice, actor)

    if invoice.status == "CANCELLED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot pay a cancelled invoice.",
        )
    if invoice.status == "DRAFT":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invoice must be confirmed before initiating Razorpay checkout.",
        )

    payable_inr = invoice.outstanding_amount.quantize(Decimal("0.01"))
    if invoice.status == "PAID" or payable_inr <= Decimal("0.00"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invoice is already fully paid.",
        )

    currency = (settings.RAZORPAY_CURRENCY or "INR").strip().upper()
    if currency != "INR":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported Razorpay currency '{currency}'. Only INR is supported.",
        )

    customer = invoice.customer or db.query(Customer).filter(Customer.id == invoice.customer_id).first()
    customer_email = customer.email if customer else actor.email
    customer_name = customer.company_name if customer else actor.name

    # Duplicate open order prevention for the same unpaid invoice
    existing_pending = (
        db.query(Payment)
        .filter(
            Payment.invoice_id == invoice.id,
            Payment.provider == "razorpay",
            Payment.status == "PENDING",
            Payment.provider_order_id.isnot(None),
        )
        .order_by(Payment.created_at.desc())
        .first()
    )
    if existing_pending:
        if (
            existing_pending.amount.quantize(Decimal("0.01")) == payable_inr
            and (existing_pending.currency or "INR").upper() == currency
        ):
            return RazorpayOrderCreateResponse(
                payment_id=existing_pending.id,
                payment_number=existing_pending.payment_number,
                invoice_id=invoice.id,
                invoice_number=invoice.invoice_number,
                order_id=str(existing_pending.provider_order_id),
                amount=payable_inr,
                amount_paise=inr_to_paise(payable_inr),
                currency=currency,
                key_id=provider.key_id,
                status=existing_pending.status,
                customer_name=customer_name,
                customer_email=customer_email,
                reused_existing_order=True,
            )
        existing_pending.status = "FAILED"
        existing_pending.failure_reason = "Superseded due to updated invoice outstanding balance"

    order = provider.create_order(
        invoice_id=str(invoice.id),
        invoice_number=invoice.invoice_number,
        amount=payable_inr,
        currency=currency,
        customer_email=customer_email,
        customer_id=str(invoice.customer_id),
    )

    payment = Payment(
        payment_number=generate_payment_number(db),
        invoice_id=invoice.id,
        customer_id=invoice.customer_id,
        amount=payable_inr,
        currency=currency,
        payment_method="RAZORPAY",
        payment_date=date.today(),
        status="PENDING",
        provider="razorpay",
        provider_order_id=order["id"],
        note=f"Razorpay order {order['id']} initiated for {invoice.invoice_number}",
    )
    db.add(payment)
    db.flush()

    log_audit(
        db,
        action="RAZORPAY_ORDER_CREATED",
        entity_type="Payment",
        entity_id=str(payment.id),
        details=f"Created Razorpay order {order['id']} for invoice {invoice.invoice_number} (INR {payable_inr})",
        actor=actor,
    )
    db.commit()
    db.refresh(payment)

    return RazorpayOrderCreateResponse(
        payment_id=payment.id,
        payment_number=payment.payment_number,
        invoice_id=invoice.id,
        invoice_number=invoice.invoice_number,
        order_id=str(order["id"]),
        amount=payable_inr,
        amount_paise=inr_to_paise(payable_inr),
        currency=currency,
        key_id=provider.key_id,
        status=payment.status,
        customer_name=customer_name,
        customer_email=customer_email,
        reused_existing_order=False,
    )


def verify_and_settle_razorpay_payment(
    db: Session,
    *,
    data: RazorpayVerifyRequest,
    actor: User,
) -> RazorpayVerifyResponse:
    _ensure_razorpay_active_mode()
    provider = _get_razorpay_provider()
    provider._ensure_api_keys()

    order_id = data.razorpay_order_id.strip()
    payment_id = data.razorpay_payment_id.strip()
    signature = data.razorpay_signature.strip()

    invoice = _get_invoice_for_update(db, data.invoice_id)
    if not invoice:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invoice not found")

    _assert_invoice_ownership_for_actor(db, invoice, actor)

    if invoice.status in {"CANCELLED", "DRAFT"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot verify payment for invoice in status {invoice.status}.",
        )

    # 1. Verify Razorpay Checkout HMAC signature strictly BEFORE any DB replay or API calls
    if not provider.verify_checkout_signature(
        razorpay_order_id=order_id,
        razorpay_payment_id=payment_id,
        razorpay_signature=signature,
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid Razorpay payment signature.",
        )

    # 2. Validate matching internal Razorpay order belongs to this invoice
    payment_row = (
        db.query(Payment)
        .filter(
            Payment.provider == "razorpay",
            Payment.provider_order_id == order_id,
        )
        .first()
    )
    if not payment_row or payment_row.invoice_id != invoice.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Razorpay order ID does not match the specified invoice.",
        )

    # 3. Duplicate payment / out-of-order webhook idempotency
    existing_by_txn = db.query(Payment).filter(Payment.provider_transaction_id == payment_id).first()
    if existing_by_txn:
        if existing_by_txn.id == payment_row.id and existing_by_txn.status == "COMPLETED":
            return RazorpayVerifyResponse(
                verified=True,
                idempotent_replay=True,
                invoice_id=invoice.id,
                invoice_status=invoice.status,
                payment=PaymentResponse.model_validate(existing_by_txn),
            )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This Razorpay payment transaction has already been applied.",
        )

    if payment_row.status == "COMPLETED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This Razorpay order has already been settled.",
        )

    if invoice.status == "PAID" or invoice.outstanding_amount <= Decimal("0.00"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invoice is already fully paid.",
        )

    # 4. Verify authoritative payment status, order link, currency, and amount directly with Razorpay API
    rzp_payment = provider.fetch_payment(payment_id)
    if str(rzp_payment.get("order_id") or "").strip() != order_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Razorpay payment record does not match order_id.",
        )

    rzp_status = str(rzp_payment.get("status") or "").strip().lower()
    if rzp_status == "failed":
        reason = str(
            rzp_payment.get("error_description")
            or rzp_payment.get("error_reason")
            or "Payment failed at Razorpay gateway"
        )
        payment_row.status = "FAILED"
        payment_row.failure_reason = reason
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Razorpay payment failed: {reason}",
        )
    if rzp_status != "captured":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Razorpay payment has not been captured yet (status: {rzp_status or 'unknown'}).",
        )

    rzp_currency = str(rzp_payment.get("currency") or "").strip().upper()
    if rzp_currency != "INR":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Currency mismatch: expected INR, received {rzp_currency or 'UNKNOWN'}.",
        )

    raw_amount = rzp_payment.get("amount")
    if raw_amount is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Razorpay payment response did not include a verifiable amount.",
        )

    expected_inr = payment_row.amount.quantize(Decimal("0.01"))
    expected_paise = inr_to_paise(expected_inr)
    paid_paise = int(raw_amount)
    paid_inr = paise_to_inr(paid_paise)
    if paid_paise != expected_paise or paid_inr > invoice.outstanding_amount.quantize(Decimal("0.01")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Razorpay captured amount does not match invoice outstanding balance.",
        )

    # 5. Atomic database settlement (rollback cleanly if any step fails)
    try:
        payment_row.status = "COMPLETED"
        payment_row.provider_transaction_id = payment_id
        payment_row.payment_date = date.today()
        payment_row.customer_id = invoice.customer_id
        payment_row.currency = "INR"
        payment_row.failure_reason = None
        payment_row.note = f"Verified Razorpay payment {payment_id} for order {order_id}"

        _apply_invoice_settlement(
            db,
            invoice=invoice,
            payment=payment_row,
            amount_inr=expected_inr,
            actor=actor,
        )
        db.commit()
        db.refresh(payment_row)
    except Exception:
        db.rollback()
        raise

    _notify_razorpay_settlement_email(invoice, expected_inr)

    return RazorpayVerifyResponse(
        verified=True,
        idempotent_replay=False,
        invoice_id=invoice.id,
        invoice_status=invoice.status,
        payment=PaymentResponse.model_validate(payment_row),
    )


def handle_razorpay_webhook(
    db: Session,
    *,
    raw_body: bytes,
    signature_header: str,
    event_id_header: Optional[str] = None,
) -> dict:
    provider = _get_razorpay_provider()
    event = provider.verify_and_parse_webhook(
        raw_body=raw_body,
        signature_header=signature_header,
        event_id_header=event_id_header,
    )

    existing_event = db.query(PaymentWebhookEvent).filter(PaymentWebhookEvent.event_id == event.event_id).first()
    if existing_event:
        return {
            "status": "ok",
            "deduplicated": True,
            "event_id": event.event_id,
            "event_type": event.event_type,
        }

    payload_hash = hashlib.sha256(raw_body).hexdigest()

    if event.status == "IGNORED":
        db.add(
            PaymentWebhookEvent(
                provider="razorpay",
                event_id=event.event_id,
                event_type=event.event_type,
                payload_hash=payload_hash,
                processing_status="IGNORED",
            )
        )
        db.commit()
        return {
            "status": "ignored",
            "deduplicated": False,
            "event_id": event.event_id,
            "event_type": event.event_type,
        }

    # Resolve internal order payment row and/or invoice
    payment_row: Optional[Payment] = None
    if event.provider_order_id:
        payment_row = (
            db.query(Payment)
            .filter(
                Payment.provider == "razorpay",
                Payment.provider_order_id == event.provider_order_id,
            )
            .first()
        )

    invoice: Optional[Invoice] = payment_row.invoice if payment_row else None
    if not invoice and event.invoice_id:
        try:
            inv_uuid = uuid.UUID(str(event.invoice_id))
        except ValueError:
            inv_uuid = None
        if inv_uuid:
            invoice = _get_invoice_for_update(db, inv_uuid)

    if event.status == "FAILED":
        try:
            if payment_row and payment_row.status != "COMPLETED":
                payment_row.status = "FAILED"
                payment_row.failure_reason = event.failure_reason or "Payment failed via Razorpay webhook"
                payment_row.webhook_event_id = event.event_id
                if event.provider_transaction_id and not payment_row.provider_transaction_id:
                    txn_taken = (
                        db.query(Payment)
                        .filter(Payment.provider_transaction_id == event.provider_transaction_id)
                        .first()
                    )
                    if not txn_taken:
                        payment_row.provider_transaction_id = event.provider_transaction_id
                log_audit(
                    db,
                    action="RAZORPAY_PAYMENT_FAILED",
                    entity_type="Payment",
                    entity_id=str(payment_row.id),
                    details=f"Razorpay payment failed for order {event.provider_order_id}: {payment_row.failure_reason}",
                    actor=None,
                )
            elif invoice:
                fail_amount = event.amount_paid or invoice.outstanding_amount.quantize(Decimal("0.01"))
                if fail_amount <= Decimal("0.00"):
                    fail_amount = invoice.total_amount
                failed_row = Payment(
                    payment_number=generate_payment_number(db),
                    invoice_id=invoice.id,
                    customer_id=invoice.customer_id,
                    amount=fail_amount,
                    currency=(event.currency or "INR").upper(),
                    payment_method="RAZORPAY",
                    payment_date=date.today(),
                    status="FAILED",
                    provider="razorpay",
                    provider_order_id=event.provider_order_id if not payment_row else None,
                    provider_transaction_id=event.provider_transaction_id,
                    webhook_event_id=event.event_id,
                    failure_reason=event.failure_reason or "Payment failed via Razorpay webhook",
                    note=f"Razorpay webhook failure event {event.event_type}",
                )
                db.add(failed_row)

            db.add(
                PaymentWebhookEvent(
                    provider="razorpay",
                    event_id=event.event_id,
                    event_type=event.event_type,
                    payload_hash=payload_hash,
                    processing_status="RECORDED_FAILURE",
                )
            )
            db.commit()
        except Exception:
            db.rollback()
            raise

        return {
            "status": "recorded_failure",
            "deduplicated": False,
            "event_id": event.event_id,
            "event_type": event.event_type,
        }

    # COMPLETED (payment.captured / order.paid)
    if not event.provider_transaction_id and not event.provider_order_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Webhook payload missing Razorpay payment or order identifier.",
        )

    # Check if checkout /verify already settled this payment (out-of-order handling)
    if event.provider_transaction_id:
        already_paid = (
            db.query(Payment)
            .filter(Payment.provider_transaction_id == event.provider_transaction_id)
            .first()
        )
        if already_paid and already_paid.status == "COMPLETED":
            if not already_paid.webhook_event_id:
                already_paid.webhook_event_id = event.event_id
            db.add(
                PaymentWebhookEvent(
                    provider="razorpay",
                    event_id=event.event_id,
                    event_type=event.event_type,
                    payload_hash=payload_hash,
                    processing_status="ALREADY_SETTLED",
                )
            )
            db.commit()
            return {
                "status": "ok",
                "deduplicated": False,
                "already_settled": True,
                "event_id": event.event_id,
                "payment_number": already_paid.payment_number,
            }

    if not invoice:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unable to resolve invoice for Razorpay webhook payload.",
        )

    if invoice.status in {"CANCELLED", "DRAFT"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot settle webhook for invoice in status {invoice.status}.",
        )

    if (event.currency or "").upper() != "INR":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Currency mismatch in Razorpay webhook: expected INR, got {event.currency or 'UNKNOWN'}.",
        )

    expected_inr = (
        payment_row.amount.quantize(Decimal("0.01"))
        if payment_row
        else invoice.outstanding_amount.quantize(Decimal("0.01"))
    )
    if event.amount_paid is None or event.amount_paid.quantize(Decimal("0.01")) != expected_inr:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Amount mismatch in Razorpay webhook payload.",
        )

    if payment_row and payment_row.status == "COMPLETED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Razorpay order has already been settled.",
        )

    if invoice.status == "PAID" or invoice.outstanding_amount < expected_inr:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Invoice has already been settled.",
        )

    try:
        if payment_row:
            payment_row.status = "COMPLETED"
            payment_row.provider_transaction_id = event.provider_transaction_id
            payment_row.webhook_event_id = event.event_id
            payment_row.payment_date = date.today()
            payment_row.customer_id = invoice.customer_id
            payment_row.currency = "INR"
            payment_row.failure_reason = None
            payment_row.note = f"Settled via Razorpay webhook ({event.event_type})"
            settled_payment = payment_row
        else:
            settled_payment = Payment(
                payment_number=generate_payment_number(db),
                invoice_id=invoice.id,
                customer_id=invoice.customer_id,
                amount=expected_inr,
                currency="INR",
                payment_method="RAZORPAY",
                payment_date=date.today(),
                status="COMPLETED",
                provider="razorpay",
                provider_order_id=event.provider_order_id,
                provider_transaction_id=event.provider_transaction_id,
                webhook_event_id=event.event_id,
                note=f"Settled via Razorpay webhook ({event.event_type})",
            )
            db.add(settled_payment)
            db.flush()

        _apply_invoice_settlement(
            db,
            invoice=invoice,
            payment=settled_payment,
            amount_inr=expected_inr,
            actor=None,
        )
        db.add(
            PaymentWebhookEvent(
                provider="razorpay",
                event_id=event.event_id,
                event_type=event.event_type,
                payload_hash=payload_hash,
                processing_status="PROCESSED",
            )
        )
        db.commit()
        db.refresh(settled_payment)
    except IntegrityError:
        db.rollback()
        if db.query(PaymentWebhookEvent).filter(PaymentWebhookEvent.event_id == event.event_id).first():
            return {
                "status": "ok",
                "deduplicated": True,
                "event_id": event.event_id,
                "event_type": event.event_type,
            }
        raise
    except Exception:
        db.rollback()
        raise

    _notify_razorpay_settlement_email(invoice, expected_inr)

    return {
        "status": "ok",
        "deduplicated": False,
        "event_id": event.event_id,
        "event_type": event.event_type,
        "payment_number": settled_payment.payment_number,
    }
