import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Optional
from pydantic import BaseModel, Field


class PaymentCreate(BaseModel):
    invoice_id: Optional[uuid.UUID] = None
    amount: Decimal = Field(gt=Decimal("0.00"))
    payment_method: str = Field(default="CREDIT_CARD")
    payment_date: Optional[date] = None
    date: Optional[date] = None
    note: Optional[str] = None

    def get_payment_date(self) -> date:
        return self.payment_date or self.date or date.today()


class PaymentResponse(BaseModel):
    id: uuid.UUID
    payment_number: str
    invoice_id: uuid.UUID
    amount: Decimal
    payment_method: str
    payment_date: date
    status: str = "COMPLETED"
    provider: str = "simulated"
    provider_order_id: Optional[str] = None
    provider_transaction_id: Optional[str] = None
    note: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class CheckoutSessionCreateRequest(BaseModel):
    invoice_id: uuid.UUID
    success_url: Optional[str] = None
    cancel_url: Optional[str] = None


class CheckoutSessionResponse(BaseModel):
    provider: str
    is_simulated: bool
    session_id: str
    checkout_url: Optional[str] = None
    status: str
    amount: Decimal
    currency: str
    invoice_id: uuid.UUID


class VerifyPaymentRequest(BaseModel):
    invoice_id: uuid.UUID
    session_id: str


class ProviderStatusResponse(BaseModel):
    active_provider: str
    is_simulated_mode: bool
    stripe_configured: bool
    simulated_allowed: bool
