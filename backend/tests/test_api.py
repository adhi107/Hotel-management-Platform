import pytest
from bson import ObjectId
from httpx import AsyncClient, ASGITransport
from app.main import app
from app.core.config import settings
from app.core.database import get_collection
from app.core.security import get_password_hash
from app.services.seed_service import SeedService

@pytest.mark.asyncio
async def test_health_check():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        response = await ac.get("/health")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "healthy"

@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("username", "role"),
    [
        ("admin", "organization_owner"),
        ("Headchef", "chef"),
        ("superadmin", "super_admin"),
        ("cashier", "cashier"),
    ],
)
async def test_auth_and_login(username, role):
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        # 1. Login with seeded test account
        login_res = await ac.post("/api/v1/auth/login", json={
            "username": username,
            "password": "12345",
        })
        assert login_res.status_code == 200
        res_data = login_res.json()
        assert res_data["success"] is True
        token = res_data["data"]["access_token"]
        assert token is not None

        # 2. Query Me endpoint with Bearer token
        headers = {"Authorization": f"Bearer {token}"}
        me_res = await ac.get("/api/v1/auth/me", headers=headers)
        assert me_res.status_code == 200
        assert me_res.json()["data"]["role"] == role
        assert me_res.json()["data"]["username"] == username
        assert "hashed_password" not in me_res.json()["data"]

        platform_res = await ac.get("/api/v1/superadmin/stats", headers=headers)
        assert platform_res.status_code == (200 if role == "super_admin" else 403)

@pytest.mark.asyncio
async def test_migrate_existing_demo_cashier():
    users = get_collection("users")
    await users.update_one(
        {"id": "user-cashier"},
        {"$set": {"username": None, "hashed_password": get_password_hash("password123")}},
    )
    await SeedService.seed_enterprise_data()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        new_login = await ac.post("/api/v1/auth/login", json={"username": "CASHIER", "password": "12345"})
        assert new_login.status_code == 200
        assert new_login.json()["data"]["user"]["id"] == "user-cashier"
        old_login = await ac.post("/api/v1/auth/login", json={"email": "cashier@aura.io", "password": "password123"})
        assert old_login.status_code == 401

@pytest.mark.asyncio
async def test_demo_accounts_are_disabled_in_production(monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        response = await ac.post("/api/v1/auth/login", json={"username": "superadmin", "password": "12345"})
        assert response.status_code == 401
        assert (await ac.post("/api/v1/seed/generate")).status_code == 404

@pytest.mark.asyncio
async def test_quick_sale_and_pos():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        login_res = await ac.post("/api/v1/auth/login", json={
            "username": "cashier",
            "password": "12345",
        })
        token = login_res.json()["data"]["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        # Perform Quick Sale
        qs_res = await ac.post("/api/v1/pos/quick-sale", headers=headers, json={
            "items": [
                {"product_name": "Fresh Alphonso Mango Juice", "unit_price": 120.0, "quantity": 2}
            ],
            "payment_method": "upi",
            "customer_name": "Test Quick Buyer",
            "discount_amount": 0.0
        })
        assert qs_res.status_code == 200
        qs_data = qs_res.json()["data"]
        assert qs_data["status"] == "completed"
        assert qs_data["grand_total"] >= 240.0

@pytest.mark.asyncio
async def test_day_close_summary():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        login_res = await ac.post("/api/v1/auth/login", json={
            "email": "owner@aura.io",
            "password": "12345",
        })
        token = login_res.json()["data"]["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        summary_res = await ac.get("/api/v1/day-close/summary", headers=headers)
        assert summary_res.status_code == 200
        assert summary_res.json()["success"] is True
        assert "expected_cash" in summary_res.json()["data"]


@pytest.mark.asyncio
async def test_notifications_are_serializable_and_tenant_scoped():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        login = await ac.post("/api/v1/auth/login", json={"username": "admin", "password": "12345"})
        session = login.json()["data"]
        headers = {"Authorization": f"Bearer {session['access_token']}"}
        alerts = get_collection("alerts")
        await alerts.insert_one({
            "_id": ObjectId(), "id": "own-alert", "tenant_id": session["user"]["tenant_id"],
            "title": "Low stock", "is_resolved": False,
        })
        await alerts.insert_one({
            "_id": ObjectId(), "id": "other-alert", "tenant_id": "another-tenant",
            "title": "Low stock", "is_resolved": False,
        })

        response = await ac.get("/api/v1/alerts", headers=headers)
        assert response.status_code == 200
        own_alert = next(alert for alert in response.json()["data"] if alert["id"] == "own-alert")
        assert "_id" not in own_alert
        assert all(alert["id"] != "other-alert" for alert in response.json()["data"])

        assert (await ac.patch("/api/v1/alerts/other-alert/resolve", headers=headers)).status_code == 404
        assert (await ac.patch("/api/v1/alerts/own-alert/resolve", headers=headers)).status_code == 200
        response = await ac.get("/api/v1/alerts", headers=headers)
        assert all(alert["id"] != "own-alert" for alert in response.json()["data"])
