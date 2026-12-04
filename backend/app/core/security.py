import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional, Union
import bcrypt
import jwt
from app.core.config import settings

PASSWORD_SPECIAL_CHARS = r"""[!@#$%^&*()_+\-=\[\]{}|;:,.<>?/~`'"\\]"""


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify plain password against hashed password."""
    try:
        hashed_bytes = (
            hashed_password.encode("utf-8")
            if isinstance(hashed_password, str)
            else hashed_password
        )
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_bytes)
    except Exception:
        return False


def get_password_hash(password: str) -> str:
    """Generate bcrypt password hash."""
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def validate_password_complexity(password: str) -> tuple[bool, Optional[str]]:
    """
    Validate SUBSENSE password complexity requirements:
    - Greater than 8 characters (9+ characters)
    - At least one uppercase letter (A-Z)
    - At least one lowercase letter (a-z)
    - At least one numeric digit (0-9)
    - At least one special character
    """
    if len(password) <= 8:
        return False, "Password must be greater than 8 characters long (at least 9 characters)."
    if not re.search(r"[A-Z]", password):
        return False, "Password must contain at least one uppercase letter."
    if not re.search(r"[a-z]", password):
        return False, "Password must contain at least one lowercase letter."
    if not re.search(r"\d", password):
        return False, "Password must contain at least one numeric digit (0-9)."
    if not re.search(PASSWORD_SPECIAL_CHARS, password):
        return False, "Password must contain at least one special character (!@#$%^&* etc)."
    return True, None


def _encode_token(
    subject: Union[str, Any],
    role: str,
    email: str,
    purpose: str,
    expires_delta: timedelta,
    token_version: int = 1,
    extra_claims: Optional[Dict[str, Any]] = None,
) -> str:
    now = datetime.now(timezone.utc)
    to_encode: Dict[str, Any] = {
        "sub": str(subject),
        "email": email,
        "role": role,
        "purpose": purpose,
        "jti": uuid.uuid4().hex,
        "tv": token_version,
        "exp": now + expires_delta,
        "iat": now,
    }
    if extra_claims:
        to_encode.update(extra_claims)
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def create_access_token(
    subject: Union[str, Any],
    role: str,
    email: str,
    expires_delta: Optional[timedelta] = None,
    token_version: int = 1,
    extra_claims: Optional[Dict[str, Any]] = None,
) -> str:
    """Create signed JWT access token."""
    delta = expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    return _encode_token(subject, role, email, "access", delta, token_version, extra_claims)


def create_refresh_token(
    subject: Union[str, Any],
    role: str,
    email: str,
    expires_delta: Optional[timedelta] = None,
    token_version: int = 1,
) -> str:
    """Create signed JWT refresh token."""
    delta = expires_delta or timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    return _encode_token(subject, role, email, "refresh", delta, token_version)


def create_password_reset_token(
    subject: Union[str, Any],
    role: str,
    email: str,
    expires_delta: Optional[timedelta] = None,
    token_version: int = 1,
) -> str:
    """Create short-lived signed JWT password reset token."""
    delta = expires_delta or timedelta(minutes=settings.RESET_TOKEN_EXPIRE_MINUTES)
    return _encode_token(subject, role, email, "password_reset", delta, token_version)


def create_customer_invite_token(
    customer_id: Union[str, Any],
    email: str,
    expires_delta: Optional[timedelta] = None,
) -> str:
    """Create signed single-use JWT invitation token binding customer_id and email."""
    delta = expires_delta or timedelta(hours=settings.INVITE_TOKEN_EXPIRE_HOURS)
    return _encode_token(str(customer_id), "CUSTOMER", email.lower(), "customer_invite", delta, 1)


def _decode_token_with_purpose(token: str, expected_purpose: str) -> Optional[Dict[str, Any]]:
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        purpose = payload.get("purpose", "access")
        if purpose != expected_purpose:
            return None
        if not payload.get("jti") or not payload.get("sub"):
            return None
        return payload
    except jwt.PyJWTError:
        return None


def decode_access_token(token: str) -> Optional[Dict[str, Any]]:
    """Decode and validate JWT access token."""
    return _decode_token_with_purpose(token, "access")


def decode_refresh_token(token: str) -> Optional[Dict[str, Any]]:
    """Decode and validate JWT refresh token."""
    return _decode_token_with_purpose(token, "refresh")


def decode_password_reset_token(token: str) -> Optional[Dict[str, Any]]:
    """Decode and validate JWT password reset token."""
    return _decode_token_with_purpose(token, "password_reset")


def decode_customer_invite_token(token: str) -> Optional[Dict[str, Any]]:
    """Decode and validate JWT customer portal invitation token."""
    return _decode_token_with_purpose(token, "customer_invite")
