from decimal import Decimal
import uuid
from fastapi import HTTPException, status

from app.core.config import settings
from app.services.payment_gateway.base import (
    GatewayCheckoutResult,
    GatewayVerificationResult,
    GatewayWebhookEvent,
    PaymentGatewayProvider,
)


class SimulatedPaymentProvider(PaymentGatewayProvider):
    """
    Development/Demo-only simulated payment provider.
    Refused in production so demo settlements can never impersonate live gateway payments.
    """

    provider_name = "simulated"
    is_simulated = True

    def _ensure_allowed(self) -> None:
        if not settings.simulated_payments_allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Simulated payments are disabled when running in production or when an external gateway is active.",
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
        self._ensure_allowed()
        session_id = f"sim_sess_{uuid.uuid4().hex[:20]}"
        return GatewayCheckoutResult(
            provider=self.provider_name,
            is_simulated=True,
            session_id=session_id,
            checkout_url=None,
            status="REQUIRES_SIMULATED_CONFIRMATION",
            amount=amount.quantize(Decimal("0.01")),
            currency=currency.lower(),
        )

    def verify_payment(self, session_id: str) -> GatewayVerificationResult:
        self._ensure_allowed()
        if not session_id.startswith("sim_sess_"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid simulated session identifier.",
            )
        return GatewayVerificationResult(
            provider=self.provider_name,
            is_simulated=True,
            paid=True,
            session_id=session_id,
            provider_transaction_id=f"sim_txn_{session_id[len('sim_sess_'):]}",
            amount_paid=None,
            currency=settings.STRIPE_CURRENCY.lower(),
            invoice_id=None,
            status="COMPLETED",
        )

    def verify_and_parse_webhook(
        self,
        *,
        raw_body: bytes,
        signature_header: str,
    ) -> GatewayWebhookEvent:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Webhook processing is not applicable to the simulated development provider.",
        )
