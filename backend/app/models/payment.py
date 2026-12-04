import uuid
from sqlalchemy import Column, Date, DateTime, ForeignKey, Numeric, String, Text, func
from sqlalchemy.orm import relationship
from app.db.database import Base, GUID


class Payment(Base):
    __tablename__ = "payments"

    id = Column(GUID, primary_key=True, default=uuid.uuid4)
    payment_number = Column(String(100), unique=True, nullable=False, index=True)
    invoice_id = Column(GUID, ForeignKey("invoices.id", ondelete="CASCADE"), nullable=False, index=True)
    customer_id = Column(GUID, ForeignKey("customers.id", ondelete="SET NULL"), nullable=True, index=True)
    amount = Column(Numeric(12, 2), nullable=False)
    currency = Column(String(10), nullable=False, default="INR", server_default="INR")
    payment_method = Column(
        String(50),
        nullable=False,
    )  # CREDIT_CARD, BANK_TRANSFER, ACH, CHECK, CASH, RAZORPAY, STRIPE
    payment_date = Column(Date, nullable=False)
    status = Column(String(30), nullable=False, default="COMPLETED")  # PENDING, COMPLETED, FAILED, REFUNDED
    provider = Column(String(50), nullable=False, default="demo")  # demo, simulated, razorpay, stripe
    provider_order_id = Column(String(255), unique=True, nullable=True, index=True)
    provider_transaction_id = Column(String(255), unique=True, nullable=True, index=True)
    webhook_event_id = Column(String(255), nullable=True, index=True)
    failure_reason = Column(Text, nullable=True)
    note = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    # Relationships
    invoice = relationship("Invoice", back_populates="payments")
    customer = relationship("Customer")


class PaymentWebhookEvent(Base):
    __tablename__ = "webhook_events"

    id = Column(GUID, primary_key=True, default=uuid.uuid4)
    provider = Column(String(50), nullable=False, index=True)
    event_id = Column(String(255), unique=True, nullable=False, index=True)
    event_type = Column(String(100), nullable=False)
    payload_hash = Column(String(64), nullable=False)
    processing_status = Column(String(40), nullable=False, default="PROCESSED")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
