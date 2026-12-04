from fastapi import HTTPException, status

from app.core.config import settings
from app.services.payment_gateway.base import PaymentGatewayProvider
from app.services.payment_gateway.razorpay_provider import RazorpayPaymentProvider
from app.services.payment_gateway.simulated_provider import SimulatedPaymentProvider
from app.services.payment_gateway.stripe_provider import StripePaymentProvider


def get_payment_provider(provider_override: str | None = None) -> PaymentGatewayProvider:
    name = (provider_override or settings.PAYMENT_PROVIDER).strip().lower()
    if name == "razorpay":
        return RazorpayPaymentProvider(
            key_id=settings.RAZORPAY_KEY_ID,
            key_secret=settings.RAZORPAY_KEY_SECRET,
            webhook_secret=settings.RAZORPAY_WEBHOOK_SECRET,
        )
    if name == "stripe":
        return StripePaymentProvider(
            secret_key=settings.STRIPE_SECRET_KEY,
            webhook_secret=settings.STRIPE_WEBHOOK_SECRET,
        )
    if name in ("demo", "simulated"):
        return SimulatedPaymentProvider()
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=f"Unsupported payment provider '{name}'.",
    )
