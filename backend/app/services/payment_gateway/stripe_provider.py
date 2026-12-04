from decimal import Decimal
import hashlib
import hmac
import json
import time
from typing import Dict, List
from fastapi import HTTPException, status
import httpx

from app.core.config import settings
from app.services.payment_gateway.base import (
    GatewayCheckoutResult,
    GatewayVerificationResult,
    GatewayWebhookEvent,
    PaymentGatewayProvider,
)

STRIPE_API_BASE = "https://api.stripe.com/v1"


def _parse_stripe_signature(header: str) -> tuple[int, List[str]]:
    if not header or not header.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing Stripe-Signature header.",
        )
    parts: Dict[str, List[str]] = {}
    for segment in header.split(","):
        if "=" not in segment:
            continue
        key, val = segment.strip().split("=", 1)
        parts.setdefault(key, []).append(val)

    try:
        timestamp = int(parts.get("t", [""])[0])
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Malformed Stripe-Signature timestamp.",
        )

    signatures = parts.get("v1", [])
    if not signatures:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing Stripe-Signature v1 digest.",
        )
    return timestamp, signatures


class StripePaymentProvider(PaymentGatewayProvider):
    """Stripe Checkout & Webhook adapter using direct signed HTTP requests (no card PANs handled)."""

    provider_name = "stripe"
    is_simulated = False

    def __init__(self, secret_key: str, webhook_secret: str) -> None:
        self.secret_key = secret_key.strip()
        self.webhook_secret = webhook_secret.strip()

    def _require_secret_key(self) -> None:
        if not self.secret_key:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Stripe payment gateway is selected but STRIPE_SECRET_KEY is not configured.",
            )

    def create_checkout_session(
        self,
        *,
        invoice_id: str,
        invoice_number: str,
        amount: Decimal,
        currency: str,
        customer_email: str,
        success_url: str,
        cancel_url: str,
    ) -> GatewayCheckoutResult:
        self._require_secret_key()
        unit_amount_cents = int((amount * Decimal("100")).quantize(Decimal("1")))
        if unit_amount_cents <= 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Checkout amount must be greater than zero.",
            )

        form_data = {
            "mode": "payment",
            "customer_email": customer_email,
            "client_reference_id": invoice_id,
            "success_url": success_url,
            "cancel_url": cancel_url,
            "metadata[invoice_id]": invoice_id,
            "metadata[invoice_number]": invoice_number,
            "line_items[0][price_data][currency]": currency.lower(),
            "line_items[0][price_data][unit_amount]": str(unit_amount_cents),
            "line_items[0][price_data][product_data][name]": f"SUBSENSE Invoice {invoice_number}",
            "line_items[0][quantity]": "1",
        }

        try:
            with httpx.Client(timeout=15.0) as client:
                resp = client.post(
                    f"{STRIPE_API_BASE}/checkout/sessions",
                    headers={"Authorization": f"Bearer {self.secret_key}"},
                    data=form_data,
                )
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Unable to reach Stripe API: {type(exc).__name__}",
            )

        if resp.status_code >= 400:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Stripe rejected Checkout Session creation request.",
            )

        payload = resp.json()
        return GatewayCheckoutResult(
            provider=self.provider_name,
            is_simulated=False,
            session_id=payload["id"],
            checkout_url=payload.get("url"),
            status="PENDING",
            amount=amount.quantize(Decimal("0.01")),
            currency=currency.lower(),
        )

    def verify_payment(self, session_id: str) -> GatewayVerificationResult:
        self._require_secret_key()
        try:
            with httpx.Client(timeout=15.0) as client:
                resp = client.get(
                    f"{STRIPE_API_BASE}/checkout/sessions/{session_id}",
                    headers={"Authorization": f"Bearer {self.secret_key}"},
                )
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Unable to reach Stripe verification API: {type(exc).__name__}",
            )

        if resp.status_code == 404:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Stripe session not found")
        if resp.status_code >= 400:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Stripe verification failed.",
            )

        data = resp.json()
        payment_status = str(data.get("payment_status", "")).lower()
        paid = payment_status == "paid"
        amount_total = data.get("amount_total")
        decimal_amount = (
            (Decimal(str(amount_total)) / Decimal("100")).quantize(Decimal("0.01"))
            if amount_total is not None
            else None
        )
        metadata = data.get("metadata") or {}
        invoice_id = metadata.get("invoice_id") or data.get("client_reference_id")
        txn_id = data.get("payment_intent") or data.get("id")

        return GatewayVerificationResult(
            provider=self.provider_name,
            is_simulated=False,
            paid=paid,
            session_id=data["id"],
            provider_transaction_id=str(txn_id) if txn_id else None,
            amount_paid=decimal_amount,
            currency=str(data.get("currency", settings.STRIPE_CURRENCY)).lower(),
            invoice_id=invoice_id,
            status="COMPLETED" if paid else "PENDING",
        )

    def verify_and_parse_webhook(
        self,
        *,
        raw_body: bytes,
        signature_header: str,
        tolerance_seconds: int = 300,
    ) -> GatewayWebhookEvent:
        if not self.webhook_secret:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="STRIPE_WEBHOOK_SECRET is not configured.",
            )

        timestamp, candidate_sigs = _parse_stripe_signature(signature_header)
        now_ts = int(time.time())
        if abs(now_ts - timestamp) > tolerance_seconds:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Stripe webhook timestamp outside allowed tolerance window.",
            )

        signed_payload = f"{timestamp}.{raw_body.decode('utf-8')}".encode("utf-8")
        expected_sig = hmac.new(
            self.webhook_secret.encode("utf-8"),
            signed_payload,
            hashlib.sha256,
        ).hexdigest()

        if not any(hmac.compare_digest(expected_sig, sig) for sig in candidate_sigs):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid Stripe webhook signature.",
            )

        try:
            event = json.loads(raw_body.decode("utf-8"))
        except json.JSONDecodeError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Malformed Stripe webhook JSON payload.",
            )

        event_id = str(event.get("id", ""))
        event_type = str(event.get("type", ""))
        obj = (event.get("data") or {}).get("object") or {}
        metadata = obj.get("metadata") or {}
        invoice_id = metadata.get("invoice_id") or obj.get("client_reference_id")

        if event_type in {"checkout.session.completed", "checkout.session.async_payment_succeeded"}:
            payment_status = str(obj.get("payment_status", "")).lower()
            amount_cents = obj.get("amount_total")
            amount_paid = (
                (Decimal(str(amount_cents)) / Decimal("100")).quantize(Decimal("0.01"))
                if amount_cents is not None
                else None
            )
            txn_id = obj.get("payment_intent") or obj.get("id")
            return GatewayWebhookEvent(
                provider=self.provider_name,
                event_id=event_id,
                event_type=event_type,
                invoice_id=invoice_id,
                provider_order_id=obj.get("id"),
                provider_transaction_id=str(txn_id) if txn_id else None,
                amount_paid=amount_paid,
                status="COMPLETED" if payment_status == "paid" else "IGNORED",
            )

        if event_type in {"payment_intent.payment_failed", "checkout.session.async_payment_failed"}:
            return GatewayWebhookEvent(
                provider=self.provider_name,
                event_id=event_id,
                event_type=event_type,
                invoice_id=invoice_id,
                provider_order_id=obj.get("id"),
                provider_transaction_id=obj.get("payment_intent") or obj.get("id"),
                amount_paid=None,
                status="FAILED",
            )

        return GatewayWebhookEvent(
            provider=self.provider_name,
            event_id=event_id,
            event_type=event_type,
            invoice_id=invoice_id,
            provider_order_id=obj.get("id"),
            provider_transaction_id=None,
            amount_paid=None,
            status="IGNORED",
        )
