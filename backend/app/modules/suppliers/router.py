from datetime import date
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, status

from app.core.dependencies import get_current_tenant_id, get_current_user_id, get_db
from app.core.paginator import pagination_params
from app.core.permissions import Permissions, require_any_permission, require_permission
from app.modules.suppliers.schemas import (
    SupplierBillCreate,
    SupplierBillRead,
    SupplierBillUpdate,
    SupplierCreate,
    SupplierDetail,
    SupplierItemAnalytics,
    SupplierItemCreate,
    SupplierItemRead,
    SupplierItemUpdate,
    SupplierPaymentCreate,
    SupplierPaymentListRead,
    SupplierPaymentRead,
    SupplierPriceCreate,
    SupplierPriceRead,
    SupplierRead,
    SupplierSummary,
    SupplierUpdate,
    VoidSupplierPaymentInput,
)
from app.modules.suppliers.service import SupplierService

router = APIRouter(prefix="/suppliers", tags=["suppliers"])

READ = require_any_permission(Permissions.VIEW_ALL, Permissions.MANAGE_SUPPLIERS)
WRITE = require_permission(Permissions.MANAGE_SUPPLIERS)


async def _service(db, tenant_id: UUID, user_id=None) -> SupplierService:
    return SupplierService(db, tenant_id, user_id)


@router.get("", response_model=list[SupplierSummary])
async def list_suppliers(
    search: str | None = None,
    city: str | None = None,
    balance_status: str | None = None,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    _=Depends(READ),
):
    service = await _service(db, tenant_id)
    return await service.list_suppliers(search=search, city=city, balance_status=balance_status)


@router.post("", response_model=SupplierRead, status_code=status.HTTP_201_CREATED)
async def create_supplier(
    data: SupplierCreate,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(WRITE),
):
    service = await _service(db, tenant_id, user_id)
    return await service.create_supplier(data)


@router.get("/payments", response_model=SupplierPaymentListRead)
async def list_payments(
    pagination: tuple[int, int] = Depends(pagination_params),
    supplier_id: UUID | None = None,
    method: str | None = None,
    status: str | None = None,
    search: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    _=Depends(READ),
):
    limit, offset = pagination
    service = await _service(db, tenant_id)
    return await service.list_payments(
        supplier_id=supplier_id,
        method=method,
        status=status,
        search=search,
        date_from=date_from,
        date_to=date_to,
        limit=limit,
        offset=offset,
    )


@router.post("/payments", response_model=SupplierPaymentRead, status_code=status.HTTP_201_CREATED)
async def record_payment(
    data: SupplierPaymentCreate,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(WRITE),
):
    service = await _service(db, tenant_id, user_id)
    return await service.record_payment(data)


@router.post("/payments/{payment_id}/void", response_model=SupplierPaymentRead)
async def void_payment(
    payment_id: UUID,
    data: VoidSupplierPaymentInput,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(WRITE),
):
    service = await _service(db, tenant_id, user_id)
    return await service.void_payment(payment_id, data.reason)


@router.delete("/payments/{payment_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_payment(
    payment_id: UUID,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(WRITE),
):
    service = await _service(db, tenant_id, user_id)
    await service.delete_payment(payment_id)


@router.post("/bills", response_model=SupplierBillRead, status_code=status.HTTP_201_CREATED)
async def create_bill(
    data: SupplierBillCreate,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(WRITE),
):
    service = await _service(db, tenant_id, user_id)
    return await service.create_bill(data)


@router.put("/bills/{bill_id}", response_model=SupplierBillRead)
async def update_bill(
    bill_id: UUID,
    data: SupplierBillUpdate,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(WRITE),
):
    service = await _service(db, tenant_id, user_id)
    return await service.update_bill(bill_id, data)


@router.delete("/bills/{bill_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_bill(
    bill_id: UUID,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(WRITE),
):
    service = await _service(db, tenant_id, user_id)
    await service.delete_bill(bill_id)


@router.get("/{supplier_id}", response_model=SupplierDetail)
async def supplier_detail(
    supplier_id: UUID,
    date_from: date | None = None,
    date_to: date | None = None,
    entry_type: str | None = None,
    method: str | None = None,
    search: str | None = None,
    ledger_limit: int | None = None,
    ledger_offset: int = 0,
    ledger_sort: Literal["asc", "desc"] = "desc",
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    _=Depends(READ),
):
    service = await _service(db, tenant_id)
    return await service.supplier_detail(
        supplier_id,
        date_from=date_from,
        date_to=date_to,
        entry_type=entry_type,
        method=method,
        search=search,
        ledger_limit=ledger_limit,
        ledger_offset=ledger_offset,
        ledger_sort=ledger_sort,
    )


@router.put("/{supplier_id}", response_model=SupplierRead)
async def update_supplier(
    supplier_id: UUID,
    data: SupplierUpdate,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(WRITE),
):
    service = await _service(db, tenant_id, user_id)
    return await service.update_supplier(supplier_id, data)


@router.delete("/{supplier_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_supplier(
    supplier_id: UUID,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(WRITE),
):
    service = await _service(db, tenant_id, user_id)
    await service.delete_supplier(supplier_id)


@router.get("/{supplier_id}/items", response_model=list[SupplierItemRead])
async def list_items(
    supplier_id: UUID,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    _=Depends(READ),
):
    service = await _service(db, tenant_id)
    return await service.list_items(supplier_id)


@router.post(
    "/{supplier_id}/items",
    response_model=SupplierItemRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_item(
    supplier_id: UUID,
    data: SupplierItemCreate,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(WRITE),
):
    service = await _service(db, tenant_id, user_id)
    return await service.create_item(supplier_id, data)


@router.put("/{supplier_id}/items/{item_id}", response_model=SupplierItemRead)
async def update_item(
    supplier_id: UUID,
    item_id: UUID,
    data: SupplierItemUpdate,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(WRITE),
):
    service = await _service(db, tenant_id, user_id)
    return await service.update_item(supplier_id, item_id, data)


@router.delete("/{supplier_id}/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_item(
    supplier_id: UUID,
    item_id: UUID,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(WRITE),
):
    service = await _service(db, tenant_id, user_id)
    await service.delete_item(supplier_id, item_id)


@router.get("/{supplier_id}/items/{item_id}/prices", response_model=list[SupplierPriceRead])
async def list_prices(
    supplier_id: UUID,
    item_id: UUID,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    _=Depends(READ),
):
    service = await _service(db, tenant_id)
    return await service.list_prices(supplier_id, item_id)


@router.post(
    "/{supplier_id}/items/{item_id}/prices",
    response_model=SupplierPriceRead,
    status_code=status.HTTP_201_CREATED,
)
async def add_price(
    supplier_id: UUID,
    item_id: UUID,
    data: SupplierPriceCreate,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(WRITE),
):
    service = await _service(db, tenant_id, user_id)
    return await service.add_price(supplier_id, item_id, data)


@router.post(
    "/{supplier_id}/items/{item_id}/prices/{price_id}/activate",
    response_model=SupplierPriceRead,
)
async def activate_price(
    supplier_id: UUID,
    item_id: UUID,
    price_id: UUID,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(WRITE),
):
    service = await _service(db, tenant_id, user_id)
    return await service.activate_price(supplier_id, item_id, price_id)


@router.delete(
    "/{supplier_id}/items/{item_id}/prices/{price_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_price(
    supplier_id: UUID,
    item_id: UUID,
    price_id: UUID,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(WRITE),
):
    service = await _service(db, tenant_id, user_id)
    await service.delete_price(supplier_id, item_id, price_id)


@router.get(
    "/{supplier_id}/items/{item_id}/analytics",
    response_model=SupplierItemAnalytics,
)
async def item_analytics(
    supplier_id: UUID,
    item_id: UUID,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    _=Depends(READ),
):
    service = await _service(db, tenant_id)
    return await service.item_analytics(supplier_id, item_id)


@router.get("/{supplier_id}/bills", response_model=list[SupplierBillRead])
async def list_bills(
    supplier_id: UUID,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    _=Depends(READ),
):
    service = await _service(db, tenant_id)
    return await service.list_bills(supplier_id)
