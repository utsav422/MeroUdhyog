from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.modules.khata.schemas import VALID_METHODS

ZERO = Decimal("0.00")


def _q2(value: Decimal | None) -> Decimal:
    return Decimal(value or ZERO).quantize(Decimal("0.01"))


class SupplierBase(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    email: str | None = Field(default=None, max_length=255)
    contact_number: str | None = Field(default=None, max_length=50)
    phone: str | None = Field(default=None, max_length=50)
    pan_no: str | None = Field(default=None, max_length=50)
    vat_no: str | None = Field(default=None, max_length=50)
    company: str | None = Field(default=None, max_length=200)
    address: str | None = None
    city: str | None = Field(default=None, max_length=120)
    payment_terms_days: int = Field(default=0, ge=0, le=365)
    credit_limit: Decimal | None = Field(default=None, ge=0, decimal_places=2)
    notes: str | None = None
    is_active: bool = True


class SupplierCreate(SupplierBase):
    pass


class SupplierUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    email: str | None = Field(default=None, max_length=255)
    contact_number: str | None = Field(default=None, max_length=50)
    phone: str | None = Field(default=None, max_length=50)
    pan_no: str | None = Field(default=None, max_length=50)
    vat_no: str | None = Field(default=None, max_length=50)
    company: str | None = Field(default=None, max_length=200)
    address: str | None = None
    city: str | None = Field(default=None, max_length=120)
    payment_terms_days: int | None = Field(default=None, ge=0, le=365)
    credit_limit: Decimal | None = Field(default=None, ge=0, decimal_places=2)
    notes: str | None = None
    is_active: bool | None = None


class SupplierRead(SupplierBase):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    created_at: datetime
    updated_at: datetime


class SupplierSummary(SupplierRead):
    total_billed: Decimal = ZERO
    total_paid: Decimal = ZERO
    outstanding: Decimal = ZERO
    advance: Decimal = ZERO
    bill_count: int = 0
    last_bill_date: datetime | None = None
    last_payment_date: datetime | None = None
    last_payment_amount: Decimal | None = None

    @property
    def net_balance(self) -> Decimal:
        return _q2(self.outstanding - self.advance)


class SupplierItemBase(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    sku: str | None = Field(default=None, max_length=100)
    unit: str | None = Field(default=None, max_length=50)
    description: str | None = None
    variant_id: UUID | None = None
    is_active: bool = True


class SupplierItemCreate(SupplierItemBase):
    price: Decimal | None = Field(default=None, ge=0, decimal_places=2)
    initial_price: Decimal | None = Field(default=None, ge=0, decimal_places=2)
    effective_from: datetime | None = None
    note: str | None = None


class SupplierItemUpdate(SupplierItemBase):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    sku: str | None = Field(default=None, max_length=100)
    unit: str | None = Field(default=None, max_length=50)
    description: str | None = None
    variant_id: UUID | None = None
    is_active: bool | None = None
    price: Decimal | None = Field(default=None, ge=0, decimal_places=2)
    initial_price: Decimal | None = Field(default=None, ge=0, decimal_places=2)
    effective_from: datetime | None = None
    note: str | None = None


class SupplierPriceCreate(BaseModel):
    price: Decimal = Field(gt=0, decimal_places=2)
    effective_from: datetime | None = None
    note: str | None = Field(default=None, max_length=500)
    is_active: bool | None = None


class SupplierPriceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    item_id: UUID
    price: Decimal
    currency: str
    effective_from: datetime
    effective_to: datetime | None = None
    is_active: bool
    note: str | None = None
    created_at: datetime


class SupplierItemRead(SupplierItemBase):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    id: UUID
    supplier_id: UUID
    created_at: datetime
    updated_at: datetime
    current_price: Decimal | None = None
    next_price: Decimal | None = None
    next_effective_from: datetime | None = None
    price_count: int = 0
    price_history: list[SupplierPriceRead] = Field(default_factory=list)


class SupplierBillLineInput(BaseModel):
    item_id: UUID | None = None
    variant_id: UUID | None = None
    description: str | None = Field(default=None, max_length=300)
    quantity: Decimal = Field(default=Decimal("1"), gt=0, decimal_places=3)
    unit: str | None = Field(default=None, max_length=50)
    unit_price: Decimal = Field(ge=0, decimal_places=2)
    amount: Decimal | None = Field(default=None, ge=0, decimal_places=2)
    receive_stock: bool = False


class SupplierBillLineRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    bill_id: UUID
    item_id: UUID | None = None
    variant_id: UUID | None = None
    description: str
    quantity: Decimal
    unit: str | None = None
    unit_price: Decimal
    amount: Decimal
    receive_stock: bool
    price_id: UUID | None = None


class SupplierBillCreate(BaseModel):
    supplier_id: UUID
    bill_number: str = Field(min_length=1, max_length=60)
    bill_type: str = Field(default="purchase", pattern="^(purchase|expense)$")
    bill_date: datetime | None = None
    due_date: datetime | None = None
    description: str | None = None
    currency: str = Field(default="NPR", min_length=3, max_length=3)
    tax_amount: Decimal = Field(default=ZERO, ge=0, decimal_places=2)
    tds_amount: Decimal = Field(default=ZERO, ge=0, decimal_places=2)
    lines: list[SupplierBillLineInput] = Field(min_length=1)


class SupplierBillUpdate(BaseModel):
    bill_number: str | None = Field(default=None, min_length=1, max_length=60)
    bill_type: str | None = Field(default=None, pattern="^(purchase|expense)$")
    bill_date: datetime | None = None
    due_date: datetime | None = None
    description: str | None = None
    currency: str | None = Field(default=None, min_length=3, max_length=3)
    tax_amount: Decimal | None = Field(default=None, ge=0, decimal_places=2)
    tds_amount: Decimal | None = Field(default=None, ge=0, decimal_places=2)
    lines: list[SupplierBillLineInput] | None = None


class SupplierBillRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    supplier_id: UUID
    bill_number: str
    bill_type: str
    bill_date: datetime
    due_date: datetime | None = None
    description: str | None = None
    currency: str
    subtotal: Decimal
    tax_amount: Decimal
    tds_amount: Decimal
    total_amount: Decimal
    amount_paid: Decimal
    payment_status: str
    external_id: str | None = None
    created_at: datetime
    lines: list[SupplierBillLineRead] = Field(default_factory=list)

    @property
    def balance(self) -> Decimal:
        return _q2(max(ZERO, self.total_amount - self.amount_paid))


class ManualSupplierAllocation(BaseModel):
    bill_id: UUID
    amount: Decimal = Field(gt=0, decimal_places=2)


class SupplierPaymentCreate(BaseModel):
    supplier_id: UUID
    amount: Decimal = Field(gt=0, decimal_places=2)
    method: str = Field(min_length=1, max_length=20)
    paid_at: datetime | None = None
    reference_no: str | None = Field(default=None, max_length=40)
    payment_number: str | None = Field(default=None, max_length=40)
    note: str | None = Field(default=None, max_length=500)
    allocations: list[ManualSupplierAllocation] | None = None
    generate_receipt: bool = True

    def validate_method(self) -> None:
        if self.method not in VALID_METHODS:
            raise ValueError(f"method must be one of: {', '.join(sorted(VALID_METHODS))}")


class SupplierPaymentAllocationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    bill_id: UUID
    bill_number: str | None = None
    amount_applied: Decimal


class SupplierPaymentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    supplier_id: UUID
    amount: Decimal
    method: str
    method_label: str | None = None
    paid_at: datetime
    reference_no: str | None = None
    payment_number: str | None = None
    note: str | None = None
    paid_by: UUID | None = None
    payer_name: str | None = None
    status: str
    voided_at: datetime | None = None
    void_reason: str | None = None
    allocations: list[SupplierPaymentAllocationRead] = Field(default_factory=list)


class SupplierPaymentListRead(BaseModel):
    items: list[SupplierPaymentRead] = Field(default_factory=list)
    total: int = 0
    total_amount: Decimal = ZERO
    limit: int
    offset: int


class SupplierLedgerEntryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    date: datetime
    entry_type: str
    ref: str | None = None
    bill_id: UUID | None = None
    bill_number: str | None = None
    bill_type: str | None = None
    payment_id: UUID | None = None
    payment_number: str | None = None
    reference_no: str | None = None
    method: str | None = None
    debit: Decimal | None = None
    credit: Decimal | None = None
    balance: Decimal = ZERO
    balance_side: str = "zero"


class SupplierDetail(SupplierRead):
    total_billed: Decimal = ZERO
    total_paid: Decimal = ZERO
    outstanding: Decimal = ZERO
    advance: Decimal = ZERO
    bill_count: int = 0
    last_bill_date: datetime | None = None
    last_payment_date: datetime | None = None
    last_payment_amount: Decimal | None = None
    items: list[SupplierItemRead] = Field(default_factory=list)
    bills: list[SupplierBillRead] = Field(default_factory=list)
    payments: list[SupplierPaymentRead] = Field(default_factory=list)
    ledger: list[SupplierLedgerEntryRead] = Field(default_factory=list)
    ledger_total: int = 0
    ledger_total_debit: Decimal = ZERO
    ledger_total_credit: Decimal = ZERO
    ledger_closing_balance: Decimal = ZERO
    ledger_closing_side: str = "zero"


class VoidSupplierPaymentInput(BaseModel):
    reason: str = Field(min_length=1, max_length=500)


class SupplierPriceTrendPoint(BaseModel):
    date: str
    price: Decimal


class SupplierSpendTrendPoint(BaseModel):
    date: str
    amount: Decimal
    quantity: Decimal
    orders: int


class SupplierItemAnalytics(BaseModel):
    item_id: UUID
    name: str
    unit: str | None = None
    currency: str = "NPR"
    current_price: Decimal | None = None
    price_history: list[SupplierPriceTrendPoint] = Field(default_factory=list)
    spend_history: list[SupplierSpendTrendPoint] = Field(default_factory=list)
    total_spend: Decimal = ZERO
    total_quantity: Decimal = ZERO
    purchase_count: int = 0
