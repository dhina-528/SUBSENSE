import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.core.dependencies import require_roles
from app.db.database import get_db
from app.models.quotation import Quotation
from app.models.user import User
from app.schemas.quotation import (
    QuotationConvertRequest,
    QuotationCreate,
    QuotationResponse,
    QuotationUpdate,
)
from app.schemas.subscription import SubscriptionResponse
from app.services.quotation_service import (
    convert_quotation_to_subscription,
    create_quotation,
    update_quotation,
)

router = APIRouter(prefix="/quotations", tags=["Quotations"])


@router.get("", response_model=List[QuotationResponse])
def list_quotations(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    search: Optional[str] = Query(default=None),
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    query = db.query(Quotation)
    if status_filter and status_filter.upper() != "ALL":
        query = query.filter(Quotation.status == status_filter.upper())
    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter(Quotation.quotation_number.ilike(pattern))
    return query.order_by(Quotation.created_at.desc()).all()


@router.post("", response_model=QuotationResponse, status_code=status.HTTP_201_CREATED)
def create_quotation_endpoint(
    data: QuotationCreate,
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    return create_quotation(db, data, actor=current_user)


@router.get("/{quotation_id}", response_model=QuotationResponse)
def get_quotation(
    quotation_id: uuid.UUID,
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    quote = db.query(Quotation).filter(Quotation.id == quotation_id).first()
    if not quote:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quotation not found")
    return quote


@router.put("/{quotation_id}", response_model=QuotationResponse)
def update_quotation_endpoint(
    quotation_id: uuid.UUID,
    data: QuotationUpdate,
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    quote = db.query(Quotation).filter(Quotation.id == quotation_id).first()
    if not quote:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quotation not found")
    return update_quotation(db, quote, data, actor=current_user)


@router.post("/{quotation_id}/send", response_model=QuotationResponse)
def send_quotation(
    quotation_id: uuid.UUID,
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    quote = db.query(Quotation).filter(Quotation.id == quotation_id).first()
    if not quote:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quotation not found")
    return update_quotation(db, quote, QuotationUpdate(status="SENT"), actor=current_user)


@router.post("/{quotation_id}/convert", response_model=SubscriptionResponse, status_code=status.HTTP_201_CREATED)
def convert_quotation(
    quotation_id: uuid.UUID,
    data: Optional[QuotationConvertRequest] = None,
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    quote = db.query(Quotation).filter(Quotation.id == quotation_id).first()
    if not quote:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quotation not found")
    payload = data or QuotationConvertRequest()
    return convert_quotation_to_subscription(db, quote, payload, actor=current_user)
