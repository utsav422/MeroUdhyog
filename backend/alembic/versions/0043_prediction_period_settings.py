"""Prediction period settings

Revision ID: 0043_prediction_period_settings
Revises: 0042_documents
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0043_prediction_period_settings"
down_revision: str | None = "0042_documents"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "accounting_settings",
        sa.Column("prediction_period", sa.String(length=20), nullable=False, server_default=sa.text("'all'")),
    )
    op.add_column("accounting_settings", sa.Column("prediction_date_from", sa.Date(), nullable=True))
    op.add_column("accounting_settings", sa.Column("prediction_date_to", sa.Date(), nullable=True))


def downgrade() -> None:
    op.drop_column("accounting_settings", "prediction_date_to")
    op.drop_column("accounting_settings", "prediction_date_from")
    op.drop_column("accounting_settings", "prediction_period")
