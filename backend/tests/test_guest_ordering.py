import asyncio
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from bson import ObjectId

from app.core.database import get_collection

from app.main import app


@pytest.mark.asyncio
async def test_guest_orders_reach_the_right_staff_and_require_parcel_approval():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        async def sign_in(username):
            response = await client.post("/api/v1/auth/login", json={"username": username, "password": "12345"})
            assert response.status_code == 200
            session = response.json()["data"]
            return {"Authorization": f"Bearer {session['access_token']}"}, session["user"]["branch_id"]

        chef, branch_id = await sign_in("Headchef")
        owner, _ = await sign_in("admin")
        guest = "/api/v1/guest-ordering"
        locations = (await client.get(f"{guest}/locations")).json()["data"]
        location = next(item for item in locations if item["id"] == branch_id)
        assert set(location["modes"]) == {"dine_in", "takeaway"}
        assert "owner_email" not in location

        menu = (await client.get(f"{guest}/locations/{branch_id}/menu", params={"mode": "dine_in"})).json()["data"]
        product = menu["products"][0]
        table = menu["tables"][0]
        assert "cost_price" not in product
        endpoint = f"{guest}/locations/{branch_id}/orders"
        dine_in = {
            "request_id": str(uuid4()), "mode": "dine_in", "table_id": table["id"], "guests": table["capacity"],
            "items": [{"product_id": product["id"], "quantity": 2, "unit_price": 0.01}],
        }
        invalid = await client.post(endpoint, json={**dine_in, "table_id": "missing-table"})
        assert invalid.status_code == 400
        availability = f"{guest}/locations/{branch_id}/tables"
        fitting = await client.get(availability, params={"guests": table["capacity"]})
        assert fitting.status_code == 200
        assert any(item["id"] == table["id"] for item in fitting.json()["data"])
        assert all(item["capacity"] >= table["capacity"] for item in fitting.json()["data"])
        too_large = await client.post(endpoint, json={**dine_in, "guests": table["capacity"] + 1})
        assert too_large.status_code == 409

        contender = {**dine_in, "request_id": str(uuid4())}
        competition = await asyncio.gather(
            client.post(endpoint, json=dine_in), client.post(endpoint, json=contender),
        )
        assert sorted(item.status_code for item in competition) == [201, 409]
        winner = 0 if competition[0].status_code == 201 else 1
        response = competition[winner]
        dine_in = [dine_in, contender][winner]
        assert response.status_code == 201
        seated = response.json()["data"]
        assert seated["status"] == "confirmed"
        assert seated["total"] >= 2 * product["price"]
        retry = await client.post(endpoint, json=dine_in)
        assert retry.json()["data"] == seated
        assert seated["guests"] == table["capacity"]
        unavailable = await client.get(availability, params={"guests": 1})
        assert all(item["id"] != table["id"] for item in unavailable.json()["data"])

        async def tickets():
            response = await client.get("/api/v1/kitchen/tickets", headers=chef)
            assert response.status_code == 200
            return response.json()["data"]

        matching = [ticket for ticket in await tickets() if ticket["order_number"] == seated["number"]]
        assert len(matching) == 1
        assert matching[0]["table_number"] == table["number"]

        table_orders = await client.get(f"{guest}/table-orders", headers=owner)
        assert table_orders.status_code == 200
        recorded = next(item for item in table_orders.json()["data"] if item["number"] == seated["number"])
        assert recorded["table_number"] == table["number"]
        assert recorded["status"] == "confirmed"
        assert recorded["guests"] == table["capacity"]
        assert (await client.get(f"{guest}/table-orders", headers=chef)).status_code == 403

        parcel = {
            "request_id": str(uuid4()), "mode": "takeaway", "pickup_name": "Guest parcel test",
            "items": [{"product_id": product["id"], "quantity": 1}],
        }
        response = await client.post(endpoint, json=parcel)
        assert response.status_code == 201
        pickup = response.json()["data"]
        assert pickup["status"] == "pending_approval"
        assert all(ticket["order_number"] != pickup["number"] for ticket in await tickets())

        pending = await client.get(f"{guest}/parcels", headers=owner)
        request = next(item for item in pending.json()["data"] if item["number"] == pickup["number"])
        assert request["pickup_name"] == parcel["pickup_name"]
        bill_path = f"{guest}/parcels/{request['id']}/bill"
        assert (await client.get(bill_path, headers=owner)).status_code == 404
        approve = f"{guest}/parcels/{request['id']}/approve"
        assert (await client.post(approve, headers=chef)).status_code == 403
        assert (await client.post(f"/api/v1/kitchen/tickets/{request['id']}/bump", headers=chef)).status_code == 404
        approved = await client.post(approve, headers=owner)
        assert approved.status_code == 200
        assert (await client.post(approve, headers=owner)).status_code == 404
        assert (await client.get(bill_path, headers=chef)).status_code == 403
        printable = await client.get(bill_path, headers=owner)
        assert printable.status_code == 200
        bill = printable.json()["data"]
        assert bill["number"] == pickup["number"]
        assert bill["pickup_name"] == parcel["pickup_name"]
        assert bill["payment_status"] == "pending"
        assert bill["total"] == pickup["total"]
        assert bill["subtotal"] + bill["tax"] - bill["discount"] == pytest.approx(bill["total"])
        assert bill["items"][0]["quantity"] == 1
        printable_again = await client.get(f"{guest}/parcels", params={"state": "approved"}, headers=owner)
        assert any(item["id"] == request["id"] for item in printable_again.json()["data"])

        ticket = next(ticket for ticket in await tickets() if ticket["order_number"] == pickup["number"])
        assert ticket["status"] == "accepted"
        assert ticket["order_type"] == "takeaway"
        assert ticket["customer_name"] == parcel["pickup_name"]
        assert ticket["approved_at"]

        freed = await client.patch(f"/api/v1/tables/{table['id']}/status", params={"status": "available"}, headers=owner)
        assert freed.status_code == 200
        available_again = await client.get(availability, params={"guests": 1})
        assert any(item["id"] == table["id"] for item in available_again.json()["data"])

        table_order_id = matching[0]["id"]
        order_details = f"/api/v1/pos/orders/{table_order_id}/bill"
        pending_print = f"{guest}/table-orders/{table_order_id}/printed"
        details = await client.get(order_details, headers=owner)
        assert details.status_code == 200
        assert details.json()["data"]["created_at"]
        assert details.json()["data"]["table_number"] == table["number"]
        assert (await client.post(pending_print, headers=owner)).status_code == 404

        paid = await client.post(f"/api/v1/pos/orders/{table_order_id}/pay", json={
            "payments": [{"method": "cash", "amount": seated["total"]}],
        }, headers=owner)
        assert paid.status_code == 200
        assert paid.json()["data"]["status"] == "completed"
        table_bill = await client.get(f"{guest}/table-orders/{table_order_id}/bill", headers=owner)
        assert table_bill.status_code == 200
        assert table_bill.json()["data"]["payment_status"] == "paid"
        assert (await client.post(pending_print, headers=chef)).status_code == 403
        assert (await client.post(pending_print, headers=owner)).status_code == 200
        assert (await client.post(pending_print, headers=owner)).status_code == 200
        dashboard = await client.get(f"{guest}/table-orders", headers=owner)
        assert all(item["id"] != table_order_id for item in dashboard.json()["data"])
        assert (await client.get(order_details, headers=owner)).status_code == 200


@pytest.mark.asyncio
async def test_staff_floor_plan_can_show_mongo_tables_and_switch_locations():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        login = await client.post("/api/v1/auth/login", json={"username": "admin", "password": "12345"})
        assert login.status_code == 200
        data = login.json()["data"]
        headers = {"Authorization": f"Bearer {data['access_token']}"}
        tenant_id = data["user"]["tenant_id"]
        branches = data["branches"]
        other_branch = next(branch for branch in branches if branch["id"] != data["user"]["branch_id"])
        branch_id = other_branch["id"]
        table_id = "serialization-" + uuid4().hex
        await get_collection("tables").insert_one({
            "_id": ObjectId(), "id": table_id, "tenant_id": tenant_id, "branch_id": branch_id,
            "capacity": 5, "table_number": "T-Test", "status": "available", "is_active": True,
        })

        staff_headers = {**headers, "X-Branch-ID": branch_id}
        staff = await client.get("/api/v1/tables/floor-plan", headers=staff_headers)
        assert staff.status_code == 200
        table = next(table for table in staff.json()["data"]["tables"] if table["id"] == table_id)
        assert "_id" not in table

        guest = await client.get(f"/api/v1/guest-ordering/locations/{branch_id}/tables", params={"guests": 5})
        assert any(row["id"] == table_id for row in guest.json()["data"])
        change = await client.patch(f"/api/v1/tables/{table_id}/status", params={"status": "reserved"}, headers=staff_headers)
        assert change.status_code == 200
        guest_after = await client.get(f"/api/v1/guest-ordering/locations/{branch_id}/tables", params={"guests": 5})
        assert all(row["id"] != table_id for row in guest_after.json()["data"])
        denied = await client.get("/api/v1/tables/floor-plan", headers={**headers, "X-Branch-ID": "unknown-branch"})
        assert denied.status_code == 403
