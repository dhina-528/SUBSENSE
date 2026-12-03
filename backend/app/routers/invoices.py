import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.core.dependencies import get_current_user, get_customer_for_user, require_roles
from app.db.database import get_db
from app.models.customer import Customer
from app.models.invoice import Invoice
from app.models.user import User
from app.schemas.invoice import (
    BillingRunRequest,
    BillingRunResponse,
    InvoiceCreate,
    InvoiceResponse,
)
from app.schemas.payment import PaymentCreate, PaymentResponse
from app.services.billing_service import (
    cancel_invoice,
    confirm_invoice,
    create_manual_invoice,
    execute_billing_run,
)
from app.services.payment_service import process_payment

router = APIRouter(prefix="/invoices", tags=["Invoices & Billing"])


@router.get("", response_model=List[InvoiceResponse])
def list_invoices(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    search: Optional[str] = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=500),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Invoice)
    if current_user.role.upper() == "CUSTOMER":
        own_customer = get_customer_for_user(current_user, db)
        if not own_customer:
            return []
        query = query.filter(Invoice.customer_id == own_customer.id)

    if status_filter and status_filter.upper() != "ALL":
        query = query.filter(Invoice.status == status_filter.upper())

    if search:
        pattern = f"%{search.strip()}%"
        query = query.join(Customer, Invoice.customer_id == Customer.id).filter(
            (Invoice.invoice_number.ilike(pattern))
            | (Customer.company_name.ilike(pattern))
        )

    return query.order_by(Invoice.created_at.desc()).offset(skip).limit(limit).all()


@router.post("", response_model=InvoiceResponse, status_code=status.HTTP_201_CREATED)
def create_invoice_endpoint(
    data: InvoiceCreate,
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    return create_manual_invoice(db, data, actor=current_user)


@router.post("/generate-billing-run", response_model=BillingRunResponse)
def generate_billing_run(
    data: Optional[BillingRunRequest] = None,
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    as_of = data.as_of_date if data else None
    return execute_billing_run(db, as_of_date=as_of, actor=current_user)


@router.get("/{invoice_id}", response_model=InvoiceResponse)
def get_invoice(
    invoice_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    invoice = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not invoice:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invoice not found")

    if current_user.role.upper() == "CUSTOMER":
        own_customer = get_customer_for_user(current_user, db)
        if not own_customer or invoice.customer_id != own_customer.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied to other customer invoices")

    return invoice


@router.patch("/{invoice_id}/confirm", response_model=InvoiceResponse)
def confirm_invoice_endpoint(
    invoice_id: uuid.UUID,
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    invoice = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not invoice:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invoice not found")
    return confirm_invoice(db, invoice, actor=current_user)


@router.patch("/{invoice_id}/cancel", response_model=InvoiceResponse)
def cancel_invoice_endpoint(
    invoice_id: uuid.UUID,
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    invoice = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not invoice:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invoice not found")
    return cancel_invoice(db, invoice, actor=current_user)


@router.post("/{invoice_id}/payments", response_model=PaymentResponse, status_code=status.HTTP_201_CREATED)
def record_invoice_payment(
    invoice_id: uuid.UUID,
    data: PaymentCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    invoice = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not invoice:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invoice not found")

    if current_user.role.upper() == "CUSTOMER":
        own_customer = get_customer_for_user(current_user, db)
        if not own_customer or invoice.customer_id != own_customer.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Customers can only pay their own invoices")

    payload = data.model_copy(update={"invoice_id": invoice_id})
    return process_payment(db, payload, actor=current_user)
