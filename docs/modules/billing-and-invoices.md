# Billing & Invoices — End-to-End Process

Status: documentation of the currently implemented behaviour.
Scope: `backend/app/modules/khata/`, `backend/app/modules/deliveries/`,
`backend/app/modules/accounting/`, `frontend/features/khata/`,
`frontend/app/(dashboard)/`, `backend/alembic/versions/`.

---

## 1. Vocabulary

| Term | Meaning in this project |
| --- | --- |
| Khata | The customer's running account (ledger). Delivered orders are debits, active payments are credits. |
| Invoice | A document issued for an **order**. One invoice per order, numbered `INV-<n>` by default. |
| Receipt | A document issued for a **payment** collected against one or more orders. Numbered `RCT-<n>` by default. |
| Bill template | Tenant-wide branding + numbering counters + default tax rate (`bill_templates`, one row per tenant). |
| Bill layout preset | A saved arrangement of document blocks (`bill_layouts`), with a separate default for invoices and receipts. |
| Snapshot | A frozen copy of the template's branding/images/tax data stored on an invoice or receipt when it is issued. |

Two different things are called "layout": the saved block arrangement (live, editable, applied at render time) and the legacy `layout` key inside old snapshots (ignored by the PDF renderer).

---

## 2. Code map

### Backend

| File | Role |
| --- | --- |
| `backend/app/modules/khata/router.py` | All `/api/v1/khata/...` endpoints (`:30-356`). |
| `backend/app/modules/khata/service.py` | `KhataService`: ledger, invoice issue/read, PDF data, payments, receipts, template/layout management. |
| `backend/app/modules/khata/repository.py` | Tenant-scoped queries, billable-order rules, invoice/layout persistence. |
| `backend/app/modules/khata/pdf.py` | ReportLab PDF renderer (`_render_document` at `:523`). |
| `backend/app/modules/khata/layout.py` | Block definitions, defaults, strict/lenient layout normalization. |
| `backend/app/modules/khata/models.py` | `LedgerEntry`, `LedgerAllocation`, `OrderInvoice`, `BillLayout`, `BillTemplate`. |
| `backend/app/modules/khata/schemas.py` | Request/response Pydantic models. |
| `backend/app/modules/deliveries/service.py` | Delivery → order status sync + automatic sale transaction. |
| `backend/app/modules/accounting/posting.py` | Double-entry posting of sales and receipts to the GL. |

### Frontend

| File | Role |
| --- | --- |
| `frontend/features/khata/api.ts` | Types, TanStack Query hooks, PDF download helpers. |
| `frontend/features/khata/components/BillDocument.tsx` | React rendering of invoices/receipts using the active layout. |
| `frontend/features/khata/components/BillPreview.tsx` | Sample-data wrapper for the settings preview. |
| `frontend/features/khata/components/BillLayoutDesigner.tsx` | Reorder blocks, enable per doc type, set alignment. |
| `frontend/features/khata/components/BillLayoutLibrary.tsx` | Create/rename/duplicate/delete presets, set defaults. |
| `frontend/features/khata/components/BillTemplateSettings.tsx` | Settings → Bill Format screen. |
| `frontend/features/khata/components/PdfViewer*.tsx`, `PdfPreviewModal.tsx` | Embedded server-generated PDF. |
| `frontend/features/khata/components/CustomerKhataDetail.tsx` | Ledger, Orders and Payments tabs; invoice/receipt entry points. |
| `frontend/features/khata/components/RecordPaymentModal.tsx` | Payment + receipt creation form. |
| `frontend/features/khata/components/DirectDeliveryModal.tsx` | Backdated delivery form with optional payment. |
| `frontend/app/(dashboard)/orders/[id]/invoice/page.tsx` | Full-page invoice viewer. |
| `frontend/app/(dashboard)/khata/receipts/[id]/page.tsx` | Full-page receipt viewer. |
| `frontend/app/(dashboard)/settings/bill-format/page.tsx` | Bill format settings route. |

---

## 3. Data model

```
customers 1───* orders 1───1 order_invoices          (one invoice per order)
                  │
                  *───1 deliveries                   (delivered_at = billable moment)
                  │
orders 1───* ledger_allocations *───1 ledger_entries  (payment → orders)
                                      │
                                      *─── receipt_snapshot (JSON, frozen)

bill_templates (1 per tenant) ─── bill_layouts (many presets, 2 default flags)
```

Key fields:

- `bill_templates` (`models.py:252-335`): `business_name`, `tax_id` (PAN/VAT), `address`, `phone`, `email`, `footer_note`, `invoice_number_prefix` (default `INV-`), `receipt_number_prefix` (default `RCT-`), `next_invoice_number`, `next_receipt_number`, `invoice_tax_rate` (default `0`), `logo_*`/`signature_*` blobs. `snapshot()` (`:304-335`) freezes these into base64-safe JSON, including the tax rate; **layout is deliberately not included**.
- `order_invoices` (`models.py:157-199`): `invoice_number`, `template_snapshot`, `data` JSON (editable items/tax/note), `created_by`, timestamps. Unique on `(tenant_id, order_id)`.
- `bill_layouts` (`models.py:202-249`): `name`, `layout` JSON, `is_default_invoice`, `is_default_receipt`; partial unique indexes guarantee at most one default per document type.
- `ledger_entries` (`models.py:42-108`): `amount`, `method`, `collected_at`, `payer_bill_no`, `receipt_number`, `receipt_snapshot`, `status` (`active`/`voided`), void metadata.
- `ledger_allocations` (`models.py:111-154`): how a payment is split across orders (`amount_applied`).
- `orders.amount_paid` and `orders.payment_status` are derived from the sum of active allocations.

Migration history (oldest → newest): `0019_khata` created ledger, allocations, invoices and templates; `0020_khata_layout` added template layout JSON; `0021_khata_invoice_tax` added `invoice_tax_rate`, `order_invoices.data`, `updated_at`; `0024_khata_payer_bill_no` added the payer's bill number; `0025_khata_bill_layouts` created presets and seeded one `Standard` preset per tenant; `0028_khata_receipts_in_ledger` backfilled receipt transactions into the GL; `0035_khata_direct_delivery` added `orders.source`; `0036_recovery_soft_delete` added soft-delete columns.

---

## 4. Stage 1 — Configure the bill format (before any document is issued)

Route: **Settings → Bill Format** (`/settings/bill-format`, owner-only sidebar link). Component: `BillTemplateSettings.tsx`.

1. `useBillTemplate()` → `GET /khata/settings/bill-template`; `useBillLayouts()` → `GET /khata/settings/bill-layouts` (`api.ts:429-459`).
2. Business details (name, PAN/VAT, address, phone, email, footer note), logo and signature uploads, and invoice/receipt number prefixes are edited locally, then **Save bill format** → `PUT /khata/settings/bill-template` (`service.update_template`, `service.py:1221-1240`). Logo/signature go through `POST /khata/settings/bill-template/{logo|signature}`; MIME whitelist (`png/jpeg/gif/webp`) and 3 MB cap are enforced in the service (`service.py:1242-1257`).
3. A **layout preset** is a list of nine blocks in a specific order (`layout.py:33-43`):

   | Block | Applies to | Alignable | Default align |
   | --- | --- | --- | --- |
   | `branding` | both | yes | left |
   | `document_meta` | both | yes | left |
   | `customer` | both | yes | left |
   | `order_status` | invoice only | no | left |
   | `items` / applied orders | both | no | left |
   | `totals` | both | yes | right |
   | `notes` | both | no | left |
   | `footer_note` | both | yes | center |
   | `signature` | invoice only | yes | left |

   Each block carries `enabled: {invoice: bool, receipt: bool}`. `normalize_layout` (`layout.py:74-141`) validates on save (strict mode) and fills missing/new blocks on read (lenient mode), so newly introduced blocks appear automatically in older presets.
4. `BillLayoutDesigner` reorders blocks (drag or up/down), toggles them per document type and sets alignment; `BillLayoutLibrary` creates/renames/duplicates/deletes presets and assigns **Use for all invoices** / **Use for all receipts** → `POST /khata/settings/bill-layouts/{id}/default` with `doc_type`. Deleting a default or the last preset is rejected (`service.py:1392-1402`).
5. The live preview (`BillPreview` → `BillDocument`) uses sample data and the same layout JSON as the renderer, so what the user sees matches the generated documents.
6. All layout/template endpoints require `MANAGE_BILL_TEMPLATE`. If a tenant has no presets, a `Standard` preset is seeded lazily from the template's legacy layout or the code default (`service.py:1287-1322`).

---

## 5. Stage 2 — An order becomes billable

Two paths:

1. **Normal order**: delivery marked `delivered` → `DeliveryService.update_status` (`deliveries/service.py:320-348`) sets `delivered_at`, syncs `Order.status = "delivered"` and creates a `sale` transaction with `amount = order.total_amount` (`deliveries/service.py:390-412`). `PostingService.post_transaction` debits receivables, credits sales (plus VAT output if `tax_amount` is set) and, where cost can be resolved, records COGS (`accounting/posting.py:620-675`).
2. **Past delivery from khata**: **Add past delivery** in the customer detail opens `DirectDeliveryModal`; `POST /khata/customers/{id}/delivered-orders` (`record_direct_delivery`, `service.py:657-868`) creates the order with `source = "khata_direct"`, order items, stock decrement, a `Delivery`, and a backdated sale transaction (`external_id = khata-direct-sale:<order_id>`), plus an optional payment/receipt in the same call.

`BILLABLE_STATUSES = {"delivered"}` (`repository.py:26`): only delivered orders are debits in the customer ledger and can receive khata payments. Invoice issue is slightly looser — any status except `draft`/`cancelled` (`service.py:1083-1084`).

---

## 6. Stage 3 — Invoice issuance (lazy, on first read)

Trigger: `GET /api/v1/khata/orders/{order_id}/invoice` (`router.py:206-215`) → `KhataService.get_invoice` (`service.py:1081-1172`). Also triggered implicitly by the PDF endpoint.

1. Load the order with items and customer; reject `draft`/`cancelled`.
2. If no `order_invoices` row exists:
   - Get/create the tenant template, build `number = template.invoice_number_prefix + template.next_invoice_number`, increment the counter.
   - Freeze `template.snapshot()`.
   - Seed `order_invoices.data` from the current order items, the template's `invoice_tax_rate` and `order.notes`. This document data is editable independently of the order and the khata ledger.
   - Insert with `created_by = current user` (JSON/multipart requests pass the user id from the route).
3. Read `invoice.data`: produce `InvoiceItemRead` rows, `subtotal = sum(item.amount)`, `tax_rate`, `tax_amount = round(subtotal × rate / 100, 2)`, `total_amount = subtotal + tax_amount`. Legacy rows without `data` fall back to live order items and totals.
4. Return `InvoiceRead` with order status/payment status, `amount_paid`, customer fields, note, items, tax figures and the frozen `snapshot` (`schemas.py:386-405`).
5. Because the unique key is `(tenant_id, order_id)`, repeated reads are idempotent: the first viewer creates the invoice, everyone afterwards reads the same number and snapshot.

Frontend: `useInvoice(orderId)` (`api.ts:372-378`), full page `/orders/[id]/invoice`. Entry points: Orders list **Invoice** button, khata **Orders** tab **Invoice** button, or a ledger invoice reference (opens the PDF modal).

---

## 7. Stage 4 — Invoice PDF generation

Trigger: `GET /api/v1/khata/orders/{order_id}/invoice/pdf` (`router.py:218-235`).

1. The router calls `get_invoice()` first — both to self-heal a missing invoice and to obtain the number for the filename.
2. `KhataService.invoice_pdf` (`service.py:1174-1213`) loads the order and invoice, builds the flattened payload: number, order ref, issue date, live customer fields, order status/payment status, `order.total_amount`, `order.amount_paid`, `order.notes` and **live order items**.
3. `_resolved_snapshot()` (`service.py:1009-1040`) merges the frozen snapshot with the current template **only for empty keys**; layout keys are excluded.
4. `get_default_layout("invoice")` (`service.py:1287-1300`) returns the tenant's current default invoice preset, normalized.
5. `pdf.render_invoice_pdf` (`pdf.py:581-595`) → `_render_document`:
   - A4 `SimpleDocTemplate`, margins 0.7 in horizontal / 0.6 in vertical.
   - Dark-green title band, "Invoice"; then blocks in saved order.
   - Per-block renderer (`pdf.py:161-478`): branding (logo + business name + PAN/VAT), document meta, customer, order status, item table, totals, notes, footer note, signature.
   - Disabled blocks are skipped; `center`/`right` alignment is applied to flowables with an `hAlign` attribute.
   - Fixed disclaimer: "This is a computer-generated document issued by Factoryze Tech."
   - No watermark for invoices; receipts can be watermarked `VOIDED`.
6. Response is the raw PDF bytes with `Content-Type: application/pdf` and `Content-Disposition: inline; filename="<invoice_number>.pdf"`.
7. **Important**: the PDF uses live order data, not `order_invoices.data`, and has no tax row. `InvoiceRead.total_amount` (which includes tax) can therefore differ from the PDF `Total` (`order.total_amount`), and `tax_rate`/`tax_amount` are not printed. No currency symbol or amount-in-words is rendered; `_money` simply formats numbers with commas and two decimals.

Frontend rendering has two parallel paths:

- **React preview**: `BillDocument` with `docType="invoice"` renders the same blocks, flags and alignment as a styled HTML document (`BillDocument.tsx:278-322`). It uses `useInvoice` data plus `useBillTemplate` branding and the default layout from `useDefaultBillLayout('invoice')`.
- **Server PDF**: `PdfViewerWindow` fetches the blob (`apiClient.getBlob`) and embeds `@react-pdf-viewer/core` with the default toolbar (zoom, page navigation, print, download). `PdfPreviewModal` is the modal variant used from khata. Downloads use `downloadInvoicePdf(orderId)` → `apiClient.download` with an `invoice-<id>.pdf` fallback name.

---

## 8. Stage 5 — Payment collection and receipt generation

Trigger: **Record payment** in the customer detail → `RecordPaymentModal` → `POST /api/v1/khata/payments` (`router.py:139-148`) → `KhataService.record_payment` (`service.py:600-655`).

1. Validate customer/tenant, `amount > 0`, method in `cash|bank_transfer|cheque|esewa|khalti|other`, note ≤ 500 chars; default `collected_at` to now.
2. Require at least one delivered order for the customer.
3. Allocate the payment:
   - **Default**: FIFO, oldest outstanding order first (`_allocate`, `service.py:870-889`).
   - **Manual**: `allocations[]`; rejects duplicates, non-billable orders, over-allocation per order and a total above the payment (`_manual_allocate`, `service.py:891-914`).
   - Each allocation increments `orders.amount_paid`; `_recompute_payment_status` derives `unpaid`/`partial`/`paid`.
4. If `generate_receipt` (default `true`): `receipt_number = template.receipt_number_prefix + template.next_receipt_number`, counter incremented; the template snapshot is frozen into `ledger_entries.receipt_snapshot`. With `false`, both stay null.
5. Insert the `LedgerEntry` (`status = "active"`) and `LedgerAllocation` rows, then `_post_receipt_to_ledger`:
   - Creates a `Transaction(type="receipt", amount, currency="NPR", transaction_date=collected_at, external_id="khata-receipt:<entry_id>")`; idempotent on that external id.
   - GL posting debits cash/bank (chosen by method) and credits the customer receivable; a receipt voucher is created with `reference = external_id` (`accounting/posting.py:766-791`). Receipts never hit revenue.
   - Monthly finance rollup is recalculated; a failure there is swallowed so payment recording still succeeds.
6. A notification is raised and the frontend invalidates `khata` + `orders` query keys.

Past deliveries can include a nested `payment` object and follow the same numbering/snapshot/allocation path (`service.py:825-852`).

### Receipt documents

- `GET /khata/receipts/{entry_id}` (`MANAGE_KHATA` only) → `ReceiptRead`: payment fields, frozen `snapshot`, allocations with order refs and amounts (`service.py:982-1007`).
- `GET /khata/receipts/{entry_id}/pdf` (`VIEW_ALL` or `MANAGE_KHATA`) → `receipt_pdf` (`service.py:1042-1077`): flattens the entry, resolves the snapshot (filling only missing keys from the live template) and the current default **receipt** layout, then calls `pdf.render_receipt_pdf`. Header: `inline; filename="receipt.pdf"`.
- Receipt PDF blocks show the amount, method and collection date in the totals block, the note and collector, and one "Applied to orders" section per allocation with that order's items. Voided receipts get a diagonal `VOIDED` watermark.
- Frontend: embedded PDF via `PdfPreviewModal` (khata) or `PdfViewer` on `/khata/receipts/[id]`; `downloadReceiptPdf(id)` for direct download. The full-page viewer additionally renders `BillDocument docType="receipt"`.

### Voiding

`POST /khata/payments/{entry_id}/void` with a reason is **owner/superadmin only** (`service.py:931-960`). It marks the entry `voided`, subtracts every allocation from the orders (recomputing payment status), and posts a reversing GL receipt (`_reverse_receipt_in_ledger`, `service.py:427-476`). Voided payments disappear from the customer ledger and from `total_paid`, but remain visible (and voided-watermarked) in the Payments tab and receipt PDF. `DELETE /khata/payments/{entry_id}` routes through the recovery soft-delete flow instead.

---

## 9. Stage 6 — How documents feed the khata ledger and UI

`GET /khata/customers/{id}` → `customer_detail` (`service.py:165-250`) builds the account:

1. `_build_ledger` (`service.py:296-378`): one **debit** row per delivered order, dated by `delivered_at` (fallback `created_at`), with its `invoice_number`; one **credit** row per active payment, dated by `collected_at`. Voided payments are excluded. Rows are sorted oldest → newest (invoices first when dates tie) and a running balance is computed over **all** rows.
2. Filters (search/date/type/method) narrow the visible rows but do not recompute the running balances; `ledger_total`, `ledger_total_debit`, `ledger_total_credit`, `ledger_closing_balance` and `ledger_closing_side` describe the whole filtered ledger, independent of the returned page.
3. Pagination is reverse: page 1 returns the newest entries; each returned page is ordered oldest → newest, so the bottom row of page 1 equals the current balance.
4. `LedgerTable` renders rows and the whole-ledger totals; invoice refs open the invoice PDF, payment refs open the receipt PDF. CSV export uses the displayed rows plus the totals row.
5. **Maximize table** opens a full-screen modal fed by `useCustomerFullLedger` → `GET /khata/customers/{id}?ledger_sort=asc` with no limit/offset and no filters — the complete ledger regardless of page or row size.

---

## 10. API reference (billing/invoice subset)

All paths are prefixed with `/api/v1`.

| Method | Path | Permission | Purpose |
| --- | --- | --- | --- |
| GET | `/khata/customers/{id}` | `VIEW_ALL` or `MANAGE_KHATA` | Customer detail, orders, payments, ledger + totals. |
| POST | `/khata/customers/{id}/delivered-orders` | `MANAGE_KHATA` | Record a past delivery (+ optional payment/receipt). |
| POST | `/khata/payments` | `MANAGE_KHATA` | Collect a payment, allocate, number/freeze a receipt. |
| POST | `/khata/payments/{id}/void` | owner/superadmin | Void a payment and reverse its GL receipt. |
| GET | `/khata/receipts/{id}` | `MANAGE_KHATA` | Receipt JSON with frozen snapshot and allocations. |
| GET | `/khata/receipts/{id}/pdf` | `VIEW_ALL` or `MANAGE_KHATA` | Receipt PDF (`inline`, `receipt.pdf`). |
| GET | `/khata/orders/{id}/invoice` | `VIEW_ALL` or `MANAGE_KHATA` | Issue on first read; return `InvoiceRead`. |
| GET | `/khata/orders/{id}/invoice/pdf` | `VIEW_ALL` or `MANAGE_KHATA` | Invoice PDF (`inline`, `<invoice_number>.pdf`). |
| GET/PUT | `/khata/settings/bill-template` | `MANAGE_BILL_TEMPLATE` | Read/update branding, prefixes, counters, tax rate. |
| POST | `/khata/settings/bill-template/{logo\|signature}` | `MANAGE_BILL_TEMPLATE` | Upload image asset. |
| GET/POST | `/khata/settings/bill-layouts` | `MANAGE_BILL_TEMPLATE` | List/create layout presets. |
| PUT/DELETE | `/khata/settings/bill-layouts/{id}` | `MANAGE_BILL_TEMPLATE` | Rename/edit/delete a preset. |
| POST | `/khata/settings/bill-layouts/{id}/default` | `MANAGE_BILL_TEMPLATE` | Set default for `invoice` or `receipt`. |

---

## 11. Known gaps and gotchas

1. **Tax is half-wired.** `invoice_tax_rate` seeds `order_invoices.data.tax_rate` and `InvoiceRead` computes `tax_amount`, but the PDF has no tax line and uses `order.total_amount`; no `Transaction.tax_amount` is set on delivery, so khata invoice tax never produces VAT output in the GL. VAT reports come only from manually recorded/imported transactions with tax amounts.
2. **Editable invoice data has no API.** `InvoiceUpdate` and `Permissions.MANAGE_INVOICES` are declared but unused; `order_invoices.data` is only editable through the admin/FastAdmin path, and even then the PDF ignores it.
3. **`invoice_tax_rate` is missing from the settings GET response.** `_template_read` (`service.py:1259-1283`) does not include it, so clients read back the schema default `0` even after a PUT.
4. **Layout changes apply retroactively.** Layout is resolved from the current default preset at render time, and legacy `layout` keys inside snapshots are ignored; editing a default changes the appearance of old invoices and receipts too. The frozen part of a document is its *content* (branding, images, tax rate), not its arrangement.
5. **Number counters are plain increments** on the template row (no row lock), and invoice numbers are not unique-constrained on their own — uniqueness is per order.
6. **Receipt JSON and receipt PDF permissions differ** (`MANAGE_KHATA` vs `VIEW_ALL` or `MANAGE_KHATA`); the default `admin` role lacks `MANAGE_BILL_TEMPLATE`, so bill-format settings are effectively owner-only unless roles are customized.
7. **Two rendering paths can drift**: the React `BillDocument` and ReportLab PDF implement the same block list independently; both follow the saved layout but must be kept in sync when blocks are added.
8. **Invoice eligibility is looser than payment eligibility**: invoices can be issued for any non-draft/non-cancelled order, while payments require `status == "delivered"`.

---

## 12. Where to look when verifying changes

- Backend tests: `backend/app/tests/test_khata.py` (ledger, payments, receipts, PDF data), `backend/app/tests/test_bill_layouts.py` (layout normalization, presets, retroactive layout behaviour), accounting tests for GL posting.
- Useful commands (from `backend/README.md`): `pytest -q`, `ruff check app`.
- Frontend checks (from `frontend/package.json`): `npm run lint`, `npx tsc --noEmit`.
