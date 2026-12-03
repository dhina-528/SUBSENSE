import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.core.dependencies import get_current_user, get_customer_for_user, require_roles
from app.db.database import get_db
from app.models.invoice import Invoice
from app.models.payment import Payment
from app.models.user import User
from app.schemas.payment import PaymentCreate, PaymentResponse
from app.services.payment_service import process_payment

router = APIRouter(prefix="/payments", tags=["Payments"])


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
