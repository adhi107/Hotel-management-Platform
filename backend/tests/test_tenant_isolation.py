from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from httpx import ASGITransport, AsyncClient
from starlette.websockets import WebSocketDisconnect

from app.core.config import DEMO_TENANT_ID
from app.core.database import MockAsyncDatabase, db, get_collection
from app.core.security import get_password_hash
from app.main import app
from app.services.reporting_service import BUSINESS_TZ


@pytest.fixture
def isolated_restaurants(monkeypatch):
    monkeypatch.setattr(db, "db", MockAsyncDatabase({}))


async def register_restaurant(client, name):
    response = await client.post("/api/v1/auth/register", json={
        "business_name": f"{name.title()} Restaurant",
        "owner_name": f"{name.title()} Owner",
        "email": f"{name}@example.org",
        "password": "restaurant-test-account",
    })
    assert response.status_code == 200
    return response.json()["data"]


def auth(session):
    return {"Authorization": f"Bearer {session['access_token']}"}


@pytest.mark.asyncio
async def test_dashboard_and_saved_closures_stay_with_their_restaurant(isolated_restaurants):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        first = await register_restaurant(client, "first")
        second = await register_restaurant(client, "second")
        first_id = first["tenant"]["id"]
        second_id = second["tenant"]["id"]
        today = datetime.now(BUSINESS_TZ).date()
        yesterday = today - timedelta(days=1)
        tomorrow = today + timedelta(days=1)

        async def save_sale(session, business_date, amount):
            await get_collection("orders").insert_one({
                "tenant_id": session["tenant"]["id"], "branch_id": session["branches"][0]["id"],
                "created_at": datetime.combine(business_date, datetime.min.time(), BUSINESS_TZ).isoformat(),
                "grand_total": amount, "status": "completed",
                "payments": [{"method": "cash", "amount": amount}],
                "items": [{"product_name": session["tenant"]["name"], "quantity": 1}],
            })
            response = await client.post("/api/v1/day-close/close", headers=auth(session), json={
                "business_date": business_date.isoformat(),
                "opening_cash_float": 100,
                "actual_cash_counted": 90 + amount,
                "notes": session["tenant"]["name"],
                "tenant_id": second_id if session is first else first_id,
            })
            assert response.status_code == 200
            record = response.json()["data"]
            stored = await get_collection("day_close").find_one({"id": record["id"]})
            assert stored["tenant_id"] == session["tenant"]["id"]
            assert stored["branch_id"] == session["branches"][0]["id"]
            assert record["cash_discrepancy"] == -10
            return record["id"]

        previous_id = await save_sale(first, yesterday, 85)
        today_id = await save_sale(first, today, 45)
        other_id = await save_sale(second, today, 810)
        await get_collection("orders").insert_one({
            "tenant_id": first_id, "branch_id": first["branches"][0]["id"], "grand_total": 9999,
            "status": "completed",
            "created_at": datetime.combine(tomorrow, datetime.min.time(), BUSINESS_TZ).isoformat(),
        })

        headers = {**auth(first), "X-Tenant-ID": second_id}
        dashboard = (await client.get("/api/v1/reports/dashboard-metrics", headers=headers)).json()["data"]
        assert dashboard["total_revenue"] == 45
        assert dashboard["payment_split"]["Cash"] == 45
        assert dashboard["revenue_trend"][-2]["revenue"] == 85
        assert dashboard["revenue_trend"][-1]["revenue"] == 45
        assert dashboard["top_products"] == [{"name": first["tenant"]["name"], "sales": 1}]
        second_dashboard = (await client.get("/api/v1/reports/dashboard-metrics", headers=auth(second))).json()["data"]
        assert second_dashboard["total_revenue"] == 810

        path = "/api/v1/day-close/history"
        data = (await client.get(path, headers=headers)).json()["data"]
        assert [item["id"] for item in data["items"]] == [today_id, previous_id]
        second_history = (await client.get(path, headers=auth(second))).json()["data"]
        assert [item["id"] for item in second_history["items"]] == [other_id]

        criteria = {"from_date": yesterday.isoformat(), "to_date": today.isoformat(),
                    "amount_field": "cash_discrepancy", "min_amount": -10, "max_amount": -10,
                    "sort": "oldest", "page_size": 1}
        page = (await client.get(path, headers=headers, params=criteria)).json()["data"]
        assert page["total"] == 2
        assert page["items"][0]["id"] == previous_id
        latest = (await client.get(path, headers=headers, params={**criteria, "page": 2})).json()["data"]
        assert latest["items"][0]["id"] == today_id
        by_sales = (await client.get(path, headers=headers, params={"sort": "amount_high"})).json()["data"]
        assert [item["id"] for item in by_sales["items"]] == [previous_id, today_id]
        date_and_amount = (await client.get(path, headers=headers, params={
            "from_date": today.isoformat(), "min_amount": 50,
        })).json()["data"]
        assert date_and_amount["total"] == 0

        foreign_branch = {**headers, "X-Branch-ID": second["branches"][0]["id"]}
        assert (await client.get(path, headers=foreign_branch)).status_code == 403
        assert (await client.get("/api/v1/reports/dashboard-metrics", headers=foreign_branch)).status_code == 403
        assert (await client.get(path, headers={"X-Tenant-ID": first_id})).status_code == 401


@pytest.mark.asyncio
async def test_staff_cannot_switch_to_another_restaurant(isolated_restaurants):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        first = await register_restaurant(client, "workspace")
        second = await register_restaurant(client, "separate")
        credentials = {"email": "workspace@example.org", "password": "restaurant-test-account"}

        own = await client.post("/api/v1/auth/login", json={**credentials, "tenant_id": first["tenant"]["id"]})
        assert own.status_code == 200
        assert (await client.post("/api/v1/auth/login", json={
            **credentials, "tenant_id": second["tenant"]["id"],
        })).status_code == 401
        assert (await client.post("/api/v1/auth/login", json={
            **credentials, "branch_id": second["branches"][0]["id"],
        })).status_code == 403

        menu = await client.post("/api/v1/menu/categories", headers=auth(second), json={"name": "Separate Menu"})
        assert menu.status_code == 200
        categories = (await client.get("/api/v1/menu/categories", headers=auth(first))).json()["data"]
        assert categories == []

        orders = get_collection("orders")
        for session in (second, first):
            await orders.insert_one({
                "id": "shared-order-number", "_id": session["tenant"]["id"],
                "tenant_id": session["tenant"]["id"], "branch_id": session["branches"][0]["id"],
                "status": "preparing",
            })
        updated = await client.patch("/api/v1/kitchen/tickets/shared-order-number/status",
                                     headers=auth(first), params={"status": "ready"})
        assert updated.status_code == 200
        assert updated.json()["data"]["tenant_id"] == first["tenant"]["id"]
        assert (await orders.find_one({"tenant_id": second["tenant"]["id"]}))["status"] == "preparing"

    with TestClient(app).websocket_connect(
        f"/ws/branch:{first['branches'][0]['id']}:inventory",
        subprotocols=["aura.session", f"bearer.{first['access_token']}"],
    ) as socket:
        socket.send_text("ping")
        assert socket.receive_json() == {"event": "PONG", "data": "ping"}

    for channel, protocols in (
        (f"tenant:{second['tenant']['id']}:inventory", ["aura.session", f"bearer.{first['access_token']}"]),
        (f"branch:{second['branches'][0]['id']}:inventory", ["aura.session", f"bearer.{first['access_token']}"]),
        (f"branch:{first['branches'][0]['id']}:inventory", []),
    ):
        with pytest.raises(WebSocketDisconnect):
            with TestClient(app).websocket_connect(f"/ws/{channel}", subprotocols=protocols):
                pytest.fail("The private live feed must require an authorized restaurant session")


@pytest.mark.asyncio
async def test_running_the_seed_creates_and_restores_the_demo_logins(isolated_restaurants):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        other = await register_restaurant(client, "unseeded")
        users = get_collection("users")
        other_scope = {"id": other["user"]["id"], "tenant_id": other["tenant"]["id"]}
        other_before = await users.find_one(other_scope)
        seed = "/api/v1/seed/generate"
        assert (await client.post(seed)).status_code == 200

        cashier_scope = {"id": "user-cashier", "tenant_id": DEMO_TENANT_ID}
        await users.update_one(cashier_scope, {"$set": {
            "hashed_password": get_password_hash("different-password"), "is_active": False,
        }})
        assert (await client.post(seed)).status_code == 200
        for username, role in (("admin", "organization_owner"), ("superadmin", "super_admin"),
                               ("cashier", "cashier"), ("Headchef", "chef")):
            login = await client.post("/api/v1/auth/login", json={"username": username, "password": "12345"})
            assert login.status_code == 200
            assert login.json()["data"]["user"]["role"] == role
            assert login.json()["data"]["user"]["tenant_id"] == DEMO_TENANT_ID
            assert await users.count_documents({"tenant_id": DEMO_TENANT_ID, "username": username}) == 1
        assert await users.find_one(other_scope) == other_before
