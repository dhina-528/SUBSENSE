"""add razorpay payment fields

Revision ID: c9d4e2a17b30
Revises: b4c2d19e8f10
Create Date: 2026-12-04 11:55:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

from app.db.database import GUID

revision: str = "c9d4e2a17b30"
down_revision: Union[str, Sequence[str], None] = "b4c2d19e8f10"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_index("ix_payments_provider_order_id", table_name="payments")

    with op.batch_alter_table("payments", schema=None) as batch_op:
        batch_op.add_column(sa.Column("customer_id", GUID(), nullable=True))
        batch_op.add_column(sa.Column("currency", sa.String(length=10), nullable=False, server_default="INR"))
        batch_op.add_column(sa.Column("webhook_event_id", sa.String(length=255), nullable=True))
        batch_op.add_column(sa.Column("failure_reason", sa.Text(), nullable=True))
        batch_op.add_column(
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)
        )
        batch_op.create_foreign_key(
            "fk_payments_customer_id",
            "customers",
            ["customer_id"],
            ["id"],
            ondelete="SET NULL",
        )

    op.create_index("ix_payments_customer_id", "payments", ["customer_id"], unique=False)
    op.create_index("ix_payments_webhook_event_id", "payments", ["webhook_event_id"], unique=False)
    op.create_index("ix_payments_provider_order_id", "payments", ["provider_order_id"], unique=True)

    op.execute(
        "UPDATE payments SET customer_id = (SELECT invoices.customer_id FROM invoices WHERE invoices.id = payments.invoice_id) WHERE customer_id IS NULL"
    )


def downgrade() -> None:
    op.drop_index("ix_payments_provider_order_id", table_name="payments")
    op.drop_index("ix_payments_webhook_event_id", table_name="payments")
    op.drop_index("ix_payments_customer_id", table_name="payments")

    with op.batch_alter_table("payments", schema=None) as batch_op:
        batch_op.drop_constraint("fk_payments_customer_id", type_="foreignkey")
        batch_op.drop_column("updated_at")
        batch_op.drop_column("failure_reason")
        batch_op.drop_column("webhook_event_id")
        batch_op.drop_column("currency")
        batch_op.drop_column("customer_id")

    op.create_index("ix_payments_provider_order_id", "payments", ["provider_order_id"], unique=False)
