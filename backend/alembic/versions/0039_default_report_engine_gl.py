"""Default accounting report engine to GL

Manual expenses and vouchers are posted to the general ledger; GL reports show
them by default. Existing tenants are moved from legacy to gl.

Revision ID: 0039_default_report_engine_gl
Revises: 0038_journal_entry_soft_delete
Create Date: 2026-11-29
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0039_default_report_engine_gl"
down_revision: str | None = "0038_journal_entry_soft_delete"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.alter_column(
        "accounting_settings",
        "report_engine",
        server_default=sa.text("'gl'"),
    )
    op.execute(
        sa.text(
            "UPDATE accounting_settings SET report_engine = 'gl' WHERE report_engine = 'legacy'"
        )
    )


def downgrade() -> None:
    op.alter_column(
        "accounting_settings",
        "report_engine",
        server_default=sa.text("'legacy'"),
    )
