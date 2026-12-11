from __future__ import annotations

import uuid
from datetime import UTC, date, datetime
from decimal import Decimal

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.accounting.models import Account, JournalEntry, JournalLine
from app.modules.accounting.posting import (
    BANK_METHODS,
    ManualPostingLine,
    PostingService,
)
from app.modules.khata.schemas import VALID_METHOD_LABELS, VALID_METHODS
from app.modules.products.models import ProductVariant
from app.modules.products.stock import StockChange, apply_stock_changes
from app.modules.suppliers.models import (
    Supplier,
    SupplierBill,
    SupplierBillLine,
    SupplierItem,
    SupplierItemPrice,
    SupplierPayment,
)
from app.modules.suppliers.repository import SupplierRepository
from app.modules.suppliers.schemas import (
    ManualSupplierAllocation,
    SupplierBillCreate,
    SupplierBillLineInput,
    SupplierBillRead,
    SupplierBillUpdate,
    SupplierCreate,
    SupplierDetail,
    SupplierItemAnalytics,
    SupplierItemCreate,
    SupplierItemRead,
    SupplierItemUpdate,
    SupplierLedgerEntryRead,
    SupplierPaymentCreate,
    SupplierPaymentListRead,
    SupplierPaymentRead,
    SupplierPriceCreate,
    SupplierPriceRead,
    SupplierPriceTrendPoint,
    SupplierRead,
    SupplierSpendTrendPoint,
    SupplierSummary,
    SupplierUpdate,
)
from app.modules.users.models import User
from app.shared.exceptions import ConflictError, ValidationError

ZERO = Decimal("0.00")
CENT = Decimal("0.01")


def _q2(value: Decimal | None) -> Decimal:
    return Decimal(value or ZERO).quantize(CENT)


def _now() -> datetime:
    return datetime.now(UTC)


def _as_datetime(value: date | datetime | None, end: bool = False) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value
    return datetime.combine(value, datetime.max.time() if end else datetime.min.time(), tzinfo=UTC)


class SupplierService:
    def __init__(
        self, session: AsyncSession, tenant_id: uuid.UUID, user_id: uuid.UUID | None = None
    ):
        self.session = session
        self.tenant_id = tenant_id
        self.user_id = user_id
        self.repo = SupplierRepository(session, tenant_id)
        self.posting = PostingService(session, tenant_id, user_id)

    def _supplier_read(self, supplier: Supplier) -> SupplierRead:
        return SupplierRead.model_validate(supplier)

    async def _summary(self, supplier: Supplier) -> SupplierSummary:
        bills = await self.repo.list_bills(supplier.id)
        payments = await self.repo.list_payments(supplier.id)
        total_billed = sum((bill.total_amount for bill in bills), ZERO)
        active_payments = [p for p in payments if p.status == "active"]
        total_paid = sum((p.amount for p in active_payments), ZERO)
        bill_dates = [b.bill_date for b in bills]
        last_payment = max(active_payments, key=lambda p: p.paid_at, default=None)
        base = self._supplier_read(supplier).model_dump()
        return SupplierSummary(
            **base,
            total_billed=_q2(total_billed),
            total_paid=_q2(total_paid),
            outstanding=_q2(total_billed - total_paid),
            advance=_q2(max(ZERO, total_paid - total_billed)),
            bill_count=len(bills),
            last_bill_date=max(bill_dates) if bill_dates else None,
            last_payment_date=last_payment.paid_at if last_payment else None,
            last_payment_amount=last_payment.amount if last_payment else None,
        )

    async def list_suppliers(
        self,
        search: str | None = None,
        city: str | None = None,
        balance_status: str | None = None,
    ) -> list[SupplierSummary]:
        rows: list[SupplierSummary] = []
        for supplier in await self.repo.list_suppliers():
            summary = await self._summary(supplier)
            if search:
                haystack = " ".join(
                    str(value or "")
                    for value in (
                        summary.name,
                        summary.company,
                        summary.contact_number,
                        summary.email,
                        summary.pan_no,
                        summary.vat_no,
                        summary.city,
                    )
                ).lower()
                if search.lower() not in haystack:
                    continue
            if city and (summary.city or "").lower() != city.lower():
                continue
            if balance_status == "owing" and summary.outstanding <= ZERO:
                continue
            if balance_status == "advance" and summary.outstanding >= ZERO:
                continue
            if balance_status == "none" and summary.total_billed != ZERO:
                continue
            rows.append(summary)
        return rows

    async def create_supplier(self, data: SupplierCreate) -> SupplierRead:
        if data.email and await self.repo.supplier_by_email(data.email):
            raise ConflictError("A supplier with this email already exists")
        if data.pan_no and await self.repo.supplier_by_pan(data.pan_no):
            raise ConflictError("A supplier with this PAN already exists")
        if data.vat_no and await self.repo.supplier_by_vat(data.vat_no):
            raise ConflictError("A supplier with this VAT number already exists")
        supplier = Supplier(
            tenant_id=self.tenant_id,
            **data.model_dump(),
        )
        self.session.add(supplier)
        await self.session.flush()
        return self._supplier_read(supplier)

    async def get_supplier(self, supplier_id: uuid.UUID) -> SupplierRead:
        return self._supplier_read(await self.repo.get_supplier(supplier_id))

    async def update_supplier(self, supplier_id: uuid.UUID, data: SupplierUpdate) -> SupplierRead:
        supplier = await self.repo.get_supplier(supplier_id)
        updates = data.model_dump(exclude_unset=True)
        email = updates.get("email")
        pan_no = updates.get("pan_no")
        vat_no = updates.get("vat_no")
        if (
            email
            and (found := await self.repo.supplier_by_email(email))
            and found.id != supplier.id
        ):
            raise ConflictError("A supplier with this email already exists")
        if (
            pan_no
            and (found := await self.repo.supplier_by_pan(pan_no))
            and found.id != supplier.id
        ):
            raise ConflictError("A supplier with this PAN already exists")
        if (
            vat_no
            and (found := await self.repo.supplier_by_vat(vat_no))
            and found.id != supplier.id
        ):
            raise ConflictError("A supplier with this VAT number already exists")
        for key, value in updates.items():
            setattr(supplier, key, value)
        await self.session.flush()
        return self._supplier_read(supplier)

    async def delete_supplier(self, supplier_id: uuid.UUID) -> None:
        supplier = await self.repo.get_supplier(supplier_id)
        supplier.deleted_at = _now()
        supplier.deleted_by = self.user_id
        await self.session.flush()

    async def _item_read(self, item: SupplierItem, now: datetime | None = None) -> SupplierItemRead:
        at = now or _now()
        prices = sorted(item.prices, key=lambda p: p.effective_from)
        # active is user-selected (is_active flag), not derived from effective date
        active = next((p for p in prices if p.is_active), None)
        if active is None and prices:
            active = max(
                (p for p in prices if p.effective_from <= at),
                key=lambda p: p.effective_from,
                default=prices[-1],
            )
        upcoming = min(
            (p for p in prices if p.effective_from > at),
            key=lambda p: p.effective_from,
            default=None,
        )
        data = SupplierItemRead.model_validate(item)
        data.current_price = active.price if active else None
        data.next_price = upcoming.price if upcoming else None
        data.next_effective_from = upcoming.effective_from if upcoming else None
        data.price_count = len(prices)
        data.price_history = [SupplierPriceRead.model_validate(price) for price in prices]
        return data

    async def list_items(self, supplier_id: uuid.UUID) -> list[SupplierItemRead]:
        await self.repo.get_supplier(supplier_id)
        now = _now()
        return [
            await self._item_read(item, now) for item in await self.repo.list_items(supplier_id)
        ]

    async def create_item(
        self, supplier_id: uuid.UUID, data: SupplierItemCreate
    ) -> SupplierItemRead:
        supplier = await self.repo.get_supplier(supplier_id)
        variant_id = data.variant_id
        if variant_id is not None:
            variant = (
                await self.session.execute(
                    select(ProductVariant).where(
                        ProductVariant.id == variant_id,
                        ProductVariant.tenant_id == self.tenant_id,
                    )
                )
            ).scalar_one_or_none()
            if variant is None:
                raise ValidationError("Linked product variant not found")
        item = SupplierItem(
            tenant_id=self.tenant_id,
            supplier_id=supplier.id,
            name=data.name,
            sku=data.sku,
            unit=data.unit,
            description=data.description,
            variant_id=variant_id,
            is_active=data.is_active,
        )
        self.session.add(item)
        await self.session.flush()
        initial_price = data.price if data.price is not None else data.initial_price
        if initial_price is not None:
            await self._create_price(
                supplier.id,
                item,
                SupplierPriceCreate(
                    price=initial_price,
                    effective_from=data.effective_from,
                    note=data.note,
                ),
            )
        await self.session.flush()
        return await self._item_read(await self.repo.get_item(item.id, supplier.id))

    async def update_item(
        self, supplier_id: uuid.UUID, item_id: uuid.UUID, data: SupplierItemUpdate
    ) -> SupplierItemRead:
        item = await self.repo.get_item(item_id, supplier_id)
        updates = data.model_dump(exclude_unset=True)
        price_value = updates.get("price")
        if price_value is None:
            price_value = updates.get("initial_price")
        price_data = None
        if price_value is not None:
            price_data = SupplierPriceCreate(
                price=price_value,
                effective_from=updates.get("effective_from"),
                note=updates.get("note"),
            )
        for key in ("name", "sku", "unit", "description", "variant_id", "is_active"):
            if key in updates:
                setattr(item, key, updates[key])
        await self.session.flush()
        if price_data is not None:
            await self._create_price(supplier_id, item, price_data)
        await self.session.flush()
        return await self._item_read(await self.repo.get_item(item.id, supplier_id))

    async def delete_item(self, supplier_id: uuid.UUID, item_id: uuid.UUID) -> None:
        item = await self.repo.get_item(item_id, supplier_id)
        item.deleted_at = _now()
        item.deleted_by = self.user_id
        await self.session.flush()

    async def _normalize_prices(self, item_id: uuid.UUID, preferred_active_id: uuid.UUID | None = None) -> None:
        prices = await self.repo.list_prices(item_id)
        active_id = preferred_active_id
        if active_id is None:
            current = next((p for p in prices if p.is_active), None)
            active_id = current.id if current else (prices[-1].id if prices else None)
        # if preferred/previous active was deleted, fall back to latest
        if active_id is not None and not any(p.id == active_id for p in prices):
            active_id = prices[-1].id if prices else None
        for index, price in enumerate(prices):
            following = prices[index + 1] if index + 1 < len(prices) else None
            price.effective_to = following.effective_from if following else None
            price.is_active = price.id == active_id

    async def _create_price(
        self, supplier_id: uuid.UUID, item: SupplierItem, data: SupplierPriceCreate
    ) -> SupplierPriceRead:
        effective_from = data.effective_from or _now()
        price = SupplierItemPrice(
            tenant_id=self.tenant_id,
            supplier_id=supplier_id,
            item_id=item.id,
            price=_q2(data.price),
            currency="NPR",
            effective_from=effective_from,
            note=data.note,
            created_by=self.user_id,
        )
        self.session.add(price)
        await self.session.flush()
        preferred_active_id = price.id if data.is_active else None
        await self._normalize_prices(item.id, preferred_active_id=preferred_active_id)
        await self.session.flush()
        await self.session.refresh(item, attribute_names=["prices"])
        return SupplierPriceRead.model_validate(price)

    async def add_price(
        self, supplier_id: uuid.UUID, item_id: uuid.UUID, data: SupplierPriceCreate
    ) -> SupplierPriceRead:
        item = await self.repo.get_item(item_id, supplier_id)
        return await self._create_price(supplier_id, item, data)

    async def list_prices(
        self, supplier_id: uuid.UUID, item_id: uuid.UUID
    ) -> list[SupplierPriceRead]:
        await self.repo.get_item(item_id, supplier_id)
        return [SupplierPriceRead.model_validate(p) for p in await self.repo.list_prices(item_id)]

    async def activate_price(
        self, supplier_id: uuid.UUID, item_id: uuid.UUID, price_id: uuid.UUID
    ) -> SupplierPriceRead:
        await self.repo.get_item(item_id, supplier_id)
        price = await self.repo.get_price(price_id)
        if price is None or price.item_id != item_id or price.supplier_id != supplier_id:
            raise ValidationError("Supplier price not found")
        await self._normalize_prices(item_id, preferred_active_id=price.id)
        await self.session.flush()
        await self.session.refresh(price)
        return SupplierPriceRead.model_validate(price)

    async def delete_price(self, supplier_id: uuid.UUID, item_id: uuid.UUID, price_id: uuid.UUID) -> None:
        await self.repo.get_item(item_id, supplier_id)
        price = await self.repo.get_price(price_id)
        if price is None or price.item_id != item_id or price.supplier_id != supplier_id:
            raise ValidationError("Supplier price not found")
        if price.is_active:
            raise ConflictError("Active price cannot be deleted. Make another price active first.")
        in_use = (
            await self.session.execute(
                select(SupplierBillLine.id).where(
                    SupplierBillLine.tenant_id == self.tenant_id,
                    SupplierBillLine.price_id == price_id,
                ).limit(1)
            )
        ).scalar_one_or_none()
        if in_use is not None:
            raise ConflictError("Cannot delete a price that is used by supplier bills")
        await self.session.delete(price)
        await self.session.flush()
        await self._normalize_prices(item_id)

    async def _bill_read(self, bill: SupplierBill) -> SupplierBillRead:
        return SupplierBillRead.model_validate(bill)

    async def _account_id(self, code: str) -> uuid.UUID:
        account_id = (
            await self.session.execute(
                select(Account.id).where(Account.tenant_id == self.tenant_id, Account.code == code)
            )
        ).scalar_one_or_none()
        if account_id is None:
            raise ValidationError(f"Accounting account {code} is missing")
        return account_id

    async def _post_bill(self, bill: SupplierBill) -> None:
        # Expense/COGS is recognized when supplier payment is made (cash basis).
        # Keep bill as an operational record; no GL posting on bill creation.
        return

    async def _post_payment(
        self, payment: SupplierPayment, allocations: list[tuple[SupplierBill, Decimal]]
    ) -> None:
        if await self.posting.active_entry_for_source("supplier_payment", payment.id):
            return
        applied = sum((_q2(amount) for _, amount in allocations), ZERO)
        advance = _q2(payment.amount - applied)
        lines: list[ManualPostingLine] = []
        payment_code = "1020" if payment.method.lower() in BANK_METHODS else "1010"

        for bill, amount in allocations:
            amt = _q2(amount)
            if amt <= ZERO:
                continue
            total = _q2(bill.total_amount or ZERO)
            ratio = (amt / total) if total > ZERO else ZERO
            subtotal = _q2((bill.subtotal or ZERO) * ratio)
            tax = _q2((bill.tax_amount or ZERO) * ratio)
            tds = _q2((bill.tds_amount or ZERO) * ratio)
            # Keep allocated amount fully explained by adjusting subtotal for rounding.
            subtotal = _q2(amt - tax + tds)
            # Supplier payments are treated as cost of making goods (COGS).
            debit_code = "5000"
            lines.append(
                ManualPostingLine(
                    account_id=await self._account_id(debit_code),
                    debit=subtotal,
                    description=f"Supplier payment: {bill.bill_number}",
                    party_type="supplier",
                    party_id=payment.supplier_id,
                )
            )
            if tax > ZERO:
                lines.append(
                    ManualPostingLine(
                        account_id=await self._account_id("1070"),
                        debit=tax,
                        description=f"VAT input: {bill.bill_number}",
                        party_type="supplier",
                        party_id=payment.supplier_id,
                    )
                )
            if tds > ZERO:
                lines.append(
                    ManualPostingLine(
                        account_id=await self._account_id("2040"),
                        credit=tds,
                        description=f"TDS payable: {bill.bill_number}",
                        party_type="supplier",
                        party_id=payment.supplier_id,
                    )
                )

        if advance > ZERO:
            lines.append(
                ManualPostingLine(
                    account_id=await self._account_id("1060"),
                    debit=_q2(advance),
                    description="Advance to supplier",
                    party_type="supplier",
                    party_id=payment.supplier_id,
                )
            )

        lines.append(
            ManualPostingLine(
                account_id=await self._account_id(payment_code),
                credit=_q2(payment.amount),
                description=payment.payment_number or payment.reference_no or "Supplier payment",
            )
        )
        await self.posting.post_manual(
            entry_date=payment.paid_at.date(),
            voucher_type="payment",
            lines=lines,
            reference=payment.payment_number or payment.reference_no,
            narration=payment.note,
            source_type="supplier_payment",
            source_id=payment.id,
        )

    async def _reverse_gl(
        self, source_type: str, source_id: uuid.UUID, reason: str
    ) -> None:
        reversal_type = f"{source_type}_reversal"
        if await self.posting.active_entry_for_source(reversal_type, source_id):
            return
        original = await self.posting.active_entry_for_source(source_type, source_id)
        if original is None:
            return
        saved_lines = (
            (
                await self.session.execute(
                    select(JournalLine)
                    .where(JournalLine.journal_entry_id == original.id)
                    .order_by(JournalLine.line_no)
                )
            )
            .scalars()
            .all()
        )
        lines = [
            ManualPostingLine(
                account_id=line.account_id,
                debit=_q2(line.credit),
                credit=_q2(line.debit),
                description=line.description,
                party_type=line.party_type,
                party_id=line.party_id,
            )
            for line in saved_lines
        ]
        if not lines:
            return
        await self.posting.post_manual(
            entry_date=_now().date(),
            voucher_type="reversal",
            lines=lines,
            reference=original.entry_no,
            narration=reason or f"Reversal of {original.entry_no}",
            source_type=reversal_type,
            source_id=source_id,
            reversal_of_id=original.id,
        )

    async def _clear_bill_gl(self, bill_id: uuid.UUID, reason: str) -> None:
        entries = (
            (
                await self.session.execute(
                    select(JournalEntry).where(
                        JournalEntry.tenant_id == self.tenant_id,
                        JournalEntry.source_id == bill_id,
                        or_(
                            JournalEntry.source_type == "supplier_bill",
                            JournalEntry.source_type == "supplier_bill_reversal",
                        ),
                        JournalEntry.status != "void",
                    )
                )
            )
            .scalars()
            .all()
        )
        for entry in entries:
            await self.posting.void_entry(entry.id, reason=reason)

    async def _reverse_bill_stock(self, bill: SupplierBill) -> None:
        quantities: dict[uuid.UUID, int] = {}
        unit_costs: dict[uuid.UUID, Decimal] = {}
        for line in bill.lines:
            if not line.receive_stock or line.variant_id is None:
                continue
            quantities[line.variant_id] = quantities.get(line.variant_id, 0) - int(line.quantity)
            unit_costs[line.variant_id] = line.unit_price
        if not quantities:
            return
        variants = (
            (
                await self.session.execute(
                    select(ProductVariant).where(
                        ProductVariant.tenant_id == self.tenant_id,
                        ProductVariant.id.in_(quantities),
                    )
                )
            )
            .scalars()
            .all()
        )
        by_id = {variant.id: variant for variant in variants}
        changes = [
            StockChange(
                variant_id=variant_id,
                product_id=by_id[variant_id].product_id,
                product_name="Product",
                variant_name=by_id[variant_id].name,
                delta=delta,
                unit_cost=unit_costs[variant_id],
            )
            for variant_id, delta in quantities.items()
            if variant_id in by_id
        ]
        if changes:
            await apply_stock_changes(
                self.session,
                self.tenant_id,
                changes,
                reason="supplier_bill_reversal",
            )

    async def _prepare_bill_lines(
        self,
        supplier_id: uuid.UUID,
        entries: list[SupplierBillLineInput],
        bill_date: datetime,
    ) -> tuple[list[SupplierBillLine], list[StockChange], Decimal]:
        lines: list[SupplierBillLine] = []
        stock_changes: list[StockChange] = []
        subtotal = ZERO
        for entry in entries:
            description = entry.description
            unit = entry.unit
            item: SupplierItem | None = None
            price_id: uuid.UUID | None = None
            if entry.item_id is not None:
                item = await self.repo.get_item(entry.item_id, supplier_id)
                description = description or item.name
                unit = unit or item.unit
                active_price = await self.repo.active_price(item.id, bill_date)
                if active_price is not None and active_price.price == _q2(entry.unit_price):
                    price_id = active_price.id
            variant_id = entry.variant_id or (item.variant_id if item else None)
            if entry.receive_stock and variant_id is None:
                raise ValidationError("Stock receipt requires a linked product variant")
            if entry.receive_stock and entry.quantity != entry.quantity.to_integral_value():
                raise ValidationError("Stock receipt quantity must be a whole number")
            amount = _q2(
                entry.amount if entry.amount is not None else entry.quantity * entry.unit_price
            )
            lines.append(
                SupplierBillLine(
                    tenant_id=self.tenant_id,
                    item_id=item.id if item else None,
                    variant_id=variant_id,
                    description=description or f"Item {len(lines) + 1}",
                    quantity=entry.quantity,
                    unit=unit,
                    unit_price=_q2(entry.unit_price),
                    amount=amount,
                    receive_stock=entry.receive_stock,
                    price_id=price_id,
                )
            )
            subtotal += amount
            if entry.receive_stock and variant_id is not None:
                variant = (
                    await self.session.execute(
                        select(ProductVariant).where(
                            ProductVariant.id == variant_id,
                            ProductVariant.tenant_id == self.tenant_id,
                        )
                    )
                ).scalar_one_or_none()
                if variant is None:
                    raise ValidationError("Linked product variant not found")
                stock_changes.append(
                    StockChange(
                        variant_id=variant.id,
                        product_id=variant.product_id,
                        product_name="Product",
                        variant_name=variant.name,
                        delta=int(entry.quantity),
                        unit_cost=_q2(entry.unit_price),
                    )
                )
        return lines, stock_changes, _q2(subtotal)

    async def create_bill(self, data: SupplierBillCreate) -> SupplierBillRead:
        supplier = await self.repo.get_supplier(data.supplier_id)
        if await self.repo.bill_by_number(data.bill_number):
            raise ConflictError("A supplier bill with this number already exists")
        bill_date = data.bill_date or _now()
        lines, stock_changes, subtotal = await self._prepare_bill_lines(
            supplier.id, data.lines, bill_date
        )
        total = _q2(subtotal + data.tax_amount - data.tds_amount)
        if total < ZERO:
            raise ValidationError("Bill total cannot be negative")
        bill = SupplierBill(
            tenant_id=self.tenant_id,
            supplier_id=supplier.id,
            bill_number=data.bill_number,
            bill_type=data.bill_type,
            bill_date=bill_date,
            due_date=data.due_date,
            description=data.description,
            currency=data.currency,
            subtotal=_q2(subtotal),
            tax_amount=_q2(data.tax_amount),
            tds_amount=_q2(data.tds_amount),
            total_amount=total,
            amount_paid=ZERO,
            payment_status="unpaid",
            external_id=f"supplier-bill:{data.bill_number}",
            created_by=self.user_id,
            lines=lines,
        )
        self.session.add(bill)
        await self.session.flush()
        if stock_changes:
            await apply_stock_changes(
                self.session, self.tenant_id, stock_changes, reason="purchase"
            )
        await self._post_bill(bill)
        return await self._bill_read(bill)

    async def update_bill(self, bill_id: uuid.UUID, data: SupplierBillUpdate) -> SupplierBillRead:
        bill = await self.repo.get_bill(bill_id)
        if _q2(bill.amount_paid or ZERO) > ZERO:
            raise ConflictError("Cannot edit a bill that has payments recorded")
        updates = data.model_dump(exclude_unset=True)
        bill_number = updates.get("bill_number", bill.bill_number)
        if await self.repo.bill_by_number(bill_number, exclude_id=bill.id):
            raise ConflictError("A supplier bill with this number already exists")

        bill_date = updates.get("bill_date") or bill.bill_date
        bill_type = updates.get("bill_type") or bill.bill_type
        tax_amount = _q2(updates.get("tax_amount", bill.tax_amount or ZERO))
        tds_amount = _q2(updates.get("tds_amount", bill.tds_amount or ZERO))
        line_entries = updates.get("lines")
        if line_entries is not None:
            line_entries = [
                SupplierBillLineInput.model_validate(entry)
                if isinstance(entry, dict)
                else entry
                for entry in line_entries
            ]
        stock_changes: list[StockChange] = []
        if line_entries is not None:
            await self._reverse_bill_stock(bill)
            lines, stock_changes, _ = await self._prepare_bill_lines(
                bill.supplier_id, line_entries, bill_date
            )
            bill.lines = lines

        subtotal = sum((_q2(line.amount or ZERO) for line in bill.lines), ZERO)
        total = _q2(subtotal + tax_amount - tds_amount)
        if total < ZERO:
            raise ValidationError("Bill total cannot be negative")

        bill.bill_number = bill_number
        bill.bill_type = bill_type
        bill.bill_date = bill_date
        if "due_date" in updates:
            bill.due_date = updates["due_date"]
        if "description" in updates:
            bill.description = updates["description"]
        if "currency" in updates:
            bill.currency = updates["currency"]
        bill.tax_amount = tax_amount
        bill.tds_amount = tds_amount
        bill.subtotal = _q2(subtotal)
        bill.total_amount = total
        bill.external_id = f"supplier-bill:{bill_number}"

        await self._clear_bill_gl(bill.id, "Supplier bill updated")
        if stock_changes:
            await apply_stock_changes(
                self.session, self.tenant_id, stock_changes, reason="purchase"
            )
        await self.session.flush()
        await self._post_bill(bill)
        return await self._bill_read(bill)

    async def delete_bill(self, bill_id: uuid.UUID) -> None:
        bill = await self.repo.get_bill(bill_id)
        if _q2(bill.amount_paid or ZERO) > ZERO:
            raise ConflictError("Cannot delete a bill that has payments recorded")
        await self._reverse_bill_stock(bill)
        await self._clear_bill_gl(bill.id, "Supplier bill deleted")
        bill.deleted_at = _now()

    async def list_bills(self, supplier_id: uuid.UUID) -> list[SupplierBillRead]:
        await self.repo.get_supplier(supplier_id)
        return [await self._bill_read(bill) for bill in await self.repo.list_bills(supplier_id)]

    @staticmethod
    def _recompute_bill_status(bill: SupplierBill) -> None:
        paid = min(_q2(bill.amount_paid or ZERO), _q2(bill.total_amount or ZERO))
        bill.amount_paid = paid
        if paid >= (bill.total_amount or ZERO):
            bill.payment_status = "paid"
        elif paid > ZERO:
            bill.payment_status = "partial"
        else:
            bill.payment_status = "unpaid"

    def _allocate(
        self,
        bills: list[SupplierBill],
        amount: Decimal,
        allocations: list[ManualSupplierAllocation] | None = None,
    ) -> list[tuple[SupplierBill, Decimal]]:
        if allocations:
            bill_map = {bill.id: bill for bill in bills}
            seen: set[uuid.UUID] = set()
            result: list[tuple[SupplierBill, Decimal]] = []
            total = ZERO
            for entry in allocations:
                if entry.bill_id in seen:
                    raise ValidationError("Duplicate allocation for the same bill")
                bill = bill_map.get(entry.bill_id)
                if bill is None:
                    raise ValidationError("Allocation references a bill that cannot be settled")
                owed = _q2((bill.total_amount or ZERO) - (bill.amount_paid or ZERO))
                if entry.amount > owed:
                    raise ValidationError("Allocated amount exceeds the bill's outstanding balance")
                seen.add(entry.bill_id)
                total += entry.amount
                result.append((bill, _q2(entry.amount)))
            if total > amount:
                raise ValidationError("Allocations cannot exceed the payment amount")
            return result
        result = []
        remaining = amount
        for bill in sorted(bills, key=lambda b: (b.bill_date, b.created_at)):
            owed = _q2((bill.total_amount or ZERO) - (bill.amount_paid or ZERO))
            if owed <= ZERO:
                continue
            take = min(remaining, owed)
            if take <= ZERO:
                continue
            result.append((bill, _q2(take)))
            remaining -= take
            if remaining <= ZERO:
                break
        return result

    async def _payment_read(self, payment: SupplierPayment) -> SupplierPaymentRead:
        data = SupplierPaymentRead.model_validate(payment)
        data.method_label = VALID_METHOD_LABELS.get(payment.method)
        for allocation, read in zip(payment.allocations, data.allocations, strict=False):
            read.bill_number = allocation.bill_number
        if payment.paid_by is not None:
            payer = (
                await self.session.execute(select(User).where(User.id == payment.paid_by))
            ).scalar_one_or_none()
            data.payer_name = payer.full_name if payer else None
        return data

    async def record_payment(self, data: SupplierPaymentCreate) -> SupplierPaymentRead:
        supplier = await self.repo.get_supplier(data.supplier_id)
        if data.amount <= ZERO:
            raise ValidationError("Amount must be greater than zero")
        if data.method not in VALID_METHODS:
            raise ValidationError(f"method must be one of: {', '.join(sorted(VALID_METHODS))}")
        bills = await self.repo.list_bills(supplier.id)
        allocations = self._allocate(bills, data.amount, data.allocations)
        number = None
        if data.generate_receipt:
            number = (
                data.payment_number
                or f"SPAY-{_now().strftime('%Y%m%d%H%M%S')}-{uuid.uuid4().hex[:4].upper()}"
            )
        payment = SupplierPayment(
            tenant_id=self.tenant_id,
            supplier_id=supplier.id,
            amount=_q2(data.amount),
            method=data.method,
            paid_at=data.paid_at or _now(),
            reference_no=data.reference_no,
            payment_number=number,
            note=data.note,
            paid_by=self.user_id,
            status="active",
        )
        self.session.add(payment)
        await self.session.flush()
        for bill, amount in allocations:
            bill.amount_paid = _q2((bill.amount_paid or ZERO) + amount)
            self._recompute_bill_status(bill)
            await self.repo.add_allocation(payment.id, bill.id, amount)
        await self.session.flush()
        await self._post_payment(payment, allocations)
        return await self._payment_read(await self.repo.get_payment(payment.id))

    async def list_payments(
        self,
        supplier_id: uuid.UUID | None = None,
        method: str | None = None,
        status: str | None = None,
        search: str | None = None,
        date_from: date | datetime | None = None,
        date_to: date | datetime | None = None,
        limit: int | None = None,
        offset: int = 0,
    ) -> SupplierPaymentListRead:
        payments = await self.repo.list_payments(supplier_id)
        start = _as_datetime(date_from)
        end = _as_datetime(date_to, end=True)
        filtered: list[SupplierPayment] = []
        for payment in payments:
            if method and payment.method != method:
                continue
            if status and payment.status != status:
                continue
            if start and payment.paid_at < start:
                continue
            if end and payment.paid_at > end:
                continue
            if search:
                haystack = " ".join(
                    str(value or "")
                    for value in (
                        payment.reference_no,
                        payment.payment_number,
                        payment.note,
                        payment.method,
                    )
                ).lower()
                if search.lower() not in haystack:
                    continue
            filtered.append(payment)
        total_count = len(filtered)
        total_amount = sum((p.amount for p in filtered), ZERO)
        if limit is not None:
            filtered = filtered[offset : offset + limit]
        return SupplierPaymentListRead(
            items=[await self._payment_read(p) for p in filtered],
            total=total_count,
            total_amount=_q2(total_amount),
            limit=limit or total_count,
            offset=offset,
        )

    async def void_payment(self, payment_id: uuid.UUID, reason: str) -> SupplierPaymentRead:
        payment = await self.repo.get_payment(payment_id)
        if payment.status != "active":
            raise ValidationError("Payment is already voided")
        await self._reverse_gl("supplier_payment", payment.id, reason)
        bills = await self.repo.bills_by_ids([a.bill_id for a in payment.allocations])
        for allocation in payment.allocations:
            bill = bills.get(allocation.bill_id)
            if bill is None:
                continue
            bill.amount_paid = _q2((bill.amount_paid or ZERO) - allocation.amount_applied)
            self._recompute_bill_status(bill)
        payment.status = "void"
        payment.voided_at = _now()
        payment.voided_by = self.user_id
        payment.void_reason = reason
        await self.session.flush()
        return await self._payment_read(await self.repo.get_payment(payment_id))

    async def delete_payment(self, payment_id: uuid.UUID) -> None:
        payment = await self.repo.get_payment(payment_id)
        if payment.status == "active":
            await self.void_payment(payment_id, "Moved to recovery")
            payment = await self.repo.get_payment(payment_id)
        payment.deleted_at = _now()
        payment.deleted_by = self.user_id
        await self.session.flush()

    @staticmethod
    def _build_ledger(
        bills: list[SupplierBill], payments: list[SupplierPayment]
    ) -> list[SupplierLedgerEntryRead]:
        rows: list[dict] = []
        for bill in bills:
            rows.append(
                {
                    "date": bill.bill_date,
                    "entry_type": "bill",
                    "bill_id": bill.id,
                    "bill_number": bill.bill_number,
                    "bill_type": bill.bill_type,
                    "payment_id": None,
                    "payment_number": None,
                    "reference_no": None,
                    "method": None,
                    "debit": _q2(bill.total_amount),
                    "credit": None,
                    "_sort": 0,
                }
            )
        for payment in payments:
            if payment.status != "active":
                continue
            rows.append(
                {
                    "date": payment.paid_at,
                    "entry_type": "payment",
                    "bill_id": None,
                    "bill_number": None,
                    "bill_type": None,
                    "payment_id": payment.id,
                    "payment_number": payment.payment_number,
                    "reference_no": payment.reference_no,
                    "method": payment.method,
                    "debit": None,
                    "credit": _q2(payment.amount),
                    "_sort": 1,
                }
            )
        rows.sort(key=lambda r: (r["date"], r["_sort"], str(r["bill_id"] or r["payment_id"])))
        running = ZERO
        ledger: list[SupplierLedgerEntryRead] = []
        for row in rows:
            debit = row["debit"] or ZERO
            credit = row["credit"] or ZERO
            running = _q2(running + debit - credit)
            side = "dr" if running > ZERO else "cr" if running < ZERO else "zero"
            ledger.append(
                SupplierLedgerEntryRead(
                    date=row["date"],
                    entry_type=row["entry_type"],
                    ref=row["bill_number"] or row["payment_number"] or row["reference_no"],
                    bill_id=row["bill_id"],
                    bill_number=row["bill_number"],
                    bill_type=row["bill_type"],
                    payment_id=row["payment_id"],
                    payment_number=row["payment_number"],
                    reference_no=row["reference_no"],
                    method=row["method"],
                    debit=row["debit"],
                    credit=row["credit"],
                    balance=running,
                    balance_side=side,
                )
            )
        return ledger

    @staticmethod
    def _filter_ledger(
        rows: list[SupplierLedgerEntryRead],
        date_from: date | datetime | None = None,
        date_to: date | datetime | None = None,
        entry_type: str | None = None,
        method: str | None = None,
        search: str | None = None,
    ) -> list[SupplierLedgerEntryRead]:
        start = _as_datetime(date_from)
        end = _as_datetime(date_to, end=True)
        result: list[SupplierLedgerEntryRead] = []
        for row in rows:
            if start and row.date < start:
                continue
            if end and row.date > end:
                continue
            if entry_type and row.entry_type != entry_type:
                continue
            if method and row.method != method:
                continue
            if search:
                haystack = " ".join(
                    str(value or "")
                    for value in (
                        row.ref,
                        row.bill_number,
                        row.payment_number,
                        row.reference_no,
                        row.method,
                    )
                ).lower()
                if search.lower() not in haystack:
                    continue
            result.append(row)
        return result

    async def supplier_detail(
        self,
        supplier_id: uuid.UUID,
        *,
        date_from: date | datetime | None = None,
        date_to: date | datetime | None = None,
        entry_type: str | None = None,
        method: str | None = None,
        search: str | None = None,
        ledger_limit: int | None = None,
        ledger_offset: int = 0,
        ledger_sort: str = "desc",
    ) -> SupplierDetail:
        supplier = await self.repo.get_supplier(supplier_id)
        summary = await self._summary(supplier)
        items = await self.list_items(supplier_id)
        bills = await self.list_bills(supplier_id)
        payments = (await self.list_payments(supplier_id=supplier_id)).items
        full_ledger = self._build_ledger(
            await self.repo.list_bills(supplier_id), await self.repo.list_payments(supplier_id)
        )
        visible = self._filter_ledger(
            full_ledger,
            date_from=date_from,
            date_to=date_to,
            entry_type=entry_type,
            method=method,
            search=search,
        )
        ledger_total = len(visible)
        total_debit = sum((r.debit or ZERO for r in visible), ZERO)
        total_credit = sum((r.credit or ZERO for r in visible), ZERO)
        closing = visible[-1] if visible else None
        if ledger_sort == "desc":
            page_end = max(0, ledger_total - ledger_offset)
            page_size = ledger_limit if ledger_limit is not None else ledger_total
            visible = visible[max(0, page_end - page_size) : page_end]
        elif ledger_limit is not None:
            visible = visible[ledger_offset : ledger_offset + ledger_limit]
        base = summary.model_dump()
        return SupplierDetail(
            **base,
            items=items,
            bills=bills,
            payments=payments,
            ledger=visible,
            ledger_total=ledger_total,
            ledger_total_debit=_q2(total_debit),
            ledger_total_credit=_q2(total_credit),
            ledger_closing_balance=closing.balance if closing else ZERO,
            ledger_closing_side=closing.balance_side if closing else "zero",
        )

    async def item_analytics(
        self, supplier_id: uuid.UUID, item_id: uuid.UUID
    ) -> SupplierItemAnalytics:
        item = await self.repo.get_item(item_id, supplier_id)
        await self.repo.get_supplier(supplier_id)
        prices = await self.repo.list_prices(item.id)
        price_points = [
            SupplierPriceTrendPoint(date=price.effective_from.date().isoformat(), price=price.price)
            for price in prices
        ]
        bills = await self.repo.list_bills(supplier_id)
        buckets: dict[str, dict] = {}
        total_spend = ZERO
        total_quantity = ZERO
        purchase_count = 0
        for bill in bills:
            if bill.payment_status == "void":
                continue
            bucket = buckets.setdefault(
                bill.bill_date.date().isoformat(),
                {"amount": ZERO, "quantity": ZERO, "orders": 0},
            )
            for line in bill.lines:
                if line.item_id != item.id:
                    continue
                bucket["amount"] += line.amount
                bucket["quantity"] += line.quantity
                bucket["orders"] += 1
                total_spend += line.amount
                total_quantity += line.quantity
                purchase_count += 1
        spend_points = [
            SupplierSpendTrendPoint(
                date=key,
                amount=_q2(value["amount"]),
                quantity=value["quantity"],
                orders=value["orders"],
            )
            for key, value in sorted(buckets.items())
        ]
        current = price_points[-1].price if price_points else None
        return SupplierItemAnalytics(
            item_id=item.id,
            name=item.name,
            unit=item.unit,
            currency="NPR",
            current_price=current,
            price_history=price_points,
            spend_history=spend_points,
            total_spend=_q2(total_spend),
            total_quantity=total_quantity,
            purchase_count=purchase_count,
        )
