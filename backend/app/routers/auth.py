import uuid
from typing import Optional
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.dependencies import (
    get_current_user,
    is_token_revoked,
    require_roles,
    revoke_decoded_token,
    security_bearer,
)
from app.core.rate_limit import enforce_auth_rate_limit
from app.core.security import (
    create_access_token,
    create_password_reset_token,
    create_refresh_token,
    decode_access_token,
    decode_customer_invite_token,
    decode_password_reset_token,
    decode_refresh_token,
    get_password_hash,
    verify_password,
)
from app.db.database import get_db
from app.models.customer import Customer
from app.models.user import User
from app.schemas.user import (
    ForgotPasswordRequest,
    LogoutRequest,
    RefreshTokenRequest,
    ResetPasswordRequest,
    UserAdminUpdate,
    UserLogin,
    UserRegister,
    UserResponse,
)
from app.services.audit_service import log_audit
from app.services.email_service import (
    send_account_notification_email,
    send_password_reset_email,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(
    data: UserRegister,
    request: Request,
    db: Session = Depends(get_db),
):
    """
    Register a new customer user account.
    Validates email uniqueness and password complexity (>8 chars, upper, lower, digit, special).
    Never links pre-existing Customer records solely by matching email; requires a verified signed invite_token.
    """
    normalized_email = data.email.lower()
    enforce_auth_rate_limit(
        db,
        request=request,
        scope="register",
        max_attempts=settings.AUTH_RATE_LIMIT_SENSITIVE_MAX,
        window_seconds=settings.AUTH_RATE_LIMIT_SENSITIVE_WINDOW_SECONDS,
        account_identifier=normalized_email,
    )

    existing = db.query(User).filter(User.email == normalized_email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A user with this email address already exists.",
        )

    invite_payload = None
    invited_customer = None
    if data.invite_token:
        invite_payload = decode_customer_invite_token(data.invite_token.strip())
        if (
            not invite_payload
            or is_token_revoked(db, invite_payload.get("jti"))
            or str(invite_payload.get("email") or "").lower() != normalized_email
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid, expired, or already used customer invitation token.",
            )
        try:
            invite_customer_id = uuid.UUID(str(invite_payload["sub"]))
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid customer invitation target.",
            ) from exc

        invited_customer = (
            db.query(Customer)
            .filter(
                Customer.id == invite_customer_id,
                Customer.email == normalized_email,
                Customer.user_id.is_(None),
            )
            .first()
        )
        if not invited_customer:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Customer invitation is no longer eligible.",
            )

    user = User(
        email=normalized_email,
        password_hash=get_password_hash(data.password),
        name=data.name,
        role="CUSTOMER",
        is_active=True,
    )
    db.add(user)
    db.flush()

    if invited_customer is not None and invite_payload is not None:
        invited_customer.user_id = user.id
        revoke_decoded_token(db, invite_payload, user_id=user.id)
    else:
        existing_customer = db.query(Customer).filter(Customer.email == normalized_email).first()
        if not existing_customer and data.company_name:
            customer = Customer(
                user_id=user.id,
                company_name=data.company_name,
                contact_name=data.name,
                email=normalized_email,
                phone=data.phone,
                billing_address=data.billing_address or "Address pending",
                is_active=True,
            )
            db.add(customer)

    log_audit(
        db,
        action="USER_REGISTER",
        entity_type="user",
        entity_id=str(user.id),
        details=f"Registered customer account {normalized_email}",
        actor=user,
    )
    db.commit()
    db.refresh(user)
    send_account_notification_email(user.email, user.name, user.role)

    user_resp = UserResponse.model_validate(user)
    return {
        "success": True,
        "message": "User registered successfully",
        "user": user_resp,
        "data": user_resp,
    }


@router.post("/register-staff", status_code=status.HTTP_201_CREATED)
def register_staff(
    data: UserRegister,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    """Admin-only endpoint to create internal STAFF or ADMIN accounts."""
    normalized_email = data.email.lower()
    existing = db.query(User).filter(User.email == normalized_email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A user with this email address already exists.",
        )

    requested_role = (data.role or "STAFF").upper()
    if requested_role not in {"STAFF", "ADMIN"}:
        requested_role = "STAFF"

    user = User(
        email=normalized_email,
        password_hash=get_password_hash(data.password),
        name=data.name,
        role=requested_role,
        is_active=True,
    )
    db.add(user)
    db.flush()

    log_audit(
        db,
        action="STAFF_CREATE",
        entity_type="user",
        entity_id=str(user.id),
        details=f"Admin created {requested_role} user {normalized_email}",
        actor=current_user,
    )
    db.commit()
    db.refresh(user)
    send_account_notification_email(user.email, user.name, user.role)

    user_resp = UserResponse.model_validate(user)
    return {
        "success": True,
        "message": "Staff member created successfully",
        "user": user_resp,
        "data": user_resp,
    }


@router.post("/login")
def login(
    data: UserLogin,
    request: Request,
    db: Session = Depends(get_db),
):
    """Authenticate user with email and password, issuing JWT access and refresh tokens."""
    normalized_email = data.email.lower()
    enforce_auth_rate_limit(
        db,
        request=request,
        scope="login",
        max_attempts=settings.AUTH_RATE_LIMIT_LOGIN_MAX,
        window_seconds=settings.AUTH_RATE_LIMIT_LOGIN_WINDOW_SECONDS,
        account_identifier=normalized_email,
    )
    user = db.query(User).filter(User.email == normalized_email).first()
    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive. Please contact support.",
        )

    access_token = create_access_token(
        subject=str(user.id),
        role=user.role,
        email=user.email,
        token_version=user.token_version,
    )
    refresh_token = create_refresh_token(
        subject=str(user.id),
        role=user.role,
        email=user.email,
        token_version=user.token_version,
    )

    log_audit(
        db,
        action="AUTH_LOGIN",
        entity_type="user",
        entity_id=str(user.id),
        details=f"User {user.email} logged in",
        actor=user,
    )
    db.commit()

    user_resp = UserResponse.model_validate(user)
    return {
        "success": True,
        "message": "Login successful",
        "access_token": access_token,
        "token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "user": user_resp,
        "data": {
            "token": access_token,
            "access_token": access_token,
            "refresh_token": refresh_token,
            "user": user_resp,
        },
    }


@router.post("/refresh")
def refresh_access_token(
    data: RefreshTokenRequest,
    db: Session = Depends(get_db),
):
    """Issue a new access and refresh token pair from a valid refresh token."""
    payload = decode_refresh_token(data.refresh_token)
    if not payload or not payload.get("sub") or is_token_revoked(db, payload.get("jti")):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        user_id = uuid.UUID(payload["sub"])
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token subject",
        )

    user = db.query(User).filter(User.id == user_id).first()
    if not user or not user.is_active or payload.get("tv", 1) != user.token_version:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account not found or inactive",
        )

    # Rotate refresh token: revoke consumed refresh JTI
    revoke_decoded_token(db, payload, user_id=user.id)

    access_token = create_access_token(
        subject=str(user.id),
        role=user.role,
        email=user.email,
        token_version=user.token_version,
    )
    new_refresh_token = create_refresh_token(
        subject=str(user.id),
        role=user.role,
        email=user.email,
        token_version=user.token_version,
    )
    db.commit()
    user_resp = UserResponse.model_validate(user)
    return {
        "success": True,
        "access_token": access_token,
        "token": access_token,
        "refresh_token": new_refresh_token,
        "token_type": "bearer",
        "user": user_resp,
        "data": {
            "token": access_token,
            "access_token": access_token,
            "refresh_token": new_refresh_token,
            "user": user_resp,
        },
    }


@router.post("/logout")
def logout(
    data: Optional[LogoutRequest] = Body(default=None),
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_bearer),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Revoke current access token (and optional refresh token) on logout."""
    if credentials:
        access_payload = decode_access_token(credentials.credentials)
        if access_payload:
            revoke_decoded_token(db, access_payload, user_id=current_user.id)

    if data and data.refresh_token:
        refresh_payload = decode_refresh_token(data.refresh_token)
        if refresh_payload and refresh_payload.get("sub") == str(current_user.id):
            revoke_decoded_token(db, refresh_payload, user_id=current_user.id)

    log_audit(
        db,
        action="AUTH_LOGOUT",
        entity_type="user",
        entity_id=str(current_user.id),
        details=f"User {current_user.email} logged out (tokens revoked)",
        actor=current_user,
    )
    db.commit()
    return {"success": True, "message": "Logged out successfully"}


@router.get("/me")
def get_current_user_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return authenticated user profile and associated customer record if customer portal user."""
    user_resp = UserResponse.model_validate(current_user)
    customer_info = None
    if current_user.role.upper() == "CUSTOMER":
        cust = db.query(Customer).filter(Customer.user_id == current_user.id).first()
        if cust:
            customer_info = {
                "id": str(cust.id),
                "company_name": cust.company_name,
                "email": cust.email,
                "billing_address": cust.billing_address,
            }

    return {
        "success": True,
        "data": {
            "user": user_resp,
            "customer": customer_info,
        },
        "user": user_resp,
    }


@router.post("/forgot-password")
def forgot_password(
    data: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """
    Generate a signed, short-lived password reset token.
    Email delivery is not configured unless an external SMTP provider is enabled;
    in development/debug mode, the token is returned in `data.dev_reset_token`.
    """
    normalized_email = data.email.lower()
    enforce_auth_rate_limit(
        db,
        request=request,
        scope="forgot_password",
        max_attempts=settings.AUTH_RATE_LIMIT_SENSITIVE_MAX,
        window_seconds=settings.AUTH_RATE_LIMIT_SENSITIVE_WINDOW_SECONDS,
        account_identifier=normalized_email,
    )
    user = db.query(User).filter(User.email == normalized_email).first()
    dev_reset_token: Optional[str] = None
    email_delivery_mode = "disabled_no_smtp"

    if user and user.is_active:
        token = create_password_reset_token(
            subject=str(user.id),
            role=user.role,
            email=user.email,
            token_version=user.token_version,
        )
        delivery = send_password_reset_email(user.email, user.name, token)
        email_delivery_mode = "smtp" if delivery.sent else ("disabled_no_smtp" if delivery.mode == "disabled" else delivery.mode)
        log_audit(
            db,
            action="PASSWORD_RESET_REQUESTED",
            entity_type="user",
            entity_id=str(user.id),
            details=f"Password reset token issued for {user.email} (delivery={email_delivery_mode})",
            actor=user,
        )
        db.commit()
        if (
            not settings.is_production
            and settings.DEBUG
            and settings.ENVIRONMENT.strip().lower() in {"development", "local"}
        ):
            dev_reset_token = token

    payload: dict = {
        "email": data.email.lower(),
        "email_delivery": email_delivery_mode,
    }
    if dev_reset_token is not None:
        payload["dev_reset_token"] = dev_reset_token

    return {
        "success": True,
        "message": "If an active account with this email exists, a password reset token has been generated.",
        "data": payload,
    }


@router.post("/reset-password")
def reset_password(
    data: ResetPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """Reset user password only after validating the signed reset token and matching email/subject."""
    enforce_auth_rate_limit(
        db,
        request=request,
        scope="reset_password",
        max_attempts=settings.AUTH_RATE_LIMIT_SENSITIVE_MAX,
        window_seconds=settings.AUTH_RATE_LIMIT_SENSITIVE_WINDOW_SECONDS,
        account_identifier=data.email.lower(),
    )
    payload = decode_password_reset_token(data.token)
    if not payload or not payload.get("sub") or not payload.get("email"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset token.",
        )

    if payload["email"].lower() != data.email.lower():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Reset token does not match the provided email address.",
        )

    try:
        token_user_id = uuid.UUID(payload["sub"])
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid reset token subject.",
        )

    if is_token_revoked(db, payload.get("jti")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password reset token has already been used.",
        )

    user = (
        db.query(User)
        .filter(User.id == token_user_id, User.email == data.email.lower())
        .first()
    )
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Account not found.",
        )

    if payload.get("tv", 1) != user.token_version:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password reset token is no longer valid.",
        )

    user.password_hash = get_password_hash(data.new_password)
    user.token_version += 1
    revoke_decoded_token(db, payload, user_id=user.id)
    log_audit(
        db,
        action="PASSWORD_RESET",
        entity_type="user",
        entity_id=str(user.id),
        details=f"Password reset completed for {user.email}",
        actor=user,
    )
    db.commit()

    return {
        "success": True,
        "message": "Password updated successfully. You may now log in with your new password.",
    }


@router.get("/users")
def list_users(
    role: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    """Admin-only endpoint listing all platform users."""
    query = db.query(User)
    if role and role.upper() != "ALL":
        query = query.filter(User.role == role.upper())
    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter((User.name.ilike(pattern)) | (User.email.ilike(pattern)))
    users = query.order_by(User.created_at.desc()).all()
    return {
        "success": True,
        "data": [UserResponse.model_validate(u) for u in users],
    }


@router.patch("/users/{user_id}")
def update_user_access(
    user_id: uuid.UUID,
    data: UserAdminUpdate,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    """Admin-only endpoint to update a user's role, active status, or display name."""
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    if target.id == current_user.id:
        if data.is_active is False:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Administrators cannot deactivate their own account.",
            )
        if data.role and data.role.upper() != "ADMIN":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Administrators cannot demote their own role.",
            )

    if data.role is not None:
        normalized_role = data.role.upper()
        if normalized_role not in {"ADMIN", "STAFF", "CUSTOMER"}:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid role. Allowed values: ADMIN, STAFF, CUSTOMER.",
            )
        target.role = normalized_role
    if data.is_active is not None:
        target.is_active = data.is_active
        if not data.is_active:
            target.token_version += 1
    if data.name is not None and data.name.strip():
        target.name = data.name.strip()

    log_audit(
        db,
        action="USER_ACCESS_UPDATE",
        entity_type="user",
        entity_id=str(target.id),
        details=f"Updated user {target.email}: role={target.role}, is_active={target.is_active}",
        actor=current_user,
    )
    db.commit()
    db.refresh(target)

    return {
        "success": True,
        "data": UserResponse.model_validate(target),
    }
