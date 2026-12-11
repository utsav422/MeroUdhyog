from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.modules.suppliers.models import (
    Supplier,
    SupplierBill,
    SupplierItem,
    SupplierItemPrice,
    SupplierPayment,
    SupplierPaymentAllocation,
)
from app.shared.exceptions import NotFoundError


class SupplierRepository:
    def __init__(self, session: AsyncSession, tenant_id: UUID):
        self.session = session
        self.tenant_id = tenant_id

    async def get_supplier(self, supplier_id: UUID) -> Supplier:
        obj = (
            await self.session.execute(
                select(Supplier).where(
                    Supplier.id == supplier_id,
                    Supplier.tenant_id == self.tenant_id,
                    Supplier.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()
        if obj is None:
            raise NotFoundError("Supplier not found")
        return obj

    async def list_suppliers(self) -> list[Supplier]:
        result = await self.session.execute(
            select(Supplier)
            .where(Supplier.tenant_id == self.tenant_id, Supplier.deleted_at.is_(None))
            .order_by(Supplier.name.asc())
        )
        return list(result.scalars().all())

    async def supplier_by_email(self, email: str) -> Supplier | None:
        return (
            await self.session.execute(
                select(Supplier).where(
                    Supplier.tenant_id == self.tenant_id,
                    Supplier.email == email,
                    Supplier.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()

    async def supplier_by_pan(self, pan_no: str) -> Supplier | None:
        return (
            await self.session.execute(
                select(Supplier).where(
                    Supplier.tenant_id == self.tenant_id,
                    Supplier.pan_no == pan_no,
                    Supplier.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()

    async def supplier_by_vat(self, vat_no: str) -> Supplier | None:
        return (
            await self.session.execute(
                select(Supplier).where(
                    Supplier.tenant_id == self.tenant_id,
                    Supplier.vat_no == vat_no,
                    Supplier.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()

    async def get_item(self, item_id: UUID, supplier_id: UUID | None = None) -> SupplierItem:
        stmt = (
            select(SupplierItem)
            .where(
                SupplierItem.id == item_id,
                SupplierItem.tenant_id == self.tenant_id,
                SupplierItem.deleted_at.is_(None),
            )
            .options(selectinload(SupplierItem.prices))
        )
        if supplier_id is not None:
            stmt = stmt.where(SupplierItem.supplier_id == supplier_id)
        obj = (await self.session.execute(stmt)).scalar_one_or_none()
        if obj is None:
            raise NotFoundError("Supplier item not found")
        return obj

    async def list_items(self, supplier_id: UUID) -> list[SupplierItem]:
        result = await self.session.execute(
            select(SupplierItem)
            .where(
                SupplierItem.tenant_id == self.tenant_id,
                SupplierItem.supplier_id == supplier_id,
                SupplierItem.deleted_at.is_(None),
            )
            .options(selectinload(SupplierItem.prices))
            .order_by(SupplierItem.name.asc())
        )
        return list(result.scalars().unique().all())

    async def get_price(self, price_id: UUID) -> SupplierItemPrice | None:
        return (
            await self.session.execute(
                select(SupplierItemPrice).where(
                    SupplierItemPrice.id == price_id,
                    SupplierItemPrice.tenant_id == self.tenant_id,
                )
            )
        ).scalar_one_or_none()

    async def list_prices(self, item_id: UUID) -> list[SupplierItemPrice]:
        result = await self.session.execute(
            select(SupplierItemPrice)
            .where(
                SupplierItemPrice.tenant_id == self.tenant_id,
                SupplierItemPrice.item_id == item_id,
            )
            .order_by(SupplierItemPrice.effective_from.asc())
        )
        return list(result.scalars().all())

    async def active_price(self, item_id: UUID, at: datetime) -> SupplierItemPrice | None:
        # User-selected active price takes precedence over effective-date selection.
        selected = (
            await self.session.execute(
                select(SupplierItemPrice).where(
                    SupplierItemPrice.tenant_id == self.tenant_id,
                    SupplierItemPrice.item_id == item_id,
                    SupplierItemPrice.is_active.is_(True),
                ).limit(1)
            )
        ).scalar_one_or_none()
        if selected is not None:
            return selected
        result = await self.session.execute(
            select(SupplierItemPrice)
            .where(
                SupplierItemPrice.tenant_id == self.tenant_id,
                SupplierItemPrice.item_id == item_id,
                SupplierItemPrice.effective_from <= at,
            )
            .order_by(SupplierItemPrice.effective_from.desc())
            .limit(1)
        )
        return result.scalar_one_or_none()

    async def get_bill(self, bill_id: UUID) -> SupplierBill:
        obj = (
            await self.session.execute(
                select(SupplierBill)
                .where(
                    SupplierBill.id == bill_id,
                    SupplierBill.tenant_id == self.tenant_id,
                    SupplierBill.deleted_at.is_(None),
                )
                .options(selectinload(SupplierBill.lines))
            )
        ).scalar_one_or_none()
        if obj is None:
            raise NotFoundError("Supplier bill not found")
        return obj

    async def list_bills(self, supplier_id: UUID) -> list[SupplierBill]:
        result = await self.session.execute(
            select(SupplierBill)
            .where(
                SupplierBill.tenant_id == self.tenant_id,
                SupplierBill.supplier_id == supplier_id,
                SupplierBill.deleted_at.is_(None),
            )
            .options(selectinload(SupplierBill.lines))
            .order_by(SupplierBill.bill_date.asc(), SupplierBill.created_at.asc())
        )
        return list(result.scalars().unique().all())

    async def bill_by_number(
        self, bill_number: str, exclude_id: UUID | None = None
    ) -> SupplierBill | None:
        stmt = select(SupplierBill).where(
            SupplierBill.tenant_id == self.tenant_id,
            SupplierBill.bill_number == bill_number,
            SupplierBill.deleted_at.is_(None),
        )
        if exclude_id is not None:
            stmt = stmt.where(SupplierBill.id != exclude_id)
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def get_payment(self, payment_id: UUID) -> SupplierPayment:
        obj = (
            await self.session.execute(
                select(SupplierPayment)
                .where(
                    SupplierPayment.id == payment_id,
                    SupplierPayment.tenant_id == self.tenant_id,
                    SupplierPayment.deleted_at.is_(None),
                )
                .options(
                    selectinload(SupplierPayment.allocations).selectinload(
                        SupplierPaymentAllocation.bill
                    )
                )
            )
        ).scalar_one_or_none()
        if obj is None:
            raise NotFoundError("Supplier payment not found")
        return obj

    async def list_payments(self, supplier_id: UUID | None = None) -> list[SupplierPayment]:
        stmt = select(SupplierPayment).where(
            SupplierPayment.tenant_id == self.tenant_id,
            SupplierPayment.deleted_at.is_(None),
        )
        if supplier_id is not None:
            stmt = stmt.where(SupplierPayment.supplier_id == supplier_id)
        result = await self.session.execute(
            stmt.options(
                selectinload(SupplierPayment.allocations).selectinload(
                    SupplierPaymentAllocation.bill
                )
            ).order_by(SupplierPayment.paid_at.asc(), SupplierPayment.created_at.asc())
        )
        return list(result.scalars().unique().all())

    async def add_allocation(
        self, payment_id: UUID, bill_id: UUID, amount: Decimal
    ) -> SupplierPaymentAllocation:
        row = SupplierPaymentAllocation(
            tenant_id=self.tenant_id,
            payment_id=payment_id,
            bill_id=bill_id,
            amount_applied=amount,
        )
        self.session.add(row)
        await self.session.flush()
        return row

    async def bills_by_ids(self, ids: list[UUID]) -> dict[UUID, SupplierBill]:
        if not ids:
            return {}
        result = await self.session.execute(
            select(SupplierBill).where(
                SupplierBill.tenant_id == self.tenant_id,
                SupplierBill.id.in_(ids),
                SupplierBill.deleted_at.is_(None),
            )
        )
        return {bill.id: bill for bill in result.scalars().all()}
