"""add revoked tokens and payment gateway fields

Revision ID: b4c2d19e8f10
Revises: a97e8bba47b1
Create Date: 2026-12-04 11:35:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

from app.db.database import GUID

revision: str = "b4c2d19e8f10"
down_revision: Union[str, Sequence[str], None] = "a97e8bba47b1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("users", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column("token_version", sa.Integer(), nullable=False, server_default="1")
        )

    op.create_table(
        "revoked_tokens",
        sa.Column("id", GUID(), nullable=False),
        sa.Column("jti", sa.String(length=64), nullable=False),
        sa.Column("user_id", GUID(), nullable=True),
        sa.Column("purpose", sa.String(length=32), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("jti"),
    )
    op.create_index("ix_revoked_tokens_jti", "revoked_tokens", ["jti"], unique=True)
    op.create_index("ix_revoked_tokens_user_id", "revoked_tokens", ["user_id"], unique=False)

    with op.batch_alter_table("payments", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column("status", sa.String(length=30), nullable=False, server_default="COMPLETED")
        )
        batch_op.add_column(
            sa.Column("provider", sa.String(length=50), nullable=False, server_default="simulated")
        )
        batch_op.add_column(
            sa.Column("provider_order_id", sa.String(length=255), nullable=True)
        )
        batch_op.add_column(
            sa.Column("provider_transaction_id", sa.String(length=255), nullable=True)
        )
    op.create_index("ix_payments_provider_order_id", "payments", ["provider_order_id"], unique=False)
    op.create_index(
        "ix_payments_provider_transaction_id",
        "payments",
        ["provider_transaction_id"],
        unique=True,
    )

    op.create_table(
        "webhook_events",
        sa.Column("id", GUID(), nullable=False),
        sa.Column("provider", sa.String(length=50), nullable=False),
        sa.Column("event_id", sa.String(length=255), nullable=False),
        sa.Column("event_type", sa.String(length=100), nullable=False),
        sa.Column("payload_hash", sa.String(length=64), nullable=False),
        sa.Column("processing_status", sa.String(length=40), nullable=False, server_default="PROCESSED"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("event_id"),
    )
    op.create_index("ix_webhook_events_provider", "webhook_events", ["provider"], unique=False)
    op.create_index("ix_webhook_events_event_id", "webhook_events", ["event_id"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_webhook_events_event_id", table_name="webhook_events")
    op.drop_index("ix_webhook_events_provider", table_name="webhook_events")
    op.drop_table("webhook_events")

    op.drop_index("ix_payments_provider_transaction_id", table_name="payments")
    op.drop_index("ix_payments_provider_order_id", table_name="payments")
    with op.batch_alter_table("payments", schema=None) as batch_op:
        batch_op.drop_column("provider_transaction_id")
        batch_op.drop_column("provider_order_id")
        batch_op.drop_column("provider")
        batch_op.drop_column("status")

    op.drop_index("ix_revoked_tokens_user_id", table_name="revoked_tokens")
    op.drop_index("ix_revoked_tokens_jti", table_name="revoked_tokens")
    op.drop_table("revoked_tokens")

    with op.batch_alter_table("users", schema=None) as batch_op:
        batch_op.drop_column("token_version")
