import os
from typing import List, Union
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

INSECURE_SECRET_KEYS = {
    "",
    "dev-secret-key-for-subsense-local-development",
    "CHANGE_ME_TO_A_CRYPTOGRAPHICALLY_RANDOM_SECRET",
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

    DATABASE_URL: str = "sqlite:///./subsense.db"

    # CORS configuration
    CORS_ORIGINS: Union[str, List[str]] = "http://localhost:3000,http://127.0.0.1:3000"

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

    @model_validator(mode="after")
    def validate_production_security(self) -> "Settings":
        env = self.ENVIRONMENT.strip().lower()
        if env in {"production", "prod"}:
            if self.SECRET_KEY.strip() in INSECURE_SECRET_KEYS or len(self.SECRET_KEY.strip()) < 32:
                raise ValueError(
                    "Production startup blocked: SECRET_KEY must be set to a cryptographically strong value (>= 32 chars)."
                )
            if self.DEBUG:
                raise ValueError("Production startup blocked: DEBUG must be False in production.")
        return self

    @property
    def cors_origins_list(self) -> List[str]:
        if isinstance(self.CORS_ORIGINS, list):
            return self.CORS_ORIGINS
        if isinstance(self.CORS_ORIGINS, str):
            return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]
        return ["*"]


settings = Settings()
