from datetime import datetime, timedelta, timezone
import hashlib
import logging

from fastapi import HTTPException, Request, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.rate_limit import AuthRateLimit

logger = logging.getLogger("subsense.rate_limit")


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def extract_client_ip(request: Request) -> str:
    forwarded = (request.headers.get("x-forwarded-for") or "").strip()
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    return (request.client.host if request.client else "unknown")[:64]


def _increment_bucket(
    db: Session,
    *,
    bucket_key: str,
    max_attempts: int,
    window_seconds: int,
) -> None:
    now = datetime.now(timezone.utc)
    window_end = now + timedelta(seconds=window_seconds)

    query = db.query(AuthRateLimit).filter(AuthRateLimit.bucket_key == bucket_key)
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        query = query.with_for_update()

    row = query.first()
    if row is None:
        row = AuthRateLimit(
            bucket_key=bucket_key,
            attempt_count=1,
            window_start=now,
            expires_at=window_end,
        )
        db.add(row)
        try:
            db.commit()
            return
        except IntegrityError:
            db.rollback()
            row = db.query(AuthRateLimit).filter(AuthRateLimit.bucket_key == bucket_key).first()

    if row is None:
        return

    expires_at = _as_utc(row.expires_at)
    if now >= expires_at:
        row.attempt_count = 1
        row.window_start = now
        row.expires_at = window_end
        db.commit()
        return

    if row.attempt_count >= max_attempts:
        retry_after = max(1, int((expires_at - now).total_seconds()))
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many authentication attempts. Please wait and try again later.",
            headers={"Retry-After": str(retry_after)},
        )

    row.attempt_count += 1
    db.commit()


def enforce_auth_rate_limit(
    db: Session,
    *,
    request: Request,
    scope: str,
    max_attempts: int,
    window_seconds: int,
    account_identifier: str = "",
) -> None:
    """
    Shared DB-backed fixed-window rate limiter safe across multi-worker deployments.
    Never logs raw email addresses or tokens.
    """
    if not settings.AUTH_RATE_LIMIT_ENABLED:
        return

    ip = extract_client_ip(request)
    ip_digest = hashlib.sha256(f"ip:{ip}".encode("utf-8")).hexdigest()[:32]
    # Generous per-IP ceiling (4x per-account limit) plus tighter IP+account key when provided
    _increment_bucket(
        db,
        bucket_key=f"{scope}:ip:{ip_digest}",
        max_attempts=max_attempts * 4,
        window_seconds=window_seconds,
    )
    if account_identifier.strip():
        acct_digest = hashlib.sha256(
            f"{ip}:{account_identifier.strip().lower()}".encode("utf-8")
        ).hexdigest()[:32]
        _increment_bucket(
            db,
            bucket_key=f"{scope}:acct:{acct_digest}",
            max_attempts=max_attempts,
            window_seconds=window_seconds,
        )


def enforce_webhook_rate_limit(
    db: Session,
    *,
    request: Request,
    provider: str,
    max_attempts: int = 120,
    window_seconds: int = 60,
) -> None:
    """Apply shared DB-backed IP throttling to public payment webhook endpoints."""
    if not settings.AUTH_RATE_LIMIT_ENABLED:
        return
    ip = extract_client_ip(request)
    ip_digest = hashlib.sha256(f"webhook:{provider}:{ip}".encode("utf-8")).hexdigest()[:32]
    _increment_bucket(
        db,
        bucket_key=f"webhook:{provider}:ip:{ip_digest}",
        max_attempts=max_attempts,
        window_seconds=window_seconds,
    )
