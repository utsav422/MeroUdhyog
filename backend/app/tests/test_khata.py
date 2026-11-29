import asyncio
import uuid
from datetime import date, datetime, timedelta

import pytest
from sqlalchemy import select

from app.core.security import create_access_token


async def _register(client, slug):
    email = f"{slug}@test.com"
    r = await client.post(
        "/api/v1/auth/register",
        json={
            "tenant_name": slug.title(),
            "tenant_slug": slug,
            "email": email,
            "password": "Sup3rSecret!2026",
            "full_name": "Test Owner",
        },
    )
    assert r.status_code == 201, r.text
    return r.json()


async def _create_role_user(tenant_id, role, email):
    from app.core.database import get_session
    from app.core.security import get_password_hash
    from app.modules.users.models import User

    async with get_session() as session:
        user = User(
            tenant_id=tenant_id,
            email=email,
            hashed_password=get_password_hash("Sup3rSecret!2026"),
            full_name=role.title(),
            role=role,
        )
        session.add(user)
        await session.flush()
        user_id = user.id
    return user_id


async def _create_product(client, name):
    r = await client.post(
        "/api/v1/products",
        json={
            "name": name,
            "variants": [
                {
                    "name": "Default",
                    "sku": f"VAR-{name}",
                    "stock_quantity": 100,
                    "prices": [{"price": "10.00"}],
                }
            ],
        },
    )
    assert r.status_code == 201, r.text
    return r.json()


async def _create_customer(client, name="Acme", **extra):
    payload = {"name": name, "email": f"{name.lower()}{uuid.uuid4().hex[:6]}@acme.com"}
    payload.update(extra)
    r = await client.post("/api/v1/customers", json=payload)
    assert r.status_code == 201, r.text
    return r.json()


async def _create_order(client, product, customer=None):
    payload = {
        "customer_id": customer["id"] if customer else None,
        "delivery_address": "123 Main St",
        "items": [
            {
                "product_id": product["id"],
                "variant_id": product["variants"][0]["id"],
                "quantity": "2.00",
                "unit_price": "10.00",
            }
        ],
    }
    r = await client.post("/api/v1/orders", json=payload)
    assert r.status_code == 201, r.text
    return r.json()


async def _place_order(client, order_id):
    r = await client.patch(f"/api/v1/orders/{order_id}", json={"status": "confirmed"})
    assert r.status_code == 200, r.text
    return r.json()


async def _deliver_order(order_id):
    """Mark an order delivered so it becomes billable in khata.

    The order's own workflow only reaches 'ready'; 'delivered' is owned by the
    delivery lifecycle, so tests flip it directly on the row.
    """
    from app.core.database import get_session
    from app.modules.orders.models import Order

    async with get_session() as session:
        order = (
            await session.execute(select(Order).where(Order.id == order_id))
        ).scalar_one()
        order.status = "delivered"
        await session.commit()


async def _pay(
    client,
    customer_id,
    amount,
    method="cash",
    allocations=None,
    generate_receipt=True,
    payer_bill_no=None,
):
    payload = {
        "customer_id": customer_id,
        "amount": amount,
        "method": method,
        "generate_receipt": generate_receipt,
    }
    if allocations is not None:
        payload["allocations"] = allocations
    if payer_bill_no is not None:
        payload["payer_bill_no"] = payer_bill_no
    r = await client.post("/api/v1/khata/payments", json=payload)
    response = r.json()
    assert r.status_code == 201, response
    return response


async def _setup_two_orders(client, product, customer):
    order_a = await _create_order(client, product, customer)
    await asyncio.sleep(0.02)
    order_b = await _create_order(client, product, customer)
    await _place_order(client, order_a["id"])
    await _place_order(client, order_b["id"])
    await _deliver_order(order_a["id"])
    await _deliver_order(order_b["id"])
    return order_a, order_b


def _customer_summary(customers, customer_id):
    return next(c for c in customers if c["customer_id"] == customer_id)


@pytest.mark.asyncio
async def test_collector_role_khata_access(client):
    tokens = await _register(client, f"t{uuid.uuid4().hex[:6]}")
    tenant_id = tokens["tenant_id"]
    collector_id = await _create_role_user(
        tenant_id, "collector", f"c{uuid.uuid4().hex[:6]}@test.com"
    )
    client.cookies["access_token"] = create_access_token(collector_id, tenant_id)

    r = await client.get("/api/v1/khata/customers")
    assert r.status_code == 200

    # A collector settles khata, but cannot manage the catalog.
    r = await client.post("/api/v1/orders", json={"items": []})
    assert r.status_code == 403

    # The bill format is Owner-only.
    r = await client.get("/api/v1/khata/settings/bill-template")
    assert r.status_code == 403


@pytest.mark.asyncio
async def test_bill_template_settings_owner_only(client):
    await _register(client, f"t{uuid.uuid4().hex[:6]}")

    r = await client.get("/api/v1/khata/settings/bill-template")
    assert r.status_code == 200
    assert r.json()["invoice_number_prefix"] == "INV-"
    assert r.json()["next_invoice_number"] == 1

    r = await client.put(
        "/api/v1/khata/settings/bill-template",
        json={"business_name": "Acme Factory", "footer_note": "Thanks!"},
    )
    assert r.status_code == 200
    assert r.json()["business_name"] == "Acme Factory"


@pytest.mark.asyncio
async def test_bill_template_layout_defaults(client):
    await _register(client, f"t{uuid.uuid4().hex[:6]}")

    r = await client.get("/api/v1/khata/settings/bill-template")
    assert r.status_code == 200
    blocks = r.json()["layout"]["blocks"]
    ids = [b["id"] for b in blocks]
    assert ids == [
        "branding",
        "document_meta",
        "customer",
        "order_status",
        "items",
        "totals",
        "notes",
        "footer_note",
        "signature",
    ]

    branding = blocks[0]
    assert branding["alignable"] is True
    assert branding["align"] == "left"
    assert branding["enabled"] == {"invoice": True, "receipt": True}

    totals = next(b for b in blocks if b["id"] == "totals")
    assert totals["align"] == "right"

    # order_status + signature only apply to invoices.
    for bid in ("order_status", "signature"):
        block = next(b for b in blocks if b["id"] == bid)
        assert block["applies"] == ["invoice"]
        assert block["enabled"] == {"invoice": True}

    assert blocks[3]["alignable"] is False


@pytest.mark.asyncio
async def test_bill_template_layout_reorder_and_persist(client):
    await _register(client, f"t{uuid.uuid4().hex[:6]}")

    r = await client.get("/api/v1/khata/settings/bill-template")
    blocks = r.json()["layout"]["blocks"]

    # Move totals to the top, centre branding and disable customer on receipts.
    reordered = [b for b in blocks if b["id"] == "totals"] + [
        b for b in blocks if b["id"] != "totals"
    ]
    for block in reordered:
        if block["id"] == "branding":
            block["align"] = "center"
        if block["id"] == "customer":
            block["enabled"] = {
                "invoice": block["enabled"]["invoice"],
                "receipt": False,
            }

    r = await client.put(
        "/api/v1/khata/settings/bill-template",
        json={"layout": {"blocks": reordered}},
    )
    assert r.status_code == 200, r.text
    blocks = r.json()["layout"]["blocks"]
    assert blocks[0]["id"] == "totals"
    branding = next(b for b in blocks if b["id"] == "branding")
    assert branding["align"] == "center"
    customer = next(b for b in blocks if b["id"] == "customer")
    assert customer["enabled"] == {"invoice": True, "receipt": False}

    # The saved layout is frozen into issued PDFs and both still render.
    product = await _create_product(client, "Sauce")
    customer_row = await _create_customer(client)
    order, _ = await _setup_two_orders(client, product, customer_row)
    payment = await _pay(client, customer_row["id"], "20.00")

    r = await client.get(f"/api/v1/khata/receipts/{payment['id']}/pdf")
    assert r.status_code == 200
    assert r.content.startswith(b"%PDF")

    r = await client.get(f"/api/v1/khata/orders/{order['id']}/invoice/pdf")
    assert r.status_code == 200
    assert r.content.startswith(b"%PDF")


@pytest.mark.asyncio
async def test_bill_template_layout_invalid_block(client):
    await _register(client, f"t{uuid.uuid4().hex[:6]}")

    r = await client.put(
        "/api/v1/khata/settings/bill-template",
        json={"layout": {"blocks": [{"id": "not_a_block"}]}},
    )
    assert r.status_code == 422

    r = await client.put(
        "/api/v1/khata/settings/bill-template",
        json={"layout": {"blocks": [{"id": "customer", "enabled": "nope"}]}},
    )
    assert r.status_code == 422


@pytest.mark.asyncio
async def test_fifo_splits_oldest_order_first(client):
    await _register(client, f"t{uuid.uuid4().hex[:6]}")
    product = await _create_product(client, "Sauce")
    customer = await _create_customer(client)
    order_a, order_b = await _setup_two_orders(client, product, customer)

    payment = await _pay(client, customer["id"], "25.00")
    allocs = {a["order_ref"]: a["amount_applied"] for a in payment["allocations"]}
    assert allocs[order_a["order_ref"]] == "20.00"
    assert allocs[order_b["order_ref"]] == "5.00"
    assert payment["receipt_number"] == "RCT-1"
    assert payment["status"] == "active"

    r = await client.get(f"/api/v1/orders/{order_a['id']}")
    assert r.json()["payment_status"] == "paid"
    assert r.json()["amount_paid"] == "20.00"

    r = await client.get(f"/api/v1/orders/{order_b['id']}")
    assert r.json()["payment_status"] == "partial"
    assert r.json()["amount_paid"] == "5.00"

    r = await client.get("/api/v1/khata/customers")
    row = _customer_summary(r.json(), customer["id"])
    assert row["total_billed"] == "40.00"
    assert row["total_paid"] == "25.00"
    assert row["outstanding"] == "15.00"
    assert row["order_count"] == 2


@pytest.mark.asyncio
async def test_overpayment_runs_as_customer_credit(client):
    await _register(client, f"t{uuid.uuid4().hex[:6]}")
    product = await _create_product(client, "Ketchup")
    customer = await _create_customer(client)
    order_a, order_b = await _setup_two_orders(client, product, customer)

    payment = await _pay(client, customer["id"], "60.00")
    allocs = {a["order_ref"]: a["amount_applied"] for a in payment["allocations"]}
    assert allocs[order_a["order_ref"]] == "20.00"
    assert allocs[order_b["order_ref"]] == "20.00"

    r = await client.get(f"/api/v1/khata/customers/{customer['id']}")
    detail = r.json()
    assert detail["outstanding"] == "-20.00"
    assert all(o["payment_status"] == "paid" for o in detail["orders"])


@pytest.mark.asyncio
async def test_manual_allocations_apply_to_chosen_order(client):
    await _register(client, f"t{uuid.uuid4().hex[:6]}")
    product = await _create_product(client, "Mayo")
    customer = await _create_customer(client)
    order_a, order_b = await _setup_two_orders(client, product, customer)

    payment = await _pay(
        client,
        customer["id"],
        "15.00",
        method="esewa",
        allocations=[{"order_id": order_b["id"], "amount": "15.00"}],
    )
    assert len(payment["allocations"]) == 1
    assert payment["allocations"][0]["order_ref"] == order_b["order_ref"]

    r = await client.get(f"/api/v1/orders/{order_b['id']}")
    assert r.json()["payment_status"] == "partial"
    r = await client.get(f"/api/v1/orders/{order_a['id']}")
    assert r.json()["payment_status"] == "unpaid"

    # Allocations cannot exceed what a single order still owes.
    r = await client.post(
        "/api/v1/khata/payments",
        json={
            "customer_id": customer["id"],
            "amount": "25.00",
            "method": "cash",
            "allocations": [{"order_id": order_a["id"], "amount": "25.00"}],
        },
    )
    assert r.status_code == 422


@pytest.mark.asyncio
async def test_void_payment_reverses_orders(client):
    await _register(client, f"t{uuid.uuid4().hex[:6]}")
    product = await _create_product(client, "Vinegar")
    customer = await _create_customer(client)
    order, _ = await _setup_two_orders(client, product, customer)

    payment = await _pay(client, customer["id"], "20.00")
    r = await client.get(f"/api/v1/orders/{order['id']}")
    assert r.json()["payment_status"] == "paid"

    r = await client.post(
        f"/api/v1/khata/payments/{payment['id']}/void", json={"reason": "Wrong amount"}
    )
    assert r.status_code == 200
    assert r.json()["status"] == "voided"

    r = await client.get(f"/api/v1/orders/{order['id']}")
    assert r.json()["payment_status"] == "unpaid"
    assert r.json()["amount_paid"] == "0.00"

    r = await client.get("/api/v1/khata/customers")
    row = _customer_summary(r.json(), customer["id"])
    assert row["total_paid"] == "0.00"
    assert row["outstanding"] == "40.00"


@pytest.mark.asyncio
async def test_collector_cannot_void_payment(client):
    tokens = await _register(client, f"t{uuid.uuid4().hex[:6]}")
    tenant_id = tokens["tenant_id"]
    product = await _create_product(client, "Chilli")
    customer = await _create_customer(client)
    order, _ = await _setup_two_orders(client, product, customer)
    payment = await _pay(client, customer["id"], "20.00")

    collector_id = await _create_role_user(
        tenant_id, "collector", f"c{uuid.uuid4().hex[:6]}@test.com"
    )
    client.cookies["access_token"] = create_access_token(collector_id, tenant_id)

    r = await client.post(
        f"/api/v1/khata/payments/{payment['id']}/void", json={"reason": "nope"}
    )
    assert r.status_code == 403


@pytest.mark.asyncio
async def test_receipts_and_invoices_generate(client):
    await _register(client, f"t{uuid.uuid4().hex[:6]}")
    product = await _create_product(client, "Pesto")
    customer = await _create_customer(client)
    order, _ = await _setup_two_orders(client, product, customer)

    payment = await _pay(client, customer["id"], "20.00")
    assert payment["receipt_number"] == "RCT-1"

    r = await client.get(f"/api/v1/khata/receipts/{payment['id']}")
    assert r.status_code == 200
    receipt = r.json()
    assert receipt["receipt_number"] == "RCT-1"
    assert receipt["status"] == "active"
    assert receipt["customer_name"] == customer["name"]

    r = await client.get(f"/api/v1/khata/receipts/{payment['id']}/pdf")
    assert r.status_code == 200
    assert r.headers["content-type"] == "application/pdf"
    assert r.content.startswith(b"%PDF")

    r = await client.get(f"/api/v1/khata/orders/{order['id']}/invoice")
    assert r.status_code == 200
    invoice = r.json()
    assert invoice["invoice_number"] == "INV-1"
    assert invoice["payment_status"] == "paid"
    assert len(invoice["items"]) == 1

    # Re-fetching the invoice is idempotent — same number.
    r = await client.get(f"/api/v1/khata/orders/{order['id']}/invoice")
    assert r.json()["invoice_number"] == "INV-1"

    r = await client.get(f"/api/v1/khata/orders/{order['id']}/invoice/pdf")
    assert r.status_code == 200
    assert r.content.startswith(b"%PDF")


@pytest.mark.asyncio
async def test_payment_requires_placed_order(client):
    await _register(client, f"t{uuid.uuid4().hex[:6]}")
    product = await _create_product(client, "Guac")
    customer = await _create_customer(client)
    # Order stays in 'draft' — not billable until placed.
    await _create_order(client, product, customer)

    r = await client.post(
        "/api/v1/khata/payments",
        json={"customer_id": customer["id"], "amount": "10.00", "method": "cash"},
    )
    assert r.status_code == 422


@pytest.mark.asyncio
async def test_customer_ledger_debit_credit_running_balance(client):
    await _register(client, f"t{uuid.uuid4().hex[:6]}")
    product = await _create_product(client, "Hummus")
    customer = await _create_customer(client)
    order_a, order_b = await _setup_two_orders(client, product, customer)

    payment = await _pay(client, customer["id"], "25.00", payer_bill_no="BILL-42")
    assert payment["payer_bill_no"] == "BILL-42"

    r = await client.get(f"/api/v1/khata/customers/{customer['id']}?ledger_sort=asc")
    detail = r.json()
    ledger = detail["ledger"]

    invoice_rows = [row for row in ledger if row["entry_type"] == "invoice"]
    payment_rows = [row for row in ledger if row["entry_type"] == "payment"]
    assert len(ledger) == 3
    assert all(row["debit"] == "20.00" for row in invoice_rows)
    assert all(row["balance_side"] == "dr" for row in invoice_rows)
    assert {row["ref"] for row in invoice_rows} == {order_a["order_ref"], order_b["order_ref"]}

    assert len(payment_rows) == 1
    pay_row = payment_rows[0]
    assert pay_row["credit"] == "25.00"
    assert pay_row["ref"] == "RCT-1"
    assert pay_row["receipt_number"] == "RCT-1"
    assert pay_row["payer_bill_no"] == "BILL-42"

    # Running balance closes on the recorded outstanding (Dr when the customer owes).
    assert ledger[-1]["balance"] == detail["outstanding"]
    assert ledger[-1]["balance"] == "15.00"
    assert ledger[-1]["balance_side"] == "dr"

    # Default view reads oldest -> newest and reports whole-ledger totals.
    newest = (await client.get(f"/api/v1/khata/customers/{customer['id']}")).json()
    assert [row["entry_type"] for row in newest["ledger"]] == [
        "invoice", "invoice", "payment"
    ]
    assert newest["ledger"][-1]["balance"] == detail["outstanding"]
    assert newest["ledger_total_debit"] == "40.00"
    assert newest["ledger_total_credit"] == "25.00"
    assert newest["ledger_closing_balance"] == detail["outstanding"]

    # The payer's bill number also flows through to the receipt detail.
    r = await client.get(f"/api/v1/khata/receipts/{payment['id']}")
    assert r.json()["payer_bill_no"] == "BILL-42"


@pytest.mark.asyncio
async def test_customer_ledger_credit_when_paid_ahead(client):
    await _register(client, f"t{uuid.uuid4().hex[:6]}")
    product = await _create_product(client, "Tzatziki")
    customer = await _create_customer(client)
    await _setup_two_orders(client, product, customer)

    await _pay(client, customer["id"], "60.00")

    r = await client.get(f"/api/v1/khata/customers/{customer['id']}?ledger_sort=asc")
    detail = r.json()
    ledger = detail["ledger"]

    assert len(ledger) == 3
    assert ledger[-1]["entry_type"] == "payment"
    assert ledger[-1]["credit"] == "60.00"
    assert ledger[-1]["balance"] == "-20.00"
    assert ledger[-1]["balance_side"] == "cr"

    # A voided payment is excluded from the ledger so it reconciles with total_paid.
    payment = await _pay(client, customer["id"], "5.00")
    r = await client.post(
        f"/api/v1/khata/payments/{payment['id']}/void", json={"reason": "test"}
    )
    assert r.status_code == 200

    r = await client.get(f"/api/v1/khata/customers/{customer['id']}?ledger_sort=asc")
    detail = r.json()
    assert len(detail["ledger"]) == 3  # 2 invoices + 2 payments, of which one is voided
    assert detail["ledger"][-1]["balance"] == detail["outstanding"]
    assert detail["ledger"][-1]["balance_side"] == "cr"


@pytest.mark.asyncio
async def test_direct_delivery_is_fully_integrated(client):
    from app.core.database import get_session
    from app.modules.deliveries.models import Delivery
    from app.modules.products.models import ProductVariant
    from app.modules.transactions.models import Transaction

    await _register(client, f"t{uuid.uuid4().hex[:6]}")
    product = await _create_product(client, "Chutney")
    customer = await _create_customer(client)
    variant_id = product["variants"][0]["id"]

    payload = {
        "items": [
            {
                "product_id": product["id"],
                "variant_id": variant_id,
                "quantity": 2,
                "unit_price": "12.50",
            }
        ],
        "notes": "Old delivery entered from khata",
        "entered_at": "2026-10-05T09:00:00Z",
        "delivered_at": "2026-09-20T14:30:00Z",
        "payment": {
            "amount": "15.00",
            "method": "cash",
            "collected_at": "2026-09-22T10:00:00Z",
            "generate_receipt": True,
        },
    }
    r = await client.post(
        f"/api/v1/khata/customers/{customer['id']}/delivered-orders", json=payload
    )
    assert r.status_code == 201, r.text
    result = r.json()
    assert result["source"] == "khata_direct"
    assert result["order_status"] == "delivered"
    assert result["total_amount"] == "25.00"
    assert result["amount_paid"] == "15.00"
    assert result["payment_status"] == "partial"
    assert result["payment"]["receipt_number"] == "RCT-1"
    assert result["delivered_at"] == "2026-09-20T14:30:00Z"

    order_id = result["order_id"]

    r = await client.get("/api/v1/khata/customers")
    row = _customer_summary(r.json(), customer["id"])
    assert row["total_billed"] == "25.00"
    assert row["total_paid"] == "15.00"
    assert row["outstanding"] == "10.00"

    r = await client.get(f"/api/v1/khata/customers/{customer['id']}")
    detail = r.json()
    khata_order = next(o for o in detail["orders"] if o["order_id"] == order_id)
    assert khata_order["source"] == "khata_direct"
    assert datetime.fromisoformat(
        khata_order["delivered_at"].replace("Z", "+00:00")
    ) == datetime.fromisoformat(result["delivered_at"].replace("Z", "+00:00"))
    assert [row["entry_type"] for row in detail["ledger"]] == ["invoice", "payment"]

    r = await client.get(f"/api/v1/orders/{order_id}")
    assert r.status_code == 200
    assert r.json()["source"] == "khata_direct"
    assert r.json()["status"] == "delivered"

    async with get_session() as session:
        delivery = (
            await session.execute(select(Delivery).where(Delivery.order_id == order_id))
        ).scalar_one()
        assert delivery.status == "delivered"
        assert delivery.delivered_at is not None

        variant = (
            await session.execute(
                select(ProductVariant).where(ProductVariant.id == variant_id)
            )
        ).scalar_one()
        assert variant.stock_quantity == 98

        sale = (
            await session.execute(
                select(Transaction).where(
                    Transaction.external_id == f"khata-direct-sale:{order_id}"
                )
            )
        ).scalar_one()
        assert sale.type == "sale"
        assert sale.amount == 25


@pytest.mark.asyncio
async def test_direct_delivery_uses_customer_price_without_rewriting_history(client):
    await _register(client, f"t{uuid.uuid4().hex[:6]}")
    product = await _create_product(client, "History")
    customer = await _create_customer(client)
    variant_id = product["variants"][0]["id"]
    price_url = f"/api/v1/customers/{customer['id']}/prices"

    r = await client.post(
        price_url,
        json={"variant_id": variant_id, "price": "12.00"},
    )
    assert r.status_code == 201, r.text

    payload = {
        "items": [{"product_id": product["id"], "variant_id": variant_id, "quantity": 2}],
        "notes": "Customer-specific price",
        "delivered_at": "2026-10-01T12:00:00Z",
    }
    r = await client.post(
        f"/api/v1/khata/customers/{customer['id']}/delivered-orders", json=payload
    )
    assert r.status_code == 201, r.text
    first = r.json()
    assert first["total_amount"] == "24.00"

    r = await client.patch(
        f"{price_url}/{variant_id}",
        json={"price": "15.00"},
    )
    assert r.status_code == 200, r.text

    r = await client.post(
        f"/api/v1/khata/customers/{customer['id']}/delivered-orders", json=payload
    )
    assert r.status_code == 201, r.text
    second = r.json()
    assert second["total_amount"] == "30.00"

    r = await client.get(f"/api/v1/khata/customers/{customer['id']}")
    invoices = [entry for entry in r.json()["ledger"] if entry["entry_type"] == "invoice"]
    assert sorted(entry["debit"] for entry in invoices) == ["24.00", "30.00"]

    r = await client.get(f"/api/v1/orders/{first['order_id']}")
    assert r.json()["items"][0]["unit_price"] == "12.00"
    r = await client.get(f"/api/v1/orders/{second['order_id']}")
    assert r.json()["items"][0]["unit_price"] == "15.00"


async def test_khata_list_and_ledger_filters(client):
    await _register(client, f"t{uuid.uuid4().hex[:6]}")
    product = await _create_product(client, "KhataFilters")
    customer = await _create_customer(
        client, "LedgerCo", city="Kathmandu", address="Putalisadak"
    )
    order = await _create_order(client, product, customer)
    await _deliver_order(order["id"])
    await _pay(client, customer["id"], "5.00", method="cheque")

    r = await client.get(
        "/api/v1/khata/customers?search=ledgerco&city=Kathmandu&balance_status=outstanding"
    )
    assert r.status_code == 200
    row = _customer_summary(r.json(), customer["id"])
    assert row["address"] == "Putalisadak"

    tomorrow = (date.today() + timedelta(days=1)).isoformat()
    r = await client.get(f"/api/v1/khata/customers?date_from={tomorrow}")
    assert r.json() == []

    detail_url = f"/api/v1/khata/customers/{customer['id']}"
    r = await client.get(f"{detail_url}?method=cheque&entry_type=payment")
    rows = r.json()["ledger"]
    assert len(rows) == 1
    assert rows[0]["method"] == "cheque"
    assert r.json()["ledger_total"] == 1

    r = await client.get(f"{detail_url}?search={order['order_ref']}")
    assert [entry["entry_type"] for entry in r.json()["ledger"]] == ["invoice"]

    r = await client.get(f"{detail_url}?ledger_limit=1&ledger_offset=0")
    assert r.json()["ledger_total"] == 2
    assert len(r.json()["ledger"]) == 1


@pytest.mark.asyncio
async def test_customer_ledger_page_one_is_newest_and_full_call_returns_all(client):
    await _register(client, f"t{uuid.uuid4().hex[:6]}")
    product = await _create_product(client, "PagedLedger")
    customer = await _create_customer(client)
    await _setup_two_orders(client, product, customer)
    await _pay(client, customer["id"], "5.00")

    detail_url = f"/api/v1/khata/customers/{customer['id']}"
    first = (await client.get(f"{detail_url}?ledger_limit=1&ledger_offset=0")).json()
    assert first["ledger_total"] == 3
    assert len(first["ledger"]) == 1
    assert first["ledger"][0]["entry_type"] == "payment"
    assert first["ledger_closing_balance"] == first["ledger"][0]["balance"]

    second = (await client.get(f"{detail_url}?ledger_limit=1&ledger_offset=1")).json()
    assert second["ledger"][0]["entry_type"] == "invoice"
    assert second["ledger_total_debit"] == "40.00"
    assert second["ledger_total_credit"] == "5.00"

    full = (await client.get(f"{detail_url}?ledger_sort=asc")).json()
    assert [row["entry_type"] for row in full["ledger"]] == [
        "invoice", "invoice", "payment"
    ]
