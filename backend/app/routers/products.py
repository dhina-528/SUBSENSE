import uuid
from typing import List, Optional, Union
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.core.dependencies import get_current_user, require_roles
from app.db.database import get_db
from app.models.product import Product, ProductVariant
from app.models.user import User
from app.schemas.product import (
    ProductCreate,
    ProductResponse,
    ProductUpdate,
    ProductVariantCreate,
    ProductVariantResponse,
    ProductVariantUpdate,
    PublicProductResponse,
)
from app.services.audit_service import log_audit

router = APIRouter(prefix="/products", tags=["Products & Variants"])

ALLOWED_PRODUCT_TYPES = {"SERVICE", "SOFTWARE", "CONSUMABLE"}


@router.get("", response_model=Union[List[ProductResponse], List[PublicProductResponse]])
def list_products(
    search: Optional[str] = Query(default=None),
    product_type: Optional[str] = Query(default=None),
    include_inactive: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    is_customer = current_user.role.upper() == "CUSTOMER"
    query = db.query(Product)
    if is_customer or not include_inactive:
        query = query.filter(Product.is_active.is_(True))
    if product_type and product_type.upper() != "ALL":
        query = query.filter(Product.type == product_type.upper())
    if search:
        pattern = f"%{search.strip()}%"
        if is_customer:
            query = query.filter(Product.name.ilike(pattern))
        else:
            query = query.filter((Product.name.ilike(pattern)) | (Product.notes.ilike(pattern)))
    products = query.order_by(Product.created_at.desc()).all()
    if is_customer:
        return [PublicProductResponse.model_validate(p) for p in products]
    return products


@router.post("", response_model=ProductResponse, status_code=status.HTTP_201_CREATED)
def create_product(
    data: ProductCreate,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    ptype = (data.type or "SOFTWARE").upper()
    if ptype not in ALLOWED_PRODUCT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid product type '{data.type}'. Allowed: {sorted(ALLOWED_PRODUCT_TYPES)}",
        )

    product = Product(
        name=data.name.strip(),
        type=ptype,
        sales_price=data.sales_price,
        cost_price=data.cost_price,
        notes=data.notes,
        is_active=True,
    )
    db.add(product)
    db.flush()

    if data.variants:
        for v in data.variants:
            sku = v.sku.strip().upper()
            if db.query(ProductVariant).filter(ProductVariant.sku == sku).first():
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Variant SKU '{sku}' already exists.",
                )
            db.add(
                ProductVariant(
                    product_id=product.id,
                    name=v.name.strip(),
                    additional_price=v.additional_price,
                    sku=sku,
                    is_active=True,
                )
            )

    log_audit(
        db,
        action="PRODUCT_CREATE",
        entity_type="product",
        entity_id=str(product.id),
        details=f"Created product {product.name} ({ptype})",
        actor=current_user,
    )
    db.commit()
    db.refresh(product)
    return product


@router.get("/{product_id}", response_model=Union[ProductResponse, PublicProductResponse])
def get_product(
    product_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")
    if current_user.role.upper() == "CUSTOMER":
        if not product.is_active:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")
        return PublicProductResponse.model_validate(product)
    return product


@router.put("/{product_id}", response_model=ProductResponse)
def update_product(
    product_id: uuid.UUID,
    data: ProductUpdate,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")

    if data.name is not None:
        product.name = data.name.strip()
    if data.type is not None:
        ptype = data.type.upper()
        if ptype not in ALLOWED_PRODUCT_TYPES:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid product type")
        product.type = ptype
    if data.sales_price is not None:
        product.sales_price = data.sales_price
    if data.cost_price is not None:
        product.cost_price = data.cost_price
    if data.notes is not None:
        product.notes = data.notes
    if data.is_active is not None:
        product.is_active = data.is_active

    log_audit(
        db,
        action="PRODUCT_UPDATE",
        entity_type="product",
        entity_id=str(product.id),
        details=f"Updated product {product.name}",
        actor=current_user,
    )
    db.commit()
    db.refresh(product)
    return product


@router.delete("/{product_id}", status_code=status.HTTP_200_OK)
def deactivate_product(
    product_id: uuid.UUID,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")

    product.is_active = False
    log_audit(
        db,
        action="PRODUCT_DEACTIVATE",
        entity_type="product",
        entity_id=str(product.id),
        details=f"Deactivated product {product.name}",
        actor=current_user,
    )
    db.commit()
    return {"success": True, "message": "Product deactivated"}


@router.post("/{product_id}/variants", response_model=ProductVariantResponse, status_code=status.HTTP_201_CREATED)
def add_product_variant(
    product_id: uuid.UUID,
    data: ProductVariantCreate,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")

    sku = data.sku.strip().upper()
    if db.query(ProductVariant).filter(ProductVariant.sku == sku).first():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Variant SKU '{sku}' already exists.")

    variant = ProductVariant(
        product_id=product.id,
        name=data.name.strip(),
        additional_price=data.additional_price,
        sku=sku,
        is_active=True,
    )
    db.add(variant)
    db.flush()

    log_audit(
        db,
        action="PRODUCT_VARIANT_CREATE",
        entity_type="product_variant",
        entity_id=str(variant.id),
        details=f"Added variant {variant.sku} to {product.name}",
        actor=current_user,
    )
    db.commit()
    db.refresh(variant)
    return variant


@router.put("/variants/{variant_id}", response_model=ProductVariantResponse)
def update_product_variant(
    variant_id: uuid.UUID,
    data: ProductVariantUpdate,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    variant = db.query(ProductVariant).filter(ProductVariant.id == variant_id).first()
    if not variant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product variant not found")

    if data.sku is not None:
        sku = data.sku.strip().upper()
        conflict = db.query(ProductVariant).filter(ProductVariant.sku == sku, ProductVariant.id != variant.id).first()
        if conflict:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="SKU already exists")
        variant.sku = sku
    if data.name is not None:
        variant.name = data.name.strip()
    if data.additional_price is not None:
        variant.additional_price = data.additional_price
    if data.is_active is not None:
        variant.is_active = data.is_active

    db.commit()
    db.refresh(variant)
    return variant


@router.delete("/variants/{variant_id}", status_code=status.HTTP_200_OK)
def deactivate_product_variant(
    variant_id: uuid.UUID,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    variant = db.query(ProductVariant).filter(ProductVariant.id == variant_id).first()
    if not variant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product variant not found")
    variant.is_active = False
    db.commit()
    return {"success": True, "message": "Product variant deactivated"}
