from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import List, Optional, Union
import uuid
from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.plan import Plan
from app.models.renewal import SubscriptionRenewalHistory, SubscriptionRenewalReminder
from app.models.subscription import Subscription
from app.models.user import User
from app.services.audit_service import create_notification, log_audit
from app.services.email_service import send_renewal_reminder_email
from app.services.subscription_service import record_subscription_history
from app.utils.date_utils import get_next_period_dates

REMINDER_DAYS = (7, 3, 1)


def _as_uuid(value: Union[str, uuid.UUID]) -> uuid.UUID:
    if isinstance(value, uuid.UUID):
        return value
    try:
        return uuid.UUID(str(value))
    except ValueError:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid UUID identifier")


def calculate_next_renewal_date(subscription: Subscription) -> date:
    """Return the subscription renewal date (contract expiry date)."""
    if not subscription.expiry_date:
        return subscription.start_date
    return subscription.expiry_date


def calculate_next_expiry_for_plan(plan: Optional[Plan], current_expiry_date: date) -> date:
    frequency = (plan.billing_frequency if plan else "MONTHLY").upper()
    _, next_date = get_next_period_dates(current_expiry_date, frequency)
    return next_date


def generate_renewal_reminders_for_subscription(
    db: Session,
    subscription_id: Union[str, uuid.UUID],
    actor: Optional[User] = None,
) -> List[SubscriptionRenewalReminder]:
    sub_uuid = _as_uuid(subscription_id)
    subscription = db.query(Subscription).filter(Subscription.id == sub_uuid).first()
    if not subscription:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subscription not found")

    base_renewal_date = calculate_next_renewal_date(subscription)
    reminders: List[SubscriptionRenewalReminder] = []

    for offset in REMINDER_DAYS:
        already_exists = (
            db.query(SubscriptionRenewalReminder)
            .filter(
                SubscriptionRenewalReminder.subscription_id == subscription.id,
                SubscriptionRenewalReminder.renewal_date == base_renewal_date,
                SubscriptionRenewalReminder.reminder_days_before == offset,
            )
            .first()
        )
        if already_exists:
            continue

        reminder = SubscriptionRenewalReminder(
            subscription_id=subscription.id,
            renewal_date=base_renewal_date,
            reminder_days_before=offset,
            reminder_status="PENDING",
            notes=f"Renewal reminder scheduled {offset} days before expiry.",
            is_active=(base_renewal_date - timedelta(days=offset)) >= date.today(),
        )
        db.add(reminder)
        reminders.append(reminder)

    if reminders:
        log_audit(
            db,
            action="RENEWAL_REMINDERS_GENERATE",
            entity_type="subscription",
            entity_id=str(subscription.id),
            details=f"Generated {len(reminders)} reminder(s) for {subscription.subscription_number}",
            actor=actor,
        )

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return []
    for reminder in reminders:
        db.refresh(reminder)
    return reminders


def get_upcoming_renewals(db: Session, horizon_days: int = 30) -> List[dict]:
    today = date.today()
    window_end = today + timedelta(days=horizon_days)

    subscriptions = (
        db.query(Subscription)
        .filter(
            Subscription.status.in_(["ACTIVE", "PAUSED", "CONFIRMED"]),
            Subscription.expiry_date >= today,
            Subscription.expiry_date <= window_end,
        )
        .order_by(Subscription.expiry_date.asc())
        .all()
    )

    results: List[dict] = []
    for subscription in subscriptions:
        # Order desc by reminder_days_before so the soonest upcoming reminder (e.g. 7 days before) is first
        reminders = (
            db.query(SubscriptionRenewalReminder)
            .filter(
                SubscriptionRenewalReminder.subscription_id == subscription.id,
                SubscriptionRenewalReminder.renewal_date == subscription.expiry_date,
                SubscriptionRenewalReminder.reminder_status == "PENDING",
            )
            .order_by(SubscriptionRenewalReminder.reminder_days_before.desc())
            .all()
        )

        last_history = (
            db.query(SubscriptionRenewalHistory)
            .filter(SubscriptionRenewalHistory.subscription_id == subscription.id)
            .order_by(SubscriptionRenewalHistory.renewed_at.desc())
            .first()
        )

        next_reminder_in_days = None
        if reminders:
            soonest = reminders[0]
            next_reminder_in_days = (subscription.expiry_date - today).days - soonest.reminder_days_before

        results.append(
            {
                "subscription_id": subscription.id,
                "subscription_number": subscription.subscription_number,
                "customer_name": subscription.customer.company_name if subscription.customer else "Unknown customer",
                "status": subscription.status,
                "current_expiry_date": subscription.expiry_date,
                "next_renewal_date": calculate_next_renewal_date(subscription),
                "reminder_schedule": list(REMINDER_DAYS),
                "next_reminder_in_days": next_reminder_in_days,
                "reminder_count": len(reminders),
                "renewal_ready": len(reminders) > 0,
                "last_renewal_at": last_history.renewed_at if last_history else None,
            }
        )

    return results


def get_subscription_reminders(
    db: Session,
    subscription_id: Union[str, uuid.UUID],
) -> List[SubscriptionRenewalReminder]:
    sub_uuid = _as_uuid(subscription_id)
    return (
        db.query(SubscriptionRenewalReminder)
        .filter(SubscriptionRenewalReminder.subscription_id == sub_uuid)
        .order_by(SubscriptionRenewalReminder.renewal_date.desc(), SubscriptionRenewalReminder.reminder_days_before.desc())
        .all()
    )


def mark_reminder_as_sent(
    db: Session,
    reminder_id: Union[str, uuid.UUID],
    actor: Optional[User] = None,
) -> SubscriptionRenewalReminder:
    rem_uuid = _as_uuid(reminder_id)
    reminder = db.query(SubscriptionRenewalReminder).filter(SubscriptionRenewalReminder.id == rem_uuid).first()
    if not reminder:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Renewal reminder not found")

    if reminder.reminder_status == "SENT":
        return reminder

    sub = reminder.subscription
    email_sent = False
    if sub and sub.customer and sub.customer.email:
        delivery = send_renewal_reminder_email(
            to_email=sub.customer.email,
            customer_name=sub.customer.contact_name or sub.customer.company_name,
            subscription_number=sub.subscription_number,
            renewal_date=str(reminder.renewal_date),
            days_before=reminder.reminder_days_before,
        )
        email_sent = delivery.sent

    reminder.reminder_status = "SENT"
    reminder.sent_at = datetime.now(timezone.utc)
    reminder.is_active = False
    delivery_note = (
        "[Email dispatched via SMTP]"
        if email_sent
        else "[In-app reminder recorded; SMTP email disabled or failed]"
    )
    reminder.notes = f"{reminder.notes or ''} {delivery_note}".strip()

    create_notification(
        db,
        title="Renewal Reminder Triggered",
        message=(
            f"Renewal reminder ({reminder.reminder_days_before}d) processed for "
            f"{sub.subscription_number if sub else reminder.subscription_id} "
            f"({'email sent' if email_sent else 'in-app only'})."
        ),
        notif_type="warning",
        entity_type="renewal_reminder",
        entity_id=str(reminder.id),
    )
    log_audit(
        db,
        action="RENEWAL_REMINDER_LOGGED",
        entity_type="renewal_reminder",
        entity_id=str(reminder.id),
        details=f"Marked reminder {reminder.id} as SENT (email_sent={email_sent})",
        actor=actor,
    )

    db.commit()
    db.refresh(reminder)
    return reminder


def renew_subscription(
    db: Session,
    subscription_id: Union[str, uuid.UUID],
    new_expiry_date: Optional[date] = None,
    renewal_amount: Optional[Decimal] = None,
    notes: Optional[str] = None,
    actor: Optional[User] = None,
) -> SubscriptionRenewalHistory:
    sub_uuid = _as_uuid(subscription_id)
    subscription = db.query(Subscription).filter(Subscription.id == sub_uuid).first()
    if not subscription:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subscription not found")

    current_status = subscription.status.upper()
    if current_status in {"CLOSED", "DRAFT", "QUOTATION"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Subscriptions in '{current_status}' status cannot be renewed.",
        )

    current_expiry = subscription.expiry_date
    if not current_expiry:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Subscription has no expiry date")

    if date.today() < current_expiry and subscription.plan and not subscription.plan.can_renew_early:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Plan '{subscription.plan.name}' does not allow early renewal before {current_expiry}.",
        )

    if new_expiry_date is None:
        new_expiry_date = calculate_next_expiry_for_plan(subscription.plan, current_expiry)

    if new_expiry_date <= current_expiry:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Renewal must extend the subscription beyond the current expiry date",
        )

    existing_renewal = (
        db.query(SubscriptionRenewalHistory)
        .filter(
            SubscriptionRenewalHistory.subscription_id == subscription.id,
            SubscriptionRenewalHistory.previous_expiry_date == current_expiry,
            SubscriptionRenewalHistory.renewed_to_date == new_expiry_date,
        )
        .first()
    )
    if existing_renewal:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate renewal detected for this subscription period",
        )

    # Mark prior expiry reminders inactive
    (
        db.query(SubscriptionRenewalReminder)
        .filter(
            SubscriptionRenewalReminder.subscription_id == subscription.id,
            SubscriptionRenewalReminder.renewal_date == current_expiry,
        )
        .update({"is_active": False})
    )

    reminder_total = (
        db.query(SubscriptionRenewalReminder)
        .filter(
            SubscriptionRenewalReminder.subscription_id == subscription.id,
            SubscriptionRenewalReminder.renewal_date == current_expiry,
        )
        .count()
    )

    previous_status = subscription.status
    subscription.expiry_date = new_expiry_date
    subscription.status = "ACTIVE"
    subscription.pause_reason = None
    subscription.next_billing_date = current_expiry

    effective_amount = renewal_amount if renewal_amount is not None else (subscription.grand_total or Decimal("0.00"))

    history = SubscriptionRenewalHistory(
        subscription_id=subscription.id,
        previous_expiry_date=current_expiry,
        renewed_to_date=new_expiry_date,
        renewal_amount=effective_amount,
        reminder_count=reminder_total,
        status="RENEWED",
        notes=notes or "Subscription renewed successfully",
    )
    db.add(history)

    # Schedule reminders for the new expiry date
    for offset in REMINDER_DAYS:
        db.add(
            SubscriptionRenewalReminder(
                subscription_id=subscription.id,
                renewal_date=new_expiry_date,
                reminder_days_before=offset,
                reminder_status="PENDING",
                notes=f"Renewal reminder scheduled {offset} days before expiry.",
                is_active=(new_expiry_date - timedelta(days=offset)) >= date.today(),
            )
        )

    record_subscription_history(
        db,
        subscription_id=subscription.id,
        from_status=previous_status,
        to_status="ACTIVE",
        reason=f"Renewed from {current_expiry} to {new_expiry_date}",
        actor=actor,
    )
    log_audit(
        db,
        action="SUBSCRIPTION_RENEW",
        entity_type="subscription",
        entity_id=str(subscription.id),
        details=f"Renewed {subscription.subscription_number} ({current_expiry} -> {new_expiry_date})",
        actor=actor,
    )
    create_notification(
        db,
        title="Subscription Renewed",
        message=f"{subscription.subscription_number} renewed through {new_expiry_date}.",
        notif_type="success",
        entity_type="subscription",
        entity_id=str(subscription.id),
    )

    db.commit()
    db.refresh(history)
    return history
