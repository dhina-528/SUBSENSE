from abc import ABC, abstractmethod
from dataclasses import dataclass
from decimal import Decimal
from typing import Optional


@dataclass
class GatewayCheckoutResult:
    provider: str
    is_simulated: bool
    session_id: str
    checkout_url: Optional[str]
    status: str
    amount: Decimal
    currency: str


@dataclass
class GatewayVerificationResult:
    provider: str
    is_simulated: bool
    paid: bool
    session_id: str
    provider_transaction_id: Optional[str]
    amount_paid: Optional[Decimal]
    currency: str
    invoice_id: Optional[str]
    status: str


@dataclass
class GatewayWebhookEvent:
    provider: str
    event_id: str
    event_type: str
    invoice_id: Optional[str]
    provider_order_id: Optional[str]
    provider_transaction_id: Optional[str]
    amount_paid: Optional[Decimal]
    status: str  # "COMPLETED" | "FAILED" | "IGNORED"
    currency: Optional[str] = None
    failure_reason: Optional[str] = None


class PaymentGatewayProvider(ABC):
    provider_name: str
    is_simulated: bool

    @abstractmethod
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
        """Create an external or simulated checkout order/session without handling raw card PANs."""

    @abstractmethod
    def verify_payment(self, session_id: str) -> GatewayVerificationResult:
        """Verify payment status server-side directly with the gateway."""

    @abstractmethod
    def verify_and_parse_webhook(
        self,
        *,
        raw_body: bytes,
        signature_header: str,
    ) -> GatewayWebhookEvent:
        """Cryptographically verify webhook signature and normalize event payload."""
