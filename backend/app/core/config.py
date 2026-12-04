import os
from typing import List, Union
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

INSECURE_SECRET_KEYS = {
    "",
    "dev-secret-key-for-subsense-local-development",
    "change_me_to_a_cryptographically_random_secret",
    "change-me",
    "your-secret-key",
    "subsense-secret-key",
    "replace_with_random_secret",
    "secret",
    "changeme",
}


class Settings(BaseSettings):
    APP_NAME: str = "SUBSENSE API"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    API_V1_STR: str = "/api/v1"

    SECRET_KEY: str = "dev-secret-key-for-subsense-local-development"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 24 hours
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    RESET_TOKEN_EXPIRE_MINUTES: int = 15
    INVITE_TOKEN_EXPIRE_HOURS: int = 48

    # Database-backed multi-worker authentication throttling
    AUTH_RATE_LIMIT_ENABLED: bool = True
    AUTH_RATE_LIMIT_LOGIN_MAX: int = 25
    AUTH_RATE_LIMIT_LOGIN_WINDOW_SECONDS: int = 60
    AUTH_RATE_LIMIT_SENSITIVE_MAX: int = 10
    AUTH_RATE_LIMIT_SENSITIVE_WINDOW_SECONDS: int = 300

    DATABASE_URL: str = "sqlite:///./subsense.db"
    DB_POOL_SIZE: int = 10
    DB_MAX_OVERFLOW: int = 20
    DB_POOL_TIMEOUT: int = 30
    DB_POOL_RECYCLE: int = 1800

    # CORS configuration
    CORS_ORIGINS: Union[str, List[str]] = "http://localhost:3000,http://127.0.0.1:3000"
    FRONTEND_URL: str = "http://localhost:3000"

    # Configurable SMTP Email Delivery
    EMAIL_ENABLED: bool = False
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = "noreply@subsense.io"
    SMTP_FROM_NAME: str = "SUBSENSE Billing"
    SMTP_USE_TLS: bool = True
    SMTP_USE_SSL: bool = False

    # Configurable Payment Gateway Abstraction (simulated | stripe)
    PAYMENT_PROVIDER: str = "demo"
    ALLOW_SIMULATED_PAYMENTS: bool = True
    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: str = ""
    RAZORPAY_WEBHOOK_SECRET: str = ""
    RAZORPAY_CURRENCY: str = "INR"
    STRIPE_SECRET_KEY: str = ""
    STRIPE_WEBHOOK_SECRET: str = ""
    STRIPE_CURRENCY: str = "usd"

    # Default Seed
    ADMIN_DEFAULT_EMAIL: str = "admin@subsense.io"
    ADMIN_DEFAULT_PASSWORD: str = "Admin@Subsense123"
    ADMIN_DEFAULT_NAME: str = "System Administrator"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.strip().lower() in {"production", "prod"}

    @property
    def normalized_payment_provider(self) -> str:
        provider = self.PAYMENT_PROVIDER.strip().lower()
        return "demo" if provider == "simulated" else provider

    @property
    def is_demo_mode(self) -> bool:
        return self.normalized_payment_provider == "demo"

    @property
    def simulated_payments_allowed(self) -> bool:
        if self.is_production:
            return False
        return self.ALLOW_SIMULATED_PAYMENTS and self.is_demo_mode

    @model_validator(mode="after")
    def validate_production_security(self) -> "Settings":
        if self.is_production:
            stripped_secret = self.SECRET_KEY.strip()
            if stripped_secret.lower() in INSECURE_SECRET_KEYS or len(stripped_secret) < 32:
                raise ValueError(
                    "Production startup blocked: SECRET_KEY must be set to a cryptographically strong value (>= 32 chars)."
                )
            if self.DEBUG:
                raise ValueError("Production startup blocked: DEBUG must be False in production.")
            if "*" in self.cors_origins_list:
                raise ValueError(
                    "Production startup blocked: CORS_ORIGINS must specify explicit trusted origin(s), not '*'."
                )
            if self.EMAIL_ENABLED and not self.SMTP_HOST.strip():
                raise ValueError(
                    "Production startup blocked: SMTP_HOST is required when EMAIL_ENABLED=True in production."
                )
            if self.PAYMENT_PROVIDER.strip().lower() == "razorpay" and (
                not self.RAZORPAY_KEY_ID.strip()
                or not self.RAZORPAY_KEY_SECRET.strip()
                or not self.RAZORPAY_WEBHOOK_SECRET.strip()
            ):
                raise ValueError(
                    "Production startup blocked: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET are required when PAYMENT_PROVIDER=razorpay."
                )
            if self.PAYMENT_PROVIDER.strip().lower() == "stripe" and (
                not self.STRIPE_SECRET_KEY.strip() or not self.STRIPE_WEBHOOK_SECRET.strip()
            ):
                raise ValueError(
                    "Production startup blocked: STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET are required when PAYMENT_PROVIDER=stripe."
                )
        return self

    @property
    def cors_origins_list(self) -> List[str]:
        if isinstance(self.CORS_ORIGINS, list):
            return self.CORS_ORIGINS
        if isinstance(self.CORS_ORIGINS, str):
            return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]
        return ["*"]


settings = Settings()
