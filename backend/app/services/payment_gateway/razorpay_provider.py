from decimal import Decimal
import hashlib
import hmac
import json
import logging
from typing import Any, Optional

import httpx
from fastapi import HTTPException, status

from app.core.config import settings
from app.services.payment_gateway.base import (
    GatewayCheckoutResult,
    GatewayVerificationResult,
    GatewayWebhookEvent,
    PaymentGatewayProvider,
)

logger = logging.getLogger(__name__)

RAZORPAY_API_BASE = "https://api.razorpay.com/v1"


def inr_to_paise(amount: Decimal) -> int:
    normalized = amount.quantize(Decimal("0.01"))
    paise = int((normalized * Decimal("100")).quantize(Decimal("1")))
    if paise <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Payable amount must be greater than zero INR.",
        )
    return paise


def paise_to_inr(paise: int | str) -> Decimal:
    return (Decimal(str(paise)) / Decimal("100")).quantize(Decimal("0.01"))


class RazorpayPaymentProvider(PaymentGatewayProvider):
    """
    Razorpay Payment Gateway adapter supporting Orders API, Checkout HMAC verification,
    server-side Payment verification, and signed X-Razorpay-Signature webhooks.
    """

    provider_name = "razorpay"
    is_simulated = False

    def __init__(self, key_id: str, key_secret: str, webhook_secret: str = "") -> None:
        self.key_id = key_id.strip()
        self.key_secret = key_secret.strip()
        self.webhook_secret = webhook_secret.strip()

    def _ensure_api_keys(self) -> None:
        if not self.key_id or not self.key_secret:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Razorpay API credentials are not configured on the server.",
            )

    def _ensure_webhook_secret(self) -> None:
        if not self.webhook_secret:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="RAZORPAY_WEBHOOK_SECRET is not configured on the server.",
            )

    def create_order(
        self,
        *,
        invoice_id: str,
        invoice_number: str,
        amount: Decimal,
        currency: str = "INR",
        customer_email: str = "",
        customer_id: str = "",
    ) -> dict[str, Any]:
        self._ensure_api_keys()
        normalized_currency = (currency or settings.RAZORPAY_CURRENCY or "INR").strip().upper()
        if normalized_currency != "INR":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported Razorpay currency '{normalized_currency}'. Only INR is supported.",
            )

        amount_paise = inr_to_paise(amount)
        payload = {
            "amount": amount_paise,
            "currency": "INR",
            "receipt": (invoice_number or invoice_id)[:40],
            "notes": {
                "invoice_id": invoice_id,
                "invoice_number": invoice_number,
                "customer_id": customer_id,
                "customer_email": customer_email,
            },
        }

        try:
            with httpx.Client(timeout=15.0) as client:
                response = client.post(
                    f"{RAZORPAY_API_BASE}/orders",
                    auth=(self.key_id, self.key_secret),
                    json=payload,
                )
        except httpx.HTTPError as exc:
            logger.warning("Razorpay order creation transport failure: %s", type(exc).__name__)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Unable to reach Razorpay payment gateway. Please retry shortly.",
            ) from exc

        if response.status_code not in (200, 201):
            logger.warning("Razorpay order creation returned HTTP %s", response.status_code)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Razorpay rejected order creation. Verify test credentials and currency configuration.",
            )

        order = response.json()
        order_id = str(order.get("id") or "").strip()
        if not order_id:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Razorpay returned an invalid order payload.",
            )

        returned_currency = str(order.get("currency") or "INR").upper()
        returned_amount = int(order.get("amount") or 0)
        if returned_currency != "INR" or returned_amount != amount_paise:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Razorpay order response mismatched server invoice amount or currency.",
            )

        return order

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
        order = self.create_order(
            invoice_id=invoice_id,
            invoice_number=invoice_number,
            amount=amount,
            currency=currency or settings.RAZORPAY_CURRENCY or "INR",
            customer_email=customer_email,
        )
        return GatewayCheckoutResult(
            provider=self.provider_name,
            is_simulated=False,
            session_id=order["id"],
            checkout_url=None,
            status="CREATED",
            amount=amount.quantize(Decimal("0.01")),
            currency="INR",
        )

    def verify_checkout_signature(
        self,
        *,
        razorpay_order_id: str,
        razorpay_payment_id: str,
        razorpay_signature: str,
    ) -> bool:
        self._ensure_api_keys()
        if not razorpay_order_id or not razorpay_payment_id or not razorpay_signature:
            return False
        message = f"{razorpay_order_id.strip()}|{razorpay_payment_id.strip()}".encode("utf-8")
        expected_signature = hmac.new(
            self.key_secret.encode("utf-8"),
            message,
            hashlib.sha256,
        ).hexdigest()
        return hmac.compare_digest(expected_signature, razorpay_signature.strip())

    def fetch_payment(self, razorpay_payment_id: str) -> dict[str, Any]:
        self._ensure_api_keys()
        try:
            with httpx.Client(timeout=15.0) as client:
                response = client.get(
                    f"{RAZORPAY_API_BASE}/payments/{razorpay_payment_id.strip()}",
                    auth=(self.key_id, self.key_secret),
                )
        except httpx.HTTPError as exc:
            logger.warning("Razorpay payment fetch transport failure: %s", type(exc).__name__)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Unable to verify payment status with Razorpay.",
            ) from exc

        if response.status_code != 200:
            logger.warning("Razorpay payment fetch returned HTTP %s", response.status_code)
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unable to retrieve verified Razorpay payment record.",
            )
        return response.json()

    def verify_payment(self, session_id: str) -> GatewayVerificationResult:
        self._ensure_api_keys()
        try:
            with httpx.Client(timeout=15.0) as client:
                response = client.get(
                    f"{RAZORPAY_API_BASE}/orders/{session_id.strip()}/payments",
                    auth=(self.key_id, self.key_secret),
                )
        except httpx.HTTPError as exc:
            logger.warning("Razorpay order payments fetch failure: %s", type(exc).__name__)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Unable to verify Razorpay order payment status.",
            ) from exc

        if response.status_code != 200:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unable to verify Razorpay order.",
            )

        items = response.json().get("items", [])
        captured = next((item for item in items if item.get("status") == "captured"), None)
        if not captured:
            return GatewayVerificationResult(
                provider=self.provider_name,
                is_simulated=False,
                paid=False,
                session_id=session_id,
                provider_transaction_id=None,
                amount_paid=None,
                currency="INR",
                invoice_id=None,
                status="PENDING",
            )

        notes = captured.get("notes") if isinstance(captured.get("notes"), dict) else {}
        return GatewayVerificationResult(
            provider=self.provider_name,
            is_simulated=False,
            paid=True,
            session_id=session_id,
            provider_transaction_id=captured.get("id"),
            amount_paid=paise_to_inr(captured["amount"]) if captured.get("amount") is not None else None,
            currency=str(captured.get("currency") or "INR").upper(),
            invoice_id=notes.get("invoice_id"),
            status="COMPLETED",
        )

    def verify_and_parse_webhook(
        self,
        *,
        raw_body: bytes,
        signature_header: str,
        event_id_header: Optional[str] = None,
    ) -> GatewayWebhookEvent:
        self._ensure_webhook_secret()
        sig = (signature_header or "").strip()
        if not sig:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Missing X-Razorpay-Signature header.",
            )

        expected_sig = hmac.new(
            self.webhook_secret.encode("utf-8"),
            raw_body,
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(expected_sig, sig):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid Razorpay webhook signature.",
            )

        try:
            payload = json.loads(raw_body.decode("utf-8"))
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Malformed Razorpay webhook JSON payload.",
            ) from exc

        event_type = str(payload.get("event") or "").strip()
        event_payload = payload.get("payload") or {}
        payment_entity = (event_payload.get("payment") or {}).get("entity") or {}
        order_entity = (event_payload.get("order") or {}).get("entity") or {}

        raw_notes = payment_entity.get("notes") or order_entity.get("notes") or {}
        notes = raw_notes if isinstance(raw_notes, dict) else {}

        provider_order_id = payment_entity.get("order_id") or order_entity.get("id")
        provider_transaction_id = payment_entity.get("id")
        invoice_id = notes.get("invoice_id")
        currency = str(payment_entity.get("currency") or order_entity.get("currency") or "").upper() or None

        raw_amount = payment_entity.get("amount")
        if raw_amount is None:
            raw_amount = order_entity.get("amount_paid")
        if raw_amount is None:
            raw_amount = order_entity.get("amount")
        amount_paid = paise_to_inr(raw_amount) if raw_amount is not None else None

        failure_reason = (
            payment_entity.get("error_description")
            or payment_entity.get("error_reason")
            or payment_entity.get("error_code")
        )

        event_id = (
            (event_id_header or "").strip()
            or str(payload.get("id") or "").strip()
            or f"rzp:{event_type}:{provider_transaction_id or provider_order_id or hashlib.sha256(raw_body).hexdigest()[:16]}"
        )

        if event_type == "payment.captured":
            pay_status = str(payment_entity.get("status") or "captured").lower()
            normalized_status = "COMPLETED" if pay_status == "captured" else "IGNORED"
        elif event_type == "order.paid":
            order_status = str(order_entity.get("status") or "paid").lower()
            normalized_status = "COMPLETED" if order_status == "paid" else "IGNORED"
        elif event_type == "payment.failed":
            normalized_status = "FAILED"
        else:
            normalized_status = "IGNORED"

        return GatewayWebhookEvent(
            provider=self.provider_name,
            event_id=event_id,
            event_type=event_type,
            invoice_id=str(invoice_id) if invoice_id else None,
            provider_order_id=str(provider_order_id) if provider_order_id else None,
            provider_transaction_id=str(provider_transaction_id) if provider_transaction_id else None,
            amount_paid=amount_paid,
            status=normalized_status,
            currency=currency,
            failure_reason=str(failure_reason) if failure_reason else None,
        )
