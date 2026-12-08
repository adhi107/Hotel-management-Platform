from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.database import get_collection
from app.main import app


async def sign_in(client, username):
    response = await client.post("/api/v1/auth/login", json={"username": username, "password": "12345"})
    assert response.status_code == 200
    session = response.json()["data"]
    return {"Authorization": f"Bearer {session['access_token']}"}, session["user"]


@pytest.mark.asyncio
async def test_bill_template_and_unpaid_charge_override():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        owner, user = await sign_in(client, "admin")
        cashier, _ = await sign_in(client, "cashier")
        tenants = get_collection("tenants")
        scope = {"id": user["tenant_id"]}
        tenant = await tenants.find_one(scope)
        template = {"paper_size": "80mm", "charges": [{"name": "Packing", "amount": 12.5}]}
        try:
            assert (await client.put("/api/v1/pos/bill-template", headers=cashier, json=template)).status_code == 403
            assert (await client.put("/api/v1/pos/bill-template", headers=owner, json=template)).status_code == 200

            payload = {"order_type": "takeaway", "items": [{"product_name": "Soup", "unit_price": 200, "quantity": 1}]}
            stale = await client.post("/api/v1/pos/orders", headers=owner, json={**payload, "expected_total": 200})
            assert stale.status_code == 409
            created = await client.post("/api/v1/pos/orders", headers=owner, json=payload)
            assert created.status_code == 200
            order = created.json()["data"]
            bill_url = f"/api/v1/pos/orders/{order['id']}/bill"
            bill = (await client.get(bill_url, headers=owner)).json()["data"]
            assert bill["paper_size"] == "80mm"
            assert bill["charges"] == template["charges"]
            assert bill["tax_percent"] == tenant["config"]["tax_percent"]
            assert bill["total"] == 200 + bill["tax"] + 12.5

            override = {"charges": [{"name": "Packaging", "amount": 6}]}
            assert (await client.patch(bill_url + "/charges", headers=cashier, json=override)).status_code == 403
            revised = await client.patch(bill_url + "/charges", headers=owner, json=override)
            assert revised.status_code == 200
            updated = revised.json()["data"]
            assert updated["charges"] == override["charges"]
            assert updated["tax"] == bill["tax"]
            assert updated["total"] == 200 + bill["tax"] + 6

            payment = await client.post(bill_url.removesuffix("/bill") + "/pay", headers=owner,
                                        json={"payments": [{"method": "cash", "amount": updated["total"]}]})
            assert payment.status_code == 200
            assert (await client.patch(bill_url + "/charges", headers=owner, json={"charges": []})).status_code == 409
            await client.put("/api/v1/pos/bill-template", headers=owner, json={"paper_size": "58mm", "charges": []})
            reprint = (await client.get(bill_url, headers=owner)).json()["data"]
            assert reprint["paper_size"] == "58mm"
            assert reprint["total"] == updated["total"]
            assert reprint["charges"] == override["charges"]
        finally:
            await tenants.update_one(scope, {"$set": {"bill_template": tenant.get("bill_template")}})


@pytest.mark.asyncio
async def test_live_overview_cash_type_date_amount_and_hour_filters():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        headers, user = await sign_in(client, "admin")
        orders = get_collection("orders")
        ids = [str(uuid4()) for _ in range(4)]
        for index, (timestamp, kind, cash) in enumerate([
            ("2001-01-03T18:45:00+00:00", "dine_in", 30),  # 00:15 IST, next day
            ("2001-01-04T04:00:00+00:00", "takeaway", 80),  # 09:30 IST
            ("2001-01-04T04:10:00+00:00", "dine_in", 0),
            ("2001-01-04T04:20:00+00:00", "dine_in", 50),
        ]):
            tenders = [{"method": "card", "amount": 100 - cash}]
            if cash:
                tenders.append({"method": "Cash", "amount": cash})
            await orders.insert_one({
                "id": ids[index], "tenant_id": user["tenant_id"], "branch_id": user["branch_id"],
                "order_number": f"LIVE-{ids[index][:8]}", "status": "completed", "order_type": kind,
                "created_at": timestamp, "grand_total": 100, "payments": tenders,
            })

        async def report(**filters):
            response = await client.get("/api/v1/reports/live-ops/orders", headers=headers, params={
                "from_date": "2001-01-04", "to_date": "2001-01-04", **filters,
            })
            assert response.status_code == 200
            return response.json()["data"]

        cash = await report(metric="payments", payment="cash", sort="amount_high", page_size=1)
        assert cash["total"] == 3
        assert cash["amount"] == 160
        assert [row["id"] for row in cash["orders"]] == [ids[1]]
        second = await report(metric="payments", payment="cash", sort="amount_high", page_size=1, page=2)
        assert [row["amount"] for row in second["orders"]] == [50]
        capped = await report(metric="payments", payment="cash", min_amount=35, max_amount=60)
        assert [row["id"] for row in capped["orders"]] == [ids[3]]
        dine_in = await report(metric="types", order_type="dine_in", hour=9)
        assert {row["id"] for row in dine_in["orders"]} == {ids[2], ids[3]}
        midnight = await report(hour=0)
        assert [row["id"] for row in midnight["orders"]] == [ids[0]]


@pytest.mark.asyncio
async def test_menu_availability_hides_and_restores_dishes():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        owner, user = await sign_in(client, "admin")
        cashier, _ = await sign_in(client, "cashier")
        branch = user["branch_id"]
        menu_url = f"/api/v1/guest-ordering/locations/{branch}/menu?mode=takeaway"
        guest_orders_url = f"/api/v1/guest-ordering/locations/{branch}/orders"
        product = (await client.get(menu_url)).json()["data"]["products"][0]
        availability_url = f"/api/v1/menu/products/{product['id']}/availability"

        async def product_ids(url, headers=None, guest=False):
            response = await client.get(url, headers=headers)
            assert response.status_code == 200
            data = response.json()["data"]
            return {entry["id"] for entry in (data["products"] if guest else data)}

        try:
            assert (await client.patch(availability_url, json={"is_available": False})).status_code == 401
            assert (await client.patch(availability_url, headers=owner, json={"is_available": False})).status_code == 200
            assert product["id"] in await product_ids("/api/v1/menu/products?include_unavailable=true", owner)
            assert product["id"] not in await product_ids("/api/v1/menu/products", cashier)
            assert product["id"] not in await product_ids(menu_url, guest=True)

            order = await client.post(guest_orders_url, json={
                "request_id": str(uuid4()), "mode": "takeaway", "pickup_name": "Test guest",
                "items": [{"product_id": product["id"], "quantity": 1}],
            })
            assert order.status_code == 409
            stale_sale = await client.post("/api/v1/pos/orders", headers=cashier, json={
                "order_type": "quick_sale",
                "items": [{"product_id": product["id"], "product_name": product["name"], "unit_price": product["price"]}],
            })
            assert stale_sale.status_code == 409
        finally:
            await client.patch(availability_url, headers=owner, json={"is_available": True})
        assert product["id"] in await product_ids(menu_url, guest=True)
        assert product["id"] in await product_ids("/api/v1/menu/products", cashier)
