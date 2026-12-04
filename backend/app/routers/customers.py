import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.core.dependencies import get_current_user, get_customer_for_user, require_roles
from app.core.security import create_customer_invite_token
from app.db.database import get_db
from app.models.customer import Customer
from app.models.user import User
from app.schemas.customer import CustomerCreate, CustomerResponse, CustomerUpdate
from app.services.audit_service import log_audit
from app.services.email_service import send_customer_invitation_email

router = APIRouter(prefix="/customers", tags=["Customers"])


@router.get("", response_model=List[CustomerResponse])
def list_customers(
    search: Optional[str] = Query(default=None),
    include_inactive: bool = Query(default=False),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=500),
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    query = db.query(Customer)
    if not include_inactive:
        query = query.filter(Customer.is_active.is_(True))
    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter(
            (Customer.company_name.ilike(pattern))
            | (Customer.contact_name.ilike(pattern))
            | (Customer.email.ilike(pattern))
        )
    return query.order_by(Customer.created_at.desc()).offset(skip).limit(limit).all()


@router.post("", response_model=CustomerResponse, status_code=status.HTTP_201_CREATED)
def create_customer(
    data: CustomerCreate,
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    normalized_email = data.email.lower()
    if db.query(Customer).filter(Customer.email == normalized_email).first():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A customer with this email address already exists.",
        )

    if data.user_id:
        linked_user = db.query(User).filter(User.id == data.user_id).first()
        if not linked_user:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Linked user_id not found")
        if db.query(Customer).filter(Customer.user_id == data.user_id).first():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User is already linked to a customer")

    customer = Customer(
        user_id=data.user_id,
        company_name=data.company_name.strip(),
        contact_name=data.contact_name.strip(),
        email=normalized_email,
        phone=data.phone,
        billing_address=data.billing_address.strip(),
        tax_identifier=data.tax_identifier,
        is_active=True,
    )
    db.add(customer)
    db.flush()

    log_audit(
        db,
        action="CUSTOMER_CREATE",
        entity_type="customer",
        entity_id=str(customer.id),
        details=f"Created customer {customer.company_name} ({customer.email})",
        actor=current_user,
    )
    db.commit()
    db.refresh(customer)
    return customer


@router.get("/{customer_id}", response_model=CustomerResponse)
def get_customer(
    customer_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    customer = db.query(Customer).filter(Customer.id == customer_id).first()
    if not customer:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found")

    if current_user.role.upper() == "CUSTOMER":
        own = get_customer_for_user(current_user, db)
        if not own or own.id != customer.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied to other customer profiles")

    return customer


@router.put("/{customer_id}", response_model=CustomerResponse)
def update_customer(
    customer_id: uuid.UUID,
    data: CustomerUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    customer = db.query(Customer).filter(Customer.id == customer_id).first()
    if not customer:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found")

    is_customer_role = current_user.role.upper() == "CUSTOMER"
    is_admin_role = current_user.role.upper() == "ADMIN"
    if is_customer_role:
        own = get_customer_for_user(current_user, db)
        if not own or own.id != customer.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Customers can only update their own profile")

    if data.is_active is not None and not is_admin_role and data.is_active != customer.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators can activate or deactivate customer accounts.",
        )

    if data.email is not None:
        normalized = data.email.lower()
        existing = db.query(Customer).filter(Customer.email == normalized, Customer.id != customer.id).first()
        if existing:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email already in use by another customer")
        customer.email = normalized

    if data.company_name is not None:
        customer.company_name = data.company_name.strip()
    if data.contact_name is not None:
        customer.contact_name = data.contact_name.strip()
    if data.phone is not None:
        customer.phone = data.phone
    if data.billing_address is not None:
        customer.billing_address = data.billing_address.strip()
    if data.tax_identifier is not None:
        customer.tax_identifier = data.tax_identifier
    if data.is_active is not None and is_admin_role:
        customer.is_active = data.is_active

    log_audit(
        db,
        action="CUSTOMER_UPDATE",
        entity_type="customer",
        entity_id=str(customer.id),
        details=f"Updated customer {customer.company_name}",
        actor=current_user,
    )
    db.commit()
    db.refresh(customer)
    return customer


@router.delete("/{customer_id}", status_code=status.HTTP_200_OK)
def deactivate_customer(
    customer_id: uuid.UUID,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    customer = db.query(Customer).filter(Customer.id == customer_id).first()
    if not customer:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found")

    customer.is_active = False
    log_audit(
        db,
        action="CUSTOMER_DEACTIVATE",
        entity_type="customer",
        entity_id=str(customer.id),
        details=f"Deactivated customer {customer.company_name}",
        actor=current_user,
    )
    db.commit()
    return {"success": True, "message": "Customer deactivated"}


@router.post("/{customer_id}/invite", status_code=status.HTTP_200_OK)
def invite_customer_portal_user(
    customer_id: uuid.UUID,
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    """Send a signed single-use portal invitation email to an unlinked customer."""
    customer = db.query(Customer).filter(Customer.id == customer_id).first()
    if not customer:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found")
    if customer.user_id is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Customer already has a linked portal user account.",
        )

    invite_token = create_customer_invite_token(customer.id, customer.email)
    delivery = send_customer_invitation_email(
        to_email=customer.email,
        contact_name=customer.contact_name,
        company_name=customer.company_name,
        invite_token=invite_token,
    )
    log_audit(
        db,
        action="CUSTOMER_INVITE",
        entity_type="customer",
        entity_id=str(customer.id),
        details=f"Dispatched portal invitation to {customer.email}",
        actor=current_user,
    )
    db.commit()
    return {
        "success": True,
        "message": f"Portal invitation dispatched to {customer.email}.",
        "email_dispatched": delivery.sent,
    }
