from datetime import date
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Response, UploadFile, status

from app.core.dependencies import get_current_tenant_id, get_current_user_id, get_db
from app.core.paginator import pagination_params
from app.core.permissions import Permissions, require_any_permission, require_permission
from app.modules.khata.schemas import (
    BillLayoutPresetCreate,
    BillLayoutPresetRead,
    BillLayoutPresetUpdate,
    BillTemplateRead,
    BillTemplateUpdate,
    CustomerKhataDetail,
    DirectDeliveryInput,
    DirectDeliveryResult,
    InvoiceRead,
    KhataCustomerSummary,
    PaymentListRead,
    PaymentRead,
    ReceiptRead,
    RecordPaymentInput,
    SetBillLayoutDefaultInput,
    VoidPaymentInput,
)
from app.modules.khata.service import KhataService

router = APIRouter(prefix="/khata", tags=["khata"])


async def _service(db, tenant_id: UUID, user_id=None) -> KhataService:
    return KhataService(db, tenant_id, user_id)


@router.get("/customers", response_model=list[KhataCustomerSummary])
async def list_customers(
    search: str | None = None,
    city: str | None = None,
    balance_status: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    _=Depends(require_any_permission(Permissions.VIEW_ALL, Permissions.MANAGE_KHATA)),
):
    service = await _service(db, tenant_id)
    return await service.list_customers(
        search=search,
        city=city,
        balance_status=balance_status,
        date_from=date_from,
        date_to=date_to,
    )


@router.get("/customers/{customer_id}", response_model=CustomerKhataDetail)
async def customer_khata(
    customer_id: UUID,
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
    _=Depends(require_any_permission(Permissions.VIEW_ALL, Permissions.MANAGE_KHATA)),
):
    service = await _service(db, tenant_id)
    return await service.customer_detail(
        customer_id,
        date_from=date_from,
        date_to=date_to,
        entry_type=entry_type,
        method=method,
        search=search,
        ledger_limit=ledger_limit,
        ledger_offset=ledger_offset,
        ledger_sort=ledger_sort,
    )


@router.post(
    "/customers/{customer_id}/delivered-orders",
    response_model=DirectDeliveryResult,
    status_code=status.HTTP_201_CREATED,
)
async def record_direct_delivery(
    customer_id: UUID,
    data: DirectDeliveryInput,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(require_permission(Permissions.MANAGE_KHATA)),
):
    """Record a direct/backdated delivery (and optional payment) in the khata.

    Creates a real delivered order + delivery + stock issue + sale posting so
    the entry shows up in orders, deliveries, inventory, accounting and the
    customer's running ledger.
    """
    service = await _service(db, tenant_id, user_id)
    return await service.record_direct_delivery(customer_id, data)


@router.get("/payments", response_model=PaymentListRead)
async def list_payments(
    pagination: tuple[int, int] = Depends(pagination_params),
    customer_id: UUID | None = None,
    route_id: UUID | None = None,
    method: str | None = None,
    status: str | None = None,
    search: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    _=Depends(require_any_permission(Permissions.VIEW_ALL, Permissions.MANAGE_KHATA)),
):
    limit, offset = pagination
    service = await _service(db, tenant_id)
    return await service.list_payments(
        limit,
        offset,
        customer_id=customer_id,
        route_id=route_id,
        method=method,
        status=status,
        search=search,
        date_from=date_from,
        date_to=date_to,
    )


@router.post("/payments", response_model=PaymentRead, status_code=status.HTTP_201_CREATED)
async def record_payment(
    data: RecordPaymentInput,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(require_permission(Permissions.MANAGE_KHATA)),
):
    service = await _service(db, tenant_id, user_id)
    return await service.record_payment(data)


@router.post("/payments/{entry_id}/void", response_model=PaymentRead)
async def void_payment(
    entry_id: UUID,
    data: VoidPaymentInput,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(require_permission(Permissions.MANAGE_KHATA)),
):
    """Reverse a recorded payment. Owner only — enforced inside the service."""
    service = await _service(db, tenant_id, user_id)
    return await service.void_payment(entry_id, data.reason)


@router.delete("/payments/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_payment(
    entry_id: UUID,
    reason: str | None = None,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(require_permission(Permissions.MANAGE_KHATA)),
):
    """Move a payment to Recovery; it can be restored or purged there."""
    service = await _service(db, tenant_id, user_id)
    await service.delete_payment(entry_id, reason)


@router.get("/receipts/{entry_id}", response_model=ReceiptRead)
async def get_receipt(
    entry_id: UUID,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    _=Depends(require_permission(Permissions.MANAGE_KHATA)),
):
    service = await _service(db, tenant_id)
    return await service.get_receipt(entry_id)


@router.get("/receipts/{entry_id}/pdf")
async def get_receipt_pdf(
    entry_id: UUID,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    _=Depends(require_any_permission(Permissions.VIEW_ALL, Permissions.MANAGE_KHATA)),
):
    service = await _service(db, tenant_id)
    pdf_bytes = await service.receipt_pdf(entry_id)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": 'inline; filename="receipt.pdf"'},
    )


@router.get("/orders/{order_id}/invoice", response_model=InvoiceRead)
async def get_invoice(
    order_id: UUID,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(require_any_permission(Permissions.VIEW_ALL, Permissions.MANAGE_KHATA)),
):
    service = await _service(db, tenant_id, user_id)
    return await service.get_invoice(order_id, user_id)


@router.get("/orders/{order_id}/invoice/pdf")
async def get_invoice_pdf(
    order_id: UUID,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(require_any_permission(Permissions.VIEW_ALL, Permissions.MANAGE_KHATA)),
):
    service = await _service(db, tenant_id, user_id)
    invoice = await service.get_invoice(order_id, user_id)
    pdf_bytes = await service.invoice_pdf(order_id)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{invoice.invoice_number}.pdf"'
        },
    )


@router.get("/settings/bill-template", response_model=BillTemplateRead)
async def get_bill_template(
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    _=Depends(require_any_permission(Permissions.MANAGE_BILL_TEMPLATE, Permissions.MANAGE_SETTINGS, Permissions.VIEW_ALL)),
):
    service = await _service(db, tenant_id)
    return await service.get_template_read()


@router.put("/settings/bill-template", response_model=BillTemplateRead)
async def update_bill_template(
    data: BillTemplateUpdate,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(require_any_permission(Permissions.MANAGE_BILL_TEMPLATE, Permissions.MANAGE_SETTINGS)),
):
    service = await _service(db, tenant_id, user_id)
    return await service.update_template(data)


async def _upload_image(
    db,
    tenant_id: UUID,
    user_id,
    kind: str,
    file: UploadFile,
) -> BillTemplateRead:
    content = await file.read()
    if not content:
        from app.shared.exceptions import ValidationError

        raise ValidationError("Uploaded file is empty")
    service = await _service(db, tenant_id, user_id)
    return await service.upload_image(kind, file.content_type or "image/png", content)


@router.post("/settings/bill-template/logo", response_model=BillTemplateRead)
async def upload_logo(
    file: UploadFile,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(require_permission(Permissions.MANAGE_BILL_TEMPLATE)),
):
    return await _upload_image(db, tenant_id, user_id, "logo", file)


@router.post("/settings/bill-template/signature", response_model=BillTemplateRead)
async def upload_signature(
    file: UploadFile,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    user_id=Depends(get_current_user_id),
    _=Depends(require_permission(Permissions.MANAGE_BILL_TEMPLATE)),
):
    return await _upload_image(db, tenant_id, user_id, "signature", file)


@router.get("/settings/bill-layouts", response_model=list[BillLayoutPresetRead])
async def list_bill_layouts(
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    _=Depends(require_permission(Permissions.MANAGE_BILL_TEMPLATE)),
):
    service = await _service(db, tenant_id)
    return await service.list_bill_layouts()


@router.post(
    "/settings/bill-layouts",
    response_model=BillLayoutPresetRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_bill_layout(
    data: BillLayoutPresetCreate,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    _=Depends(require_permission(Permissions.MANAGE_BILL_TEMPLATE)),
):
    service = await _service(db, tenant_id)
    return await service.create_bill_layout(data)


@router.put("/settings/bill-layouts/{preset_id}", response_model=BillLayoutPresetRead)
async def update_bill_layout(
    preset_id: UUID,
    data: BillLayoutPresetUpdate,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    _=Depends(require_permission(Permissions.MANAGE_BILL_TEMPLATE)),
):
    service = await _service(db, tenant_id)
    return await service.update_bill_layout(preset_id, data)


@router.delete("/settings/bill-layouts/{preset_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_bill_layout(
    preset_id: UUID,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    _=Depends(require_permission(Permissions.MANAGE_BILL_TEMPLATE)),
):
    service = await _service(db, tenant_id)
    await service.delete_bill_layout(preset_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/settings/bill-layouts/{preset_id}/default", response_model=BillLayoutPresetRead)
async def set_bill_layout_default(
    preset_id: UUID,
    data: SetBillLayoutDefaultInput,
    db=Depends(get_db),
    tenant_id=Depends(get_current_tenant_id),
    _=Depends(require_permission(Permissions.MANAGE_BILL_TEMPLATE)),
):
    service = await _service(db, tenant_id)
    return await service.set_default_bill_layout(preset_id, data)