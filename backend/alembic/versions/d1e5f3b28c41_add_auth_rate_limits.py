"""add auth rate limits table

Revision ID: d1e5f3b28c41
Revises: c9d4e2a17b30
Create Date: 2026-12-04 13:15:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

from app.db.database import GUID

revision: str = "d1e5f3b28c41"
down_revision: Union[str, Sequence[str], None] = "c9d4e2a17b30"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "auth_rate_limits",
        sa.Column("id", GUID(), nullable=False),
        sa.Column("bucket_key", sa.String(length=255), nullable=False),
        sa.Column("attempt_count", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("window_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("bucket_key"),
    )
    op.create_index("ix_auth_rate_limits_bucket_key", "auth_rate_limits", ["bucket_key"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_auth_rate_limits_bucket_key", table_name="auth_rate_limits")
    op.drop_table("auth_rate_limits")
