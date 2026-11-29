"""Journal entry soft delete for voucher recovery

Revision ID: 0038_journal_entry_soft_delete
Revises: 0037_suppliers
Create Date: 2026-11-29
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0038_journal_entry_soft_delete"
down_revision: str | None = "0037_suppliers"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "journal_entries",
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "journal_entries",
        sa.Column("deleted_by", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.add_column(
        "journal_entries",
        sa.Column("delete_batch_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_index("ix_journal_entries_deleted_at", "journal_entries", ["deleted_at"])
    op.create_index(
        "ix_journal_entries_delete_batch_id", "journal_entries", ["delete_batch_id"]
    )


def downgrade() -> None:
    op.drop_index("ix_journal_entries_delete_batch_id", table_name="journal_entries")
    op.drop_index("ix_journal_entries_deleted_at", table_name="journal_entries")
    op.drop_column("journal_entries", "delete_batch_id")
    op.drop_column("journal_entries", "deleted_by")
    op.drop_column("journal_entries", "deleted_at")
