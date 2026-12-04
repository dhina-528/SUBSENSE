import uuid
from datetime import date
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.core.dependencies import get_current_user, require_roles
from app.db.database import get_db
from app.models.tax_discount import Discount, Tax
from app.models.user import User
from app.schemas.tax_discount import (
    DiscountCreate,
    DiscountResponse,
    DiscountUpdate,
    TaxCreate,
    TaxResponse,
    TaxUpdate,
)
from app.services.audit_service import log_audit

taxes_router = APIRouter(prefix="/taxes", tags=["Taxes"])
discounts_router = APIRouter(prefix="/discounts", tags=["Discounts"])


# ─── Taxes ───────────────────────────────────────────────────────────────────
@taxes_router.get("", response_model=List[TaxResponse])
def list_taxes(
    region_code: Optional[str] = Query(default=None),
    include_inactive: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Tax)
    if not include_inactive:
        query = query.filter(Tax.is_active.is_(True))
    if region_code:
        query = query.filter(Tax.region_code.ilike(f"%{region_code.strip()}%"))
    return query.order_by(Tax.created_at.desc()).all()


@taxes_router.post("", response_model=TaxResponse, status_code=status.HTTP_201_CREATED)
def create_tax(
    data: TaxCreate,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    tax = Tax(
        name=data.name.strip(),
        rate_percent=data.rate_percent,
        is_compound=data.is_compound,
        region_code=data.region_code,
        is_active=True,
    )
    db.add(tax)
    db.flush()

    log_audit(
        db,
        action="TAX_CREATE",
        entity_type="tax",
        entity_id=str(tax.id),
        details=f"Created tax {tax.name} ({tax.rate_percent}%)",
        actor=current_user,
    )
    db.commit()
    db.refresh(tax)
    return tax


@taxes_router.put("/{tax_id}", response_model=TaxResponse)
def update_tax(
    tax_id: uuid.UUID,
    data: TaxUpdate,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    tax = db.query(Tax).filter(Tax.id == tax_id).first()
    if not tax:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tax rule not found")

    if data.name is not None:
        tax.name = data.name.strip()
    if data.rate_percent is not None:
        tax.rate_percent = data.rate_percent
    if data.is_compound is not None:
        tax.is_compound = data.is_compound
    if data.region_code is not None:
        tax.region_code = data.region_code
    if data.is_active is not None:
        tax.is_active = data.is_active

    log_audit(
        db,
        action="TAX_UPDATE",
        entity_type="tax",
        entity_id=str(tax.id),
        details=f"Updated tax {tax.name} ({tax.rate_percent}%)",
        actor=current_user,
    )
    db.commit()
    db.refresh(tax)
    return tax


@taxes_router.delete("/{tax_id}", status_code=status.HTTP_200_OK)
def deactivate_tax(
    tax_id: uuid.UUID,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    tax = db.query(Tax).filter(Tax.id == tax_id).first()
    if not tax:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tax rule not found")
    tax.is_active = False
    db.commit()
    return {"success": True, "message": "Tax rule deactivated"}


# ─── Discounts ───────────────────────────────────────────────────────────────
@discounts_router.get("", response_model=List[DiscountResponse])
def list_discounts(
    applies_to: Optional[str] = Query(default=None),
    include_inactive: bool = Query(default=False),
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    query = db.query(Discount)
    if not include_inactive:
        query = query.filter(Discount.is_active.is_(True))
    if applies_to and applies_to.upper() != "ALL":
        query = query.filter(Discount.applies_to == applies_to.upper())
    return query.order_by(Discount.created_at.desc()).all()


@discounts_router.post("", response_model=DiscountResponse, status_code=status.HTTP_201_CREATED)
def create_discount(
    data: DiscountCreate,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    code = data.code.strip().upper()
    if db.query(Discount).filter(Discount.code == code).first():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Discount code '{code}' already exists.")

    disc_type = data.type.upper()
    if disc_type not in {"FIXED", "PERCENTAGE"}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="type must be FIXED or PERCENTAGE")
    if disc_type == "PERCENTAGE" and data.value > 100:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Percentage discount cannot exceed 100%")
    if data.valid_to and data.valid_to < data.valid_from:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="valid_to must be on or after valid_from")

    applies = data.applies_to.upper()
    if applies not in {"SUBSCRIPTION", "PRODUCT"}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="applies_to must be SUBSCRIPTION or PRODUCT")

    discount = Discount(
        code=code,
        description=data.description,
        type=disc_type,
        value=data.value,
        min_amount=data.min_amount,
        min_quantity=data.min_quantity,
        valid_from=data.valid_from,
        valid_to=data.valid_to,
        max_uses=data.max_uses,
        current_uses=0,
        applies_to=applies,
        product_id=data.product_id,
        is_active=True,
    )
    db.add(discount)
    db.flush()

    log_audit(
        db,
        action="DISCOUNT_CREATE",
        entity_type="discount",
        entity_id=str(discount.id),
        details=f"Created discount {discount.code} ({disc_type} {discount.value})",
        actor=current_user,
    )
    db.commit()
    db.refresh(discount)
    return discount


@discounts_router.put("/{discount_id}", response_model=DiscountResponse)
def update_discount(
    discount_id: uuid.UUID,
    data: DiscountUpdate,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    discount = db.query(Discount).filter(Discount.id == discount_id).first()
    if not discount:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Discount rule not found")

    if data.description is not None:
        discount.description = data.description
    if data.type is not None:
        t = data.type.upper()
        if t not in {"FIXED", "PERCENTAGE"}:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid discount type")
        discount.type = t
    if data.value is not None:
        if discount.type == "PERCENTAGE" and data.value > 100:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Percentage discount cannot exceed 100%")
        discount.value = data.value
    if data.min_amount is not None:
        discount.min_amount = data.min_amount
    if data.min_quantity is not None:
        discount.min_quantity = data.min_quantity
    if data.valid_from is not None:
        discount.valid_from = data.valid_from
    if data.valid_to is not None:
        discount.valid_to = data.valid_to
    if data.max_uses is not None:
        discount.max_uses = data.max_uses
    if data.is_active is not None:
        discount.is_active = data.is_active

    log_audit(
        db,
        action="DISCOUNT_UPDATE",
        entity_type="discount",
        entity_id=str(discount.id),
        details=f"Updated discount {discount.code}",
        actor=current_user,
    )
    db.commit()
    db.refresh(discount)
    return discount


@discounts_router.delete("/{discount_id}", status_code=status.HTTP_200_OK)
def deactivate_discount(
    discount_id: uuid.UUID,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    discount = db.query(Discount).filter(Discount.id == discount_id).first()
    if not discount:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Discount rule not found")
    discount.is_active = False
    db.commit()
    return {"success": True, "message": "Discount deactivated"}


@discounts_router.get("/validate/{code}", response_model=DiscountResponse)
def validate_discount_code(
    code: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    today = date.today()
    disc = db.query(Discount).filter(Discount.code == code.strip().upper(), Discount.is_active.is_(True)).first()
    if not disc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Discount code not found or inactive")
    if disc.valid_from > today or (disc.valid_to and disc.valid_to < today):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Discount code is outside its validity window")
    if disc.max_uses is not None and disc.current_uses >= disc.max_uses:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Discount code usage limit reached")
    return disc
