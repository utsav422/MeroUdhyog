import uuid

import pytest

from app.core.security import create_access_token


async def _register(client, slug):
    r = await client.post(
        "/api/v1/auth/register",
        json={
            "tenant_name": slug.title(),
            "tenant_slug": slug,
            "email": f"{slug}@test.com",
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


async def _create_supplier(client, name="Raw Materials Co", **extra):
    payload = {
        "name": name,
        "contact_number": "9800000000",
        "email": f"{uuid.uuid4().hex[:8]}@supplier.test",
        "address": "Kathmandu",
        "pan_no": f"PAN{uuid.uuid4().hex[:6]}",
        "vat_no": f"VAT{uuid.uuid4().hex[:6]}",
        "payment_terms_days": 15,
    }
    payload.update(extra)
    r = await client.post("/api/v1/suppliers", json=payload)
    assert r.status_code == 201, r.text
    return r.json()


async def _create_item(
    client, supplier_id, name, price="50.00", unit="kg", effective_from=None
):
    payload = {
        "name": name,
        "sku": name.upper(),
        "unit": unit,
        "initial_price": price,
    }
    if effective_from:
        payload["effective_from"] = effective_from
    r = await client.post(
        f"/api/v1/suppliers/{supplier_id}/items",
        json=payload,
    )
    assert r.status_code == 201, r.text
    return r.json()


async def _create_bill(client, supplier_id, bill_number, amount="100.00", item_id=None):
    line = {
        "description": "Raw material",
        "quantity": "2",
        "unit_price": amount,
    }
    if item_id:
        line["item_id"] = item_id
    r = await client.post(
        "/api/v1/suppliers/bills",
        json={
            "supplier_id": supplier_id,
            "bill_number": bill_number,
            "bill_date": "2026-01-01T00:00:00Z",
            "lines": [line],
        },
    )
    assert r.status_code == 201, r.text
    return r.json()


async def _pay(client, supplier_id, amount, **extra):
    payload = {
        "supplier_id": supplier_id,
        "amount": amount,
        "method": "cash",
        "paid_at": "2026-01-02T00:00:00Z",
    }
    payload.update(extra)
    r = await client.post("/api/v1/suppliers/payments", json=payload)
    assert r.status_code == 201, r.text
    return r.json()


@pytest.mark.asyncio
async def test_supplier_catalog_price_history_and_ledger(client):
    await _register(client, f"s{uuid.uuid4().hex[:6]}")
    supplier = await _create_supplier(client)
    item = await _create_item(
        client,
        supplier["id"],
        "Cement",
        effective_from="2025-01-01T00:00:00Z",
    )

    price_response = await client.post(
        f"/api/v1/suppliers/{supplier['id']}/items/{item['id']}/prices",
        json={
            "price": "55.00",
            "effective_from": "2026-06-01T00:00:00Z",
            "note": "Market rate increase",
        },
    )
    assert price_response.status_code == 201, price_response.text
    history = (
        await client.get(f"/api/v1/suppliers/{supplier['id']}/items/{item['id']}/prices")
    ).json()
    assert [row["price"] for row in history] == ["50.00", "55.00"]
    assert history[0]["effective_to"] is not None
    assert history[1]["effective_to"] is None

    items = (await client.get(f"/api/v1/suppliers/{supplier['id']}/items")).json()
    assert items[0]["current_price"] == "55.00"

    bill = await _create_bill(client, supplier["id"], "BILL-1", "50.00", item["id"])
    assert bill["lines"][0]["unit_price"] == "50.00"
    assert bill["lines"][0]["price_id"] == history[0]["id"]
    assert bill["total_amount"] == "100.00"

    await _pay(client, supplier["id"], "60.00")
    detail = (await client.get(f"/api/v1/suppliers/{supplier['id']}")).json()
    assert detail["total_billed"] == "100.00"
    assert detail["total_paid"] == "60.00"
    assert detail["outstanding"] == "40.00"
    assert detail["ledger_total"] == 2
    assert [row["entry_type"] for row in detail["ledger"]] == ["bill", "payment"]
    assert detail["ledger"][1]["balance"] == "40.00"

    page = (
        await client.get(
            f"/api/v1/suppliers/{supplier['id']}?ledger_limit=1&ledger_offset=0"
        )
    ).json()
    assert page["ledger_total"] == 2
    assert len(page["ledger"]) == 1
    assert page["ledger"][0]["entry_type"] == "payment"
    assert page["ledger_total_debit"] == "100.00"

    await _pay(client, supplier["id"], "50.00")
    detail = (await client.get(f"/api/v1/suppliers/{supplier['id']}")).json()
    assert detail["outstanding"] == "-10.00"
    assert detail["advance"] == "10.00"
    assert detail["bills"][0]["payment_status"] == "paid"


@pytest.mark.asyncio
async def test_supplier_payment_fifo_and_void(client):
    await _register(client, f"s{uuid.uuid4().hex[:6]}")
    supplier = await _create_supplier(client)
    first = await _create_bill(client, supplier["id"], "BILL-A", "50.00")
    second = await _create_bill(client, supplier["id"], "BILL-B", "50.00")

    payment = await _pay(client, supplier["id"], "120.00")
    assert len(payment["allocations"]) == 2
    assert payment["allocations"][0]["bill_id"] == first["id"]
    assert payment["allocations"][0]["amount_applied"] == "100.00"
    assert payment["allocations"][1]["amount_applied"] == "20.00"

    detail = (await client.get(f"/api/v1/suppliers/{supplier['id']}")).json()
    statuses = {bill["bill_number"]: bill["payment_status"] for bill in detail["bills"]}
    assert statuses == {"BILL-A": "paid", "BILL-B": "partial"}

    voided = await client.post(
        f"/api/v1/suppliers/payments/{payment['id']}/void",
        json={"reason": "Wrong account"},
    )
    assert voided.status_code == 200, voided.text
    detail = (await client.get(f"/api/v1/suppliers/{supplier['id']}")).json()
    statuses = {bill["bill_number"]: bill["payment_status"] for bill in detail["bills"]}
    assert statuses == {"BILL-A": "unpaid", "BILL-B": "unpaid"}
    assert detail["total_paid"] == "0.00"
    assert second["total_amount"] == "100.00"


@pytest.mark.asyncio
async def test_supplier_permissions(client):
    tokens = await _register(client, f"s{uuid.uuid4().hex[:6]}")
    collector_id = await _create_role_user(
        tokens["tenant_id"], "collector", f"c{uuid.uuid4().hex[:6]}@test.com"
    )
    client.cookies["access_token"] = create_access_token(
        collector_id, tokens["tenant_id"]
    )

    r = await client.get("/api/v1/suppliers")
    assert r.status_code == 403

    r = await client.post("/api/v1/suppliers", json={"name": "No Access"})
    assert r.status_code == 403


async def _accounts_by_code(client):
    response = await client.get("/api/v1/accounting/accounts")
    assert response.status_code == 200, response.text
    return {row["code"]: row["id"] for row in response.json()}


async def _journal_entries(client, voucher_type):
    response = await client.get(
        f"/api/v1/accounting/journal-entries?limit=500&voucher_type={voucher_type}"
    )
    assert response.status_code == 200, response.text
    return response.json()


@pytest.mark.asyncio
async def test_supplier_gl_posting_and_reversal(client):
    await _register(client, f"s{uuid.uuid4().hex[:6]}")
    accounts = await _accounts_by_code(client)
    supplier = await _create_supplier(client)

    bill_response = await client.post(
        "/api/v1/suppliers/bills",
        json={
            "supplier_id": supplier["id"],
            "bill_number": "GL-BILL",
            "bill_date": "2026-01-01T00:00:00Z",
            "tax_amount": "13.00",
            "tds_amount": "5.00",
            "lines": [
                {
                    "description": "Raw material",
                    "quantity": "1",
                    "unit_price": "100.00",
                }
            ],
        },
    )
    assert bill_response.status_code == 201, bill_response.text
    bill = bill_response.json()
    assert bill["total_amount"] == "108.00"

    # Bills are operational records; expense/COGS is recognized on payment.
    purchase_entries = await _journal_entries(client, "purchase")
    assert not any(entry["source_id"] == bill["id"] for entry in purchase_entries)

    payment = await _pay(
        client, supplier["id"], "50.00", method="bank_transfer"
    )
    payment_entries = await _journal_entries(client, "payment")
    payment_entry = next(
        entry for entry in payment_entries if entry["source_id"] == payment["id"]
    )
    assert payment_entry["source_type"] == "supplier_payment"
    payment_lines = {line["account_id"]: line for line in payment_entry["lines"]}
    assert payment_lines[accounts["5000"]]["debit"] == "46.29"
    assert payment_lines[accounts["1070"]]["debit"] == "6.02"
    assert payment_lines[accounts["2040"]]["credit"] == "2.31"
    assert payment_lines[accounts["1020"]]["credit"] == "50.00"

    pl = await client.get(
        "/api/v1/accounting/gl/profit-loss?date_from=2026-01-01&date_to=2026-12-31"
    )
    assert pl.status_code == 200, pl.text
    pl_body = pl.json()
    assert pl_body["cogs"] == "46.29"
    cogs_line = next(
        line for line in pl_body["expenses"] if line["name"] == "Cost of Goods Sold"
    )
    assert cogs_line["amount"] == "46.29"

    voided = await client.post(
        f"/api/v1/suppliers/payments/{payment['id']}/void",
        json={"reason": "Paid twice"},
    )
    assert voided.status_code == 200, voided.text
    reversal_entries = await _journal_entries(client, "reversal")
    reversal = next(
        entry for entry in reversal_entries if entry["source_id"] == payment["id"]
    )
    assert reversal["source_type"] == "supplier_payment_reversal"
    assert reversal["reversal_of_id"] == payment_entry["id"]
    assert reversal["reference"] == payment_entry["entry_no"]
    reversal_lines = {line["account_id"]: line for line in reversal["lines"]}
    assert reversal_lines[accounts["5000"]]["credit"] == "46.29"
    assert reversal_lines[accounts["1070"]]["credit"] == "6.02"
    assert reversal_lines[accounts["2040"]]["debit"] == "2.31"
    assert reversal_lines[accounts["1020"]]["debit"] == "50.00"

    duplicate_void = await client.post(
        f"/api/v1/suppliers/payments/{payment['id']}/void",
        json={"reason": "Paid twice again"},
    )
    assert duplicate_void.status_code == 422
    assert len(await _journal_entries(client, "reversal")) == len(reversal_entries)

    reconciliation = await client.get(
        "/api/v1/accounting/reconciliation?date_from=2026-01-01&date_to=2026-12-31"
    )
    assert reconciliation.status_code == 200, reconciliation.text
    checks = {row["check"]: row for row in reconciliation.json()["lines"]}
    assert checks["Journal debits = credits"]["status"] == "matched"
    assert checks["Cash & bank"]["status"] == "matched"


@pytest.mark.asyncio
async def test_supplier_item_future_price_and_edit_appends_history(client):
    await _register(client, f"s{uuid.uuid4().hex[:6]}")
    supplier = await _create_supplier(client)
    item = await _create_item(
        client,
        supplier["id"],
        "Steel",
        price="50.00",
        effective_from="2025-01-01T00:00:00Z",
    )
    added = await client.post(
        f"/api/v1/suppliers/{supplier['id']}/items/{item['id']}/prices",
        json={
            "price": "99.00",
            "effective_from": "2099-01-01T00:00:00Z",
            "note": "Scheduled increase",
        },
    )
    assert added.status_code == 201, added.text

    items = (await client.get(f"/api/v1/suppliers/{supplier['id']}/items")).json()
    assert items[0]["current_price"] == "50.00"
    assert items[0]["next_price"] == "99.00"
    assert items[0]["next_effective_from"].startswith("2099-01-01")
    assert [row["price"] for row in items[0]["price_history"]] == ["50.00", "99.00"]

    updated = await client.put(
        f"/api/v1/suppliers/{supplier['id']}/items/{item['id']}",
        json={
            "price": "60.00",
            "effective_from": "2026-02-01T00:00:00Z",
            "note": "Revised rate",
        },
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["current_price"] == "60.00"
    assert updated.json()["next_price"] == "99.00"

    history = (
        await client.get(f"/api/v1/suppliers/{supplier['id']}/items/{item['id']}/prices")
    ).json()
    assert [row["price"] for row in history] == ["50.00", "60.00", "99.00"]
    assert history[1]["note"] == "Revised rate"
    assert history[1]["effective_to"].startswith("2099-01-01")


@pytest.mark.asyncio
async def test_supplier_bill_update_delete_and_payment_guard(client):
    await _register(client, f"s{uuid.uuid4().hex[:6]}")
    supplier = await _create_supplier(client)
    item = await _create_item(
        client,
        supplier["id"],
        "Cement",
        price="10.00",
        effective_from="2025-01-01T00:00:00Z",
    )
    bill = await _create_bill(client, supplier["id"], "EDIT-1", "10.00", item["id"])

    updated = await client.put(
        f"/api/v1/suppliers/bills/{bill['id']}",
        json={
            "bill_number": "EDIT-2",
            "bill_date": "2026-01-05T00:00:00Z",
            "description": "Corrected bill",
            "tax_amount": "13.00",
            "lines": [
                {
                    "item_id": item["id"],
                    "quantity": "3",
                    "unit_price": "20.00",
                    "receive_stock": False,
                }
            ],
        },
    )
    assert updated.status_code == 200, updated.text
    payload = updated.json()
    assert payload["bill_number"] == "EDIT-2"
    assert payload["subtotal"] == "60.00"
    assert payload["total_amount"] == "73.00"
    assert payload["lines"][0]["unit_price"] == "20.00"

    # Bill updates do not create GL entries in payment-based accounting.
    entries = [
        entry
        for entry in await _journal_entries(client, "purchase")
        if entry["source_id"] == bill["id"]
    ]
    assert not [entry for entry in entries if entry["status"] == "posted"]

    paid = await _pay(client, supplier["id"], "73.00")
    assert paid["allocations"][0]["bill_id"] == bill["id"]
    blocked_update = await client.put(
        f"/api/v1/suppliers/bills/{bill['id']}",
        json={"description": "Should not change"},
    )
    assert blocked_update.status_code == 409
    blocked_delete = await client.delete(f"/api/v1/suppliers/bills/{bill['id']}")
    assert blocked_delete.status_code == 409

    void = await client.post(
        f"/api/v1/suppliers/payments/{paid['id']}/void",
        json={"reason": "Release bill for deletion"},
    )
    assert void.status_code == 200, void.text

    deleted = await client.delete(f"/api/v1/suppliers/bills/{bill['id']}")
    assert deleted.status_code == 204, deleted.text
    detail = (await client.get(f"/api/v1/suppliers/{supplier['id']}")).json()
    assert detail["bills"] == []
    assert detail["total_billed"] == "0.00"

    payment_entries = [
        entry
        for entry in await _journal_entries(client, "payment")
        if entry["source_id"] == paid["id"]
    ]
    reversal_entries = [
        entry
        for entry in await _journal_entries(client, "reversal")
        if entry["source_id"] == paid["id"]
    ]
    assert payment_entries
    assert reversal_entries
