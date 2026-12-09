"""Clamp negative product stock

Negative stock should never exist. Clamp any existing negative variant stock to
zero so the non-negative invariant can be enforced.

Revision ID: 0040_clamp_negative_stock
Revises: 0039_default_report_engine_gl
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0040_clamp_negative_stock"
down_revision: str | None = "0039_default_report_engine_gl"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(sa.text("UPDATE product_variants SET stock_quantity = 0 WHERE stock_quantity < 0"))
    op.create_check_constraint(
        "ck_product_variants_stock_quantity_non_negative",
        "product_variants",
        "stock_quantity >= 0",
    )


def downgrade() -> None:
    op.drop_constraint(
        "ck_product_variants_stock_quantity_non_negative",
        "product_variants",
        type_="check",
    )
