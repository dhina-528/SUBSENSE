from dataclasses import dataclass
from email.message import EmailMessage
import logging
import smtplib
from typing import Optional
from urllib.parse import urlencode

from app.core.config import settings

logger = logging.getLogger("subsense.email")


@dataclass
class EmailDeliveryResult:
    sent: bool
    mode: str  # "smtp", "disabled", "misconfigured", "error"
    recipient: str
    subject: str
    error: Optional[str] = None


def is_smtp_configured() -> bool:
    return bool(settings.EMAIL_ENABLED and settings.SMTP_HOST.strip() and settings.SMTP_FROM_EMAIL.strip())


def dispatch_email(
    to_email: str,
    subject: str,
    text_body: str,
    html_body: Optional[str] = None,
) -> EmailDeliveryResult:
    """
    Send an email over configurable SMTP (STARTTLS or SMTP_SSL).
    Never logs credentials, passwords, or reset tokens.
    """
    recipient = to_email.strip()
    if not settings.EMAIL_ENABLED:
        return EmailDeliveryResult(
            sent=False,
            mode="disabled",
            recipient=recipient,
            subject=subject,
        )

    if not settings.SMTP_HOST.strip():
        logger.warning("SMTP dispatch skipped: EMAIL_ENABLED=True but SMTP_HOST is empty.")
        return EmailDeliveryResult(
            sent=False,
            mode="misconfigured",
            recipient=recipient,
            subject=subject,
            error="SMTP_HOST is not configured",
        )

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = f"{settings.SMTP_FROM_NAME} <{settings.SMTP_FROM_EMAIL}>"
    msg["To"] = recipient
    msg.set_content(text_body)
    if html_body:
        msg.add_alternative(html_body, subtype="html")

    try:
        if settings.SMTP_USE_SSL:
            with smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as client:
                if settings.SMTP_USERNAME and settings.SMTP_PASSWORD:
                    client.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
                client.send_message(msg)
        else:
            with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as client:
                client.ehlo()
                if settings.SMTP_USE_TLS:
                    client.starttls()
                    client.ehlo()
                if settings.SMTP_USERNAME and settings.SMTP_PASSWORD:
                    client.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
                client.send_message(msg)

        logger.info("Email delivered to %s (%s)", recipient, subject)
        return EmailDeliveryResult(
            sent=True,
            mode="smtp",
            recipient=recipient,
            subject=subject,
        )
    except (smtplib.SMTPException, OSError) as exc:
        logger.error("SMTP delivery failed for %s (%s): %s", recipient, subject, type(exc).__name__)
        return EmailDeliveryResult(
            sent=False,
            mode="error",
            recipient=recipient,
            subject=subject,
            error=type(exc).__name__,
        )


def send_password_reset_email(to_email: str, user_name: str, reset_token: str) -> EmailDeliveryResult:
    base = settings.FRONTEND_URL.rstrip("/")
    query = urlencode({"mode": "reset", "email": to_email, "token": reset_token})
    reset_url = f"{base}/login?{query}"
    subject = "SUBSENSE Password Reset Request"
    text_body = (
        f"Hello {user_name},\n\n"
        f"We received a request to reset your SUBSENSE account password.\n"
        f"Use the link below within {settings.RESET_TOKEN_EXPIRE_MINUTES} minutes:\n"
        f"{reset_url}\n\n"
        f"If you did not request a reset, you can safely ignore this email."
    )
    html_body = (
        f"<p>Hello {user_name},</p>"
        f"<p>Use the link below within <strong>{settings.RESET_TOKEN_EXPIRE_MINUTES} minutes</strong> to reset your SUBSENSE password:</p>"
        f"<p><a href=\"{reset_url}\">Reset SUBSENSE Password</a></p>"
        f"<p>If you did not request this, ignore this email.</p>"
    )
    return dispatch_email(to_email, subject, text_body, html_body)


def send_renewal_reminder_email(
    to_email: str,
    customer_name: str,
    subscription_number: str,
    renewal_date: str,
    days_before: int,
) -> EmailDeliveryResult:
    subject = f"SUBSENSE Renewal Notice: {subscription_number} ({days_before}d remaining)"
    text_body = (
        f"Hello {customer_name},\n\n"
        f"Your subscription {subscription_number} is scheduled for renewal/expiry on {renewal_date} "
        f"({days_before} day(s) remaining).\n"
        f"Sign in to review or manage your subscription: {settings.FRONTEND_URL.rstrip('/')}/subscriptions\n"
    )
    return dispatch_email(to_email, subject, text_body)


def send_invoice_notification_email(
    to_email: str,
    customer_name: str,
    invoice_number: str,
    total_amount: str,
    due_date: str,
    event: str = "CONFIRMED",
    currency: str = "USD",
) -> EmailDeliveryResult:
    normalized_currency = (currency or "USD").strip().upper()
    formatted_amount = f"${total_amount}" if normalized_currency == "USD" else f"{normalized_currency} {total_amount}"
    subject = f"SUBSENSE Invoice {invoice_number} — {event}"
    text_body = (
        f"Hello {customer_name},\n\n"
        f"Invoice {invoice_number} status update: {event}.\n"
        f"Amount: {formatted_amount} | Due Date: {due_date}\n"
        f"View & settle invoice: {settings.FRONTEND_URL.rstrip('/')}/invoices\n"
    )
    return dispatch_email(to_email, subject, text_body)


def send_account_notification_email(to_email: str, user_name: str, role: str) -> EmailDeliveryResult:
    subject = "Welcome to SUBSENSE"
    text_body = (
        f"Hello {user_name},\n\n"
        f"Your SUBSENSE account has been created with role {role}.\n"
        f"Sign in at: {settings.FRONTEND_URL.rstrip('/')}/login\n"
    )
    return dispatch_email(to_email, subject, text_body)


def send_customer_invitation_email(
    to_email: str,
    contact_name: str,
    company_name: str,
    invite_token: str,
) -> EmailDeliveryResult:
    base = settings.FRONTEND_URL.rstrip("/")
    query = urlencode({"mode": "register", "email": to_email, "invite_token": invite_token})
    invite_url = f"{base}/login?{query}"
    subject = f"SUBSENSE Customer Portal Invitation — {company_name}"
    text_body = (
        f"Hello {contact_name},\n\n"
        f"You have been invited to access the SUBSENSE customer portal for {company_name}.\n"
        f"Complete registration within {settings.INVITE_TOKEN_EXPIRE_HOURS} hours using this link:\n"
        f"{invite_url}\n"
    )
    return dispatch_email(to_email, subject, text_body)
