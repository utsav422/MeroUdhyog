"""Prediction product ignores

Revision ID: 0041_prediction_ignores
Revises: 0040_clamp_negative_stock
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0041_prediction_ignores"
down_revision: str | None = "0040_clamp_negative_stock"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "prediction_ignores",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
        sa.Column("customer_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("customers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("product_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("products.id", ondelete="CASCADE"), nullable=False),
        sa.Column("variant_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("product_variants.id", ondelete="SET NULL"), nullable=True),
        sa.Column("ignored_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.UniqueConstraint("tenant_id", "customer_id", "product_id", "variant_id", name="uq_prediction_ignores_scope"),
    )
    op.create_index("ix_prediction_ignores_tenant_id", "prediction_ignores", ["tenant_id"])
    op.create_index("ix_prediction_ignores_customer", "prediction_ignores", ["tenant_id", "customer_id"])


def downgrade() -> None:
    op.drop_index("ix_prediction_ignores_customer", table_name="prediction_ignores")
    op.drop_index("ix_prediction_ignores_tenant_id", table_name="prediction_ignores")
    op.drop_table("prediction_ignores")
