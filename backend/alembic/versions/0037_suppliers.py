"""Supplier catalog, bills, payments and payables ledger

Revision ID: 0037_suppliers
Revises: 0036_recovery_soft_delete
Create Date: 2026-11-29
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0037_suppliers"
down_revision: str | None = "0036_recovery_soft_delete"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UUID = postgresql.UUID(as_uuid=True)


def _soft_delete_columns() -> list[sa.Column]:
    return [
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_by", UUID, nullable=True),
        sa.Column("delete_batch_id", UUID, nullable=True),
    ]


def upgrade() -> None:
    op.create_table(
        "suppliers",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("tenant_id", UUID, sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=True),
        sa.Column("contact_number", sa.String(length=50), nullable=True),
        sa.Column("phone", sa.String(length=50), nullable=True),
        sa.Column("pan_no", sa.String(length=50), nullable=True),
        sa.Column("vat_no", sa.String(length=50), nullable=True),
        sa.Column("company", sa.String(length=200), nullable=True),
        sa.Column("address", sa.Text(), nullable=True),
        sa.Column("city", sa.String(length=120), nullable=True),
        sa.Column("payment_terms_days", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("credit_limit", sa.Numeric(14, 2), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        *_soft_delete_columns(),
    )
    op.create_index("ix_suppliers_id", "suppliers", ["id"])
    op.create_index("ix_suppliers_tenant_id", "suppliers", ["tenant_id"])
    op.create_index("ix_suppliers_tenant_name", "suppliers", ["tenant_id", "name"])
    op.create_index("ix_suppliers_deleted_at", "suppliers", ["deleted_at"])
    op.create_index("ix_suppliers_delete_batch_id", "suppliers", ["delete_batch_id"])
    op.create_index(
        "uq_suppliers_tenant_email",
        "suppliers",
        ["tenant_id", "email"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )
    op.create_index(
        "uq_suppliers_tenant_pan_no",
        "suppliers",
        ["tenant_id", "pan_no"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )
    op.create_index(
        "uq_suppliers_tenant_vat_no",
        "suppliers",
        ["tenant_id", "vat_no"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )

    op.create_table(
        "supplier_items",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("tenant_id", UUID, sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
        sa.Column("supplier_id", UUID, sa.ForeignKey("suppliers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("variant_id", UUID, sa.ForeignKey("product_variants.id", ondelete="SET NULL"), nullable=True),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("sku", sa.String(length=100), nullable=True),
        sa.Column("unit", sa.String(length=50), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        *_soft_delete_columns(),
    )
    op.create_index("ix_supplier_items_id", "supplier_items", ["id"])
    op.create_index("ix_supplier_items_tenant_id", "supplier_items", ["tenant_id"])
    op.create_index("ix_supplier_items_tenant_supplier", "supplier_items", ["tenant_id", "supplier_id"])
    op.create_index("ix_supplier_items_deleted_at", "supplier_items", ["deleted_at"])
    op.create_index("ix_supplier_items_delete_batch_id", "supplier_items", ["delete_batch_id"])
    op.create_index(
        "uq_supplier_items_tenant_supplier_sku",
        "supplier_items",
        ["tenant_id", "supplier_id", "sku"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )

    op.create_table(
        "supplier_item_prices",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("tenant_id", UUID, sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
        sa.Column("supplier_id", UUID, sa.ForeignKey("suppliers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("item_id", UUID, sa.ForeignKey("supplier_items.id", ondelete="CASCADE"), nullable=False),
        sa.Column("price", sa.Numeric(14, 2), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False, server_default="NPR"),
        sa.Column("effective_from", sa.DateTime(timezone=True), nullable=False),
        sa.Column("effective_to", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("created_by", UUID, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_supplier_item_prices_id", "supplier_item_prices", ["id"])
    op.create_index("ix_supplier_item_prices_tenant_id", "supplier_item_prices", ["tenant_id"])
    op.create_index("ix_supplier_item_prices_tenant_item", "supplier_item_prices", ["tenant_id", "item_id"])
    op.create_index("ix_supplier_item_prices_item_effective", "supplier_item_prices", ["item_id", "effective_from"])

    op.create_table(
        "supplier_bills",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("tenant_id", UUID, sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
        sa.Column("supplier_id", UUID, sa.ForeignKey("suppliers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("bill_number", sa.String(length=60), nullable=False),
        sa.Column("bill_type", sa.String(length=20), nullable=False, server_default="purchase"),
        sa.Column("bill_date", sa.DateTime(timezone=True), nullable=False),
        sa.Column("due_date", sa.DateTime(timezone=True), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("currency", sa.String(length=3), nullable=False, server_default="NPR"),
        sa.Column("subtotal", sa.Numeric(14, 2), nullable=False, server_default="0"),
        sa.Column("tax_amount", sa.Numeric(14, 2), nullable=False, server_default="0"),
        sa.Column("tds_amount", sa.Numeric(14, 2), nullable=False, server_default="0"),
        sa.Column("total_amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("amount_paid", sa.Numeric(14, 2), nullable=False, server_default="0"),
        sa.Column("payment_status", sa.String(length=20), nullable=False, server_default="unpaid"),
        sa.Column("external_id", sa.String(length=100), nullable=True),
        sa.Column("created_by", UUID, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        *_soft_delete_columns(),
    )
    op.create_index("ix_supplier_bills_id", "supplier_bills", ["id"])
    op.create_index("ix_supplier_bills_tenant_id", "supplier_bills", ["tenant_id"])
    op.create_index("ix_supplier_bills_tenant_supplier", "supplier_bills", ["tenant_id", "supplier_id"])
    op.create_index("ix_supplier_bills_tenant_date", "supplier_bills", ["tenant_id", "bill_date"])
    op.create_index("ix_supplier_bills_deleted_at", "supplier_bills", ["deleted_at"])
    op.create_index("ix_supplier_bills_delete_batch_id", "supplier_bills", ["delete_batch_id"])
    op.create_index(
        "uq_supplier_bills_tenant_number",
        "supplier_bills",
        ["tenant_id", "bill_number"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )

    op.create_table(
        "supplier_bill_lines",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("tenant_id", UUID, sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
        sa.Column("bill_id", UUID, sa.ForeignKey("supplier_bills.id", ondelete="CASCADE"), nullable=False),
        sa.Column("item_id", UUID, sa.ForeignKey("supplier_items.id", ondelete="SET NULL"), nullable=True),
        sa.Column("variant_id", UUID, sa.ForeignKey("product_variants.id", ondelete="SET NULL"), nullable=True),
        sa.Column("description", sa.String(length=300), nullable=False),
        sa.Column("quantity", sa.Numeric(14, 3), nullable=False, server_default="1"),
        sa.Column("unit", sa.String(length=50), nullable=True),
        sa.Column("unit_price", sa.Numeric(14, 2), nullable=False),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("receive_stock", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("price_id", UUID, sa.ForeignKey("supplier_item_prices.id", ondelete="SET NULL"), nullable=True),
    )
    op.create_index("ix_supplier_bill_lines_id", "supplier_bill_lines", ["id"])
    op.create_index("ix_supplier_bill_lines_tenant_id", "supplier_bill_lines", ["tenant_id"])
    op.create_index("ix_supplier_bill_lines_bill_id", "supplier_bill_lines", ["bill_id"])

    op.create_table(
        "supplier_payments",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("tenant_id", UUID, sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
        sa.Column("supplier_id", UUID, sa.ForeignKey("suppliers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("method", sa.String(length=20), nullable=False),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reference_no", sa.String(length=40), nullable=True),
        sa.Column("payment_number", sa.String(length=40), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("paid_by", UUID, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="active"),
        sa.Column("voided_by", UUID, nullable=True),
        sa.Column("voided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("void_reason", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        *_soft_delete_columns(),
    )
    op.create_index("ix_supplier_payments_id", "supplier_payments", ["id"])
    op.create_index("ix_supplier_payments_tenant_id", "supplier_payments", ["tenant_id"])
    op.create_index("ix_supplier_payments_tenant_supplier", "supplier_payments", ["tenant_id", "supplier_id"])
    op.create_index("ix_supplier_payments_tenant_paid_at", "supplier_payments", ["tenant_id", "paid_at"])
    op.create_index("ix_supplier_payments_deleted_at", "supplier_payments", ["deleted_at"])
    op.create_index("ix_supplier_payments_delete_batch_id", "supplier_payments", ["delete_batch_id"])

    op.create_table(
        "supplier_payment_allocations",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("tenant_id", UUID, sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
        sa.Column("payment_id", UUID, sa.ForeignKey("supplier_payments.id", ondelete="CASCADE"), nullable=False),
        sa.Column("bill_id", UUID, sa.ForeignKey("supplier_bills.id", ondelete="CASCADE"), nullable=False),
        sa.Column("amount_applied", sa.Numeric(14, 2), nullable=False),
    )
    op.create_index("ix_supplier_payment_allocations_id", "supplier_payment_allocations", ["id"])
    op.create_index("ix_supplier_payment_allocations_tenant_id", "supplier_payment_allocations", ["tenant_id"])
    op.create_index("ix_supplier_allocations_bill_id", "supplier_payment_allocations", ["bill_id"])
    op.create_index(
        "uq_supplier_allocations_payment_bill",
        "supplier_payment_allocations",
        ["tenant_id", "payment_id", "bill_id"],
        unique=True,
    )


def downgrade() -> None:
    op.drop_table("supplier_payment_allocations")
    op.drop_table("supplier_payments")
    op.drop_table("supplier_bill_lines")
    op.drop_table("supplier_bills")
    op.drop_table("supplier_item_prices")
    op.drop_table("supplier_items")
    op.drop_table("suppliers")
