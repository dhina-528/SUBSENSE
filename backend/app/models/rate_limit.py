import uuid
from sqlalchemy import Column, DateTime, Integer, String, func
from app.db.database import Base, GUID


class AuthRateLimit(Base):
    __tablename__ = "auth_rate_limits"

    id = Column(GUID, primary_key=True, default=uuid.uuid4)
    bucket_key = Column(String(255), unique=True, nullable=False, index=True)
    attempt_count = Column(Integer, default=1, nullable=False)
    window_start = Column(DateTime(timezone=True), nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)
