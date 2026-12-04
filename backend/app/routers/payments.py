import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import get_current_user, get_customer_for_user, require_roles
from app.core.rate_limit import enforce_webhook_rate_limit
from app.db.database import get_db
from app.models.invoice import Invoice
from app.models.payment import Payment
from app.models.user import User
from app.schemas.payment import (
    CheckoutSessionCreateRequest,
    CheckoutSessionResponse,
    PaymentCreate,
    PaymentResponse,
    ProviderStatusResponse,
    RazorpayOrderCreateRequest,
    RazorpayOrderCreateResponse,
    RazorpayVerifyRequest,
    RazorpayVerifyResponse,
    VerifyPaymentRequest,
)
from app.services.payment_service import (
    create_gateway_checkout_session,
    process_gateway_webhook,
    process_payment,
    verify_and_settle_checkout,
)
from app.services.razorpay_service import (
    create_razorpay_order_for_invoice,
    handle_razorpay_webhook,
    verify_and_settle_razorpay_payment,
)

router = APIRouter(prefix="/payments", tags=["Payments & Gateway"])


@router.get("/provider-status", response_model=ProviderStatusResponse)
def get_payment_provider_status(
    current_user: User = Depends(get_current_user),
):
    provider_name = settings.normalized_payment_provider
    razorpay_ready = bool(settings.RAZORPAY_KEY_ID.strip() and settings.RAZORPAY_KEY_SECRET.strip())
    stripe_ready = bool(settings.STRIPE_SECRET_KEY.strip() and settings.STRIPE_WEBHOOK_SECRET.strip())
    public_key = settings.RAZORPAY_KEY_ID.strip() if provider_name == "razorpay" and razorpay_ready else None
    return ProviderStatusResponse(
        active_provider=provider_name,
        is_demo_mode=settings.is_demo_mode,
        is_simulated_mode=settings.is_demo_mode,
        razorpay_configured=razorpay_ready,
        razorpay_key_id=public_key,
        razorpay_currency=(settings.RAZORPAY_CURRENCY.strip().upper() or "INR"),
        stripe_configured=stripe_ready,
        simulated_allowed=settings.simulated_payments_allowed,
    )


@router.get("", response_model=List[PaymentResponse])
def list_payments(
    payment_method: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=500),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Payment).join(Invoice, Payment.invoice_id == Invoice.id)

    if current_user.role.upper() == "CUSTOMER":
        own_customer = get_customer_for_user(current_user, db)
        if not own_customer:
            return []
        query = query.filter(Invoice.customer_id == own_customer.id)

    if payment_method and payment_method.upper() != "ALL":
        query = query.filter(Payment.payment_method == payment_method.upper())

    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter(
            (Payment.payment_number.ilike(pattern))
            | (Invoice.invoice_number.ilike(pattern))
            | (Payment.note.ilike(pattern))
        )

    return query.order_by(Payment.created_at.desc()).offset(skip).limit(limit).all()


@router.post("", response_model=PaymentResponse, status_code=status.HTTP_201_CREATED)
def record_payment_endpoint(
    data: PaymentCreate,
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    return process_payment(db, data, actor=current_user)


@router.post("/checkout-session", response_model=CheckoutSessionResponse)
def create_checkout_session_endpoint(
    data: CheckoutSessionCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    invoice = db.query(Invoice).filter(Invoice.id == data.invoice_id).first()
    if not invoice:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invoice not found")
    if current_user.role.upper() == "CUSTOMER":
        own_customer = get_customer_for_user(current_user, db)
        if not own_customer or invoice.customer_id != own_customer.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Customers can only initiate checkout for their own invoices",
            )
    return create_gateway_checkout_session(db, data, actor=current_user)


@router.post("/verify", response_model=PaymentResponse)
def verify_checkout_payment_endpoint(
    data: VerifyPaymentRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    invoice = db.query(Invoice).filter(Invoice.id == data.invoice_id).first()
    if not invoice:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invoice not found")
    if current_user.role.upper() == "CUSTOMER":
        own_customer = get_customer_for_user(current_user, db)
        if not own_customer or invoice.customer_id != own_customer.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Customers can only verify payments for their own invoices",
            )
    return verify_and_settle_checkout(
        db,
        invoice_id=data.invoice_id,
        session_id=data.session_id,
        actor=current_user,
    )


@router.post("/razorpay/order", response_model=RazorpayOrderCreateResponse)
def create_razorpay_order_endpoint(
    data: RazorpayOrderCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return create_razorpay_order_for_invoice(
        db,
        invoice_id=data.invoice_id,
        actor=current_user,
    )


@router.post("/razorpay/verify", response_model=RazorpayVerifyResponse)
def verify_razorpay_payment_endpoint(
    data: RazorpayVerifyRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return verify_and_settle_razorpay_payment(
        db,
        data=data,
        actor=current_user,
    )


@router.post("/webhooks/razorpay")
async def razorpay_webhook_endpoint(
    request: Request,
    x_razorpay_signature: Optional[str] = Header(default=None, alias="X-Razorpay-Signature"),
    x_razorpay_event_id: Optional[str] = Header(default=None, alias="X-Razorpay-Event-Id"),
    db: Session = Depends(get_db),
):
    enforce_webhook_rate_limit(db, request=request, provider="razorpay")
    raw_body = await request.body()
    return handle_razorpay_webhook(
        db,
        raw_body=raw_body,
        signature_header=x_razorpay_signature or "",
        event_id_header=x_razorpay_event_id,
    )


@router.post("/webhooks/{provider_name}")
async def payment_webhook_endpoint(
    provider_name: str,
    request: Request,
    stripe_signature: str = Header(default="", alias="Stripe-Signature"),
    x_razorpay_signature: str = Header(default="", alias="X-Razorpay-Signature"),
    x_razorpay_event_id: Optional[str] = Header(default=None, alias="X-Razorpay-Event-Id"),
    db: Session = Depends(get_db),
):
    normalized = provider_name.strip().lower()
    enforce_webhook_rate_limit(db, request=request, provider=normalized or "unknown")
    raw_body = await request.body()
    if normalized == "razorpay":
        return handle_razorpay_webhook(
            db,
            raw_body=raw_body,
            signature_header=x_razorpay_signature,
            event_id_header=x_razorpay_event_id,
        )
    return process_gateway_webhook(
        db,
        provider_name=provider_name,
        raw_body=raw_body,
        signature_header=stripe_signature,
    )


@router.get("/{payment_id}", response_model=PaymentResponse)
def get_payment(
    payment_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    payment = db.query(Payment).filter(Payment.id == payment_id).first()
    if not payment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Payment not found")

    if current_user.role.upper() == "CUSTOMER":
        own_customer = get_customer_for_user(current_user, db)
        if not own_customer or not payment.invoice or payment.invoice.customer_id != own_customer.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")

    return payment
