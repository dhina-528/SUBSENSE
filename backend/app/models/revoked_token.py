import uuid
from sqlalchemy import Column, DateTime, ForeignKey, String, func
from app.db.database import Base, GUID


class RevokedToken(Base):
    __tablename__ = "revoked_tokens"

    id = Column(GUID, primary_key=True, default=uuid.uuid4)
    jti = Column(String(64), unique=True, nullable=False, index=True)
    user_id = Column(GUID, ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    purpose = Column(String(32), nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    revoked_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
