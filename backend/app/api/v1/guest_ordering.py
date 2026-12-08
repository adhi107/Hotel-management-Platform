import uuid
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field, UUID4

from app.core.config import DEMO_TENANT_ID, settings
from app.core.database import get_collection
from app.core.dependencies import get_current_user
from app.core.exceptions import AppException, BadRequestException, ForbiddenException, NotFoundException
from app.core.tenant_context import TenantContext
from app.schemas.common import APIResponse
from app.schemas.pos import CreateOrderItemInput, CreateOrderRequest
from app.services.pos_service import PosService

router = APIRouter(prefix="/guest-ordering", tags=["Guest ordering"])
pos = PosService()
OrderMode = Literal["dine_in", "takeaway"]
ACTIVE = {"is_active": {"$ne": False}, "is_deleted": {"$ne": True}}


class GuestItem(BaseModel):
    product_id: str = Field(min_length=1, max_length=100)
    quantity: int = Field(ge=1, le=20, strict=True)


class GuestOrder(BaseModel):
    request_id: UUID4
    expected_total: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    mode: OrderMode
    table_id: str | None = Field(default=None, max_length=100)
    guests: int | None = Field(default=None, ge=1, le=10_000, strict=True)
    pickup_name: str | None = Field(default=None, max_length=80)
    items: list[GuestItem] = Field(min_length=1, max_length=40)


def enabled_modes(tenant):
    if (tenant["id"] == DEMO_TENANT_ID and not settings.demo_accounts_enabled
            or tenant.get("status", "active") != "active"):
        return []
    features = tenant.get("features") or {}
    if features.get("kitchen_display") is False:
        return []
    return [mode for mode, flag in (("dine_in", "qr_ordering"), ("takeaway", "online_ordering"))
            if features.get(flag) is True]


def product_query(tenant_id, branch_id):
    return {
        "tenant_id": tenant_id,
        "is_available": {"$ne": False},
        **ACTIVE,
        "$or": [{"branch_id": None}, {"branch_id": branch_id}],
    }


async def get_location(branch_id: str, mode: OrderMode):
    branch = await get_collection("branches").find_one({"id": branch_id, **ACTIVE})
    if branch:
        tenant = await get_collection("tenants").find_one({"id": branch["tenant_id"], **ACTIVE})
        if tenant and mode in enabled_modes(tenant):
            return tenant, branch
    raise NotFoundException("Ordering location", branch_id)


@router.get("/locations")
async def list_locations():
    locations = []
    tenants = await get_collection("tenants").find(ACTIVE).sort("name", 1).to_list(200)
    for tenant in tenants:
        modes = enabled_modes(tenant)
        if not modes:
            continue
        branches = await get_collection("branches").find({"tenant_id": tenant["id"], **ACTIVE}).sort("name", 1).to_list(100)
        for branch in branches:
            locations.append({
                "id": branch["id"], "restaurant": tenant["name"],
                "name": branch["name"], "city": branch.get("city"), "modes": modes,
            })
    return APIResponse(data=locations)


async def list_free_tables(tenant_id: str, branch_id: str, guests: int = 1):
    tables = await get_collection("tables").find({
        "tenant_id": tenant_id, "branch_id": branch_id,
        "status": "available", "current_order_id": None, "guest_reservation_id": None,
        "capacity": {"$gte": guests}, **ACTIVE,
    }).sort("table_number", 1).to_list(300)
    areas = await get_collection("sections").find({
        "tenant_id": tenant_id, "branch_id": branch_id, **ACTIVE,
    }).to_list(100)
    sections = {area["id"]: area["name"] for area in areas}
    return [{
        "id": table["id"], "number": table["table_number"], "capacity": table["capacity"],
        "shape": table.get("shape"), "area": table.get("section_name") or sections.get(table.get("section_id")),
    } for table in tables]


@router.get("/locations/{branch_id}/tables")
async def get_free_tables(branch_id: str, guests: int = Query(ge=1, le=10_000)):
    tenant, branch = await get_location(branch_id, "dine_in")
    return APIResponse(data=await list_free_tables(tenant["id"], branch["id"], guests))


@router.get("/locations/{branch_id}/menu")
async def get_menu(branch_id: str, mode: OrderMode):
    tenant, branch = await get_location(branch_id, mode)
    tenant_id = tenant["id"]
    products = await get_collection("products").find(product_query(tenant_id, branch["id"])).sort("name", 1).to_list(500)
    categories = await get_collection("categories").find({"tenant_id": tenant_id, **ACTIVE}).sort("sort_order", 1).to_list(200)
    tables = await list_free_tables(tenant_id, branch["id"]) if mode == "dine_in" else []
    config = tenant.get("config") or {}
    return APIResponse(data={
        "currency": config.get("currency_symbol", "₹"),
        "tax_percent": config.get("tax_percent", 5.0),
        "charges": (tenant.get("bill_template") or {}).get("charges", []),
        "products": [{
            "id": item["id"], "name": item["name"], "price": item.get("base_price", 0),
            "description": item.get("description"), "image_url": item.get("image_url"),
            "category_id": item.get("category_id"),
        } for item in products],
        "categories": [{"id": item["id"], "name": item["name"]} for item in categories],
        "tables": tables,
    })


def order_confirmation(order):
    return {"number": order["order_number"], "total": order["grand_total"], "status": order["status"],
            "table_number": order.get("table_number"), "guests": order.get("guests")}


@router.post("/locations/{branch_id}/orders", status_code=201)
async def place_guest_order(branch_id: str, request: GuestOrder, http_request: Request):
    tenant, branch = await get_location(branch_id, request.mode)
    tenant_id = tenant["id"]
    org_id = branch.get("organization_id")
    http_request.state.guest_audit_scope = (tenant_id, org_id, branch_id)
    order_id = str(uuid.uuid5(uuid.NAMESPACE_URL, f"guest-order:{tenant_id}:{branch_id}:{request.request_id}"))
    existing = await pos.orders_col.find_one({"_id": order_id, "tenant_id": tenant_id, "branch_id": branch_id})
    if existing:
        return APIResponse(data=order_confirmation(existing))

    if request.mode == "dine_in":
        if request.guests is None:
            raise BadRequestException("Enter the number of guests.")
        table = await get_collection("tables").find_one({
            "id": request.table_id, "tenant_id": tenant_id, "branch_id": branch_id, **ACTIVE,
        })
        if not table:
            raise BadRequestException("Select a table at this restaurant.")
        table_number = table["table_number"]
        customer = "Dine-in guest"
    else:
        table_number = None
        customer = (request.pickup_name or "").strip()
        if not customer:
            raise BadRequestException("Enter a pickup name for your parcel.")

    quantity_by_id = {item.product_id: item.quantity for item in request.items}
    if len(quantity_by_id) != len(request.items):
        raise BadRequestException("Choose each menu item once and set its quantity.")
    products = await get_collection("products").find({
        **product_query(tenant_id, branch_id), "id": {"$in": list(quantity_by_id)},
    }).to_list(len(quantity_by_id))
    if len(products) != len(quantity_by_id):
        raise AppException(409, "ITEM_UNAVAILABLE", "An item is no longer available. Review your order and try again.")
    items = [CreateOrderItemInput(
        product_id=item["id"], product_name=item["name"], unit_price=item.get("base_price", 0),
        quantity=quantity_by_id[item["id"]], cost_price=item.get("cost_price") or 0,
        kitchen_station=item.get("kitchen_station") or "Kitchen",
    ) for item in products]

    TenantContext.set_tenant_id(tenant_id)
    TenantContext.set_org_id(org_id)
    TenantContext.set_branch_id(branch_id)
    TenantContext.set_current_user(None)
    order = await pos.create_order(CreateOrderRequest(
        order_type=request.mode, table_id=request.table_id if request.mode == "dine_in" else None,
        table_number=table_number, customer_name=customer, items=items, expected_total=request.expected_total,
    ), guest_order_id=order_id, guest_count=request.guests if request.mode == "dine_in" else None)
    return APIResponse(data=order_confirmation(order))


def require_order_owner(user: dict = Depends(get_current_user)):
    if user["role"] != "organization_owner" or not user.get("tenant_id"):
        raise ForbiddenException("Only the restaurant owner can approve parcel orders.")
    return user


def parcel_scope(user):
    return {"tenant_id": user["tenant_id"], "source": "guest_booking",
            "order_type": "takeaway", "is_deleted": {"$ne": True}}


def pending_scope(user):
    return {**parcel_scope(user), "status": "pending_approval"}


async def order_summary(orders, tenant_id):
    branches = await get_collection("branches").find({"tenant_id": tenant_id}).to_list(200)
    names = {branch["id"]: branch["name"] for branch in branches}
    return [{
        "id": order["id"], "number": order["order_number"], "pickup_name": order["customer_name"],
        "branch": names.get(order["branch_id"], "Restaurant"), "total": order["grand_total"],
        "table_number": order.get("table_number"), "guests": order.get("guests"), "status": order["status"],
        "items": [{"name": item["product_name"], "quantity": item["quantity"]} for item in order["items"]],
    } for order in orders]


def table_order_scope(user):
    return {"tenant_id": user["tenant_id"], "source": "guest_booking",
            "order_type": "dine_in", "is_deleted": {"$ne": True}}


@router.get("/table-orders")
async def guest_table_orders(user: dict = Depends(require_order_owner)):
    orders = await pos.orders_col.find({
        **table_order_scope(user), "bill_printed_at": None,
    }).sort("created_at", -1).to_list(12)
    return APIResponse(data=await order_summary(orders, user["tenant_id"]))


@router.get("/table-orders/{order_id}/bill")
async def get_table_bill(order_id: str, user: dict = Depends(require_order_owner)):
    order = await pos.orders_col.find_one({
        **table_order_scope(user), "id": order_id, "status": "completed",
    })
    if not order:
        raise NotFoundException("Completed table order", order_id)
    return APIResponse(data=await pos.build_order_bill(order))


@router.post("/table-orders/{order_id}/printed")
async def mark_table_bill_printed(order_id: str, user: dict = Depends(require_order_owner)):
    query = {**table_order_scope(user), "id": order_id, "status": "completed"}
    if not await pos.orders_col.find_one(query):
        raise NotFoundException("Completed table order", order_id)
    await pos.orders_col.update_one({**query, "bill_printed_at": None}, {"$set": {
        "bill_printed_at": datetime.now(timezone.utc).isoformat(), "bill_printed_by": user["id"],
    }})
    return APIResponse(data={"printed": True})


@router.get("/parcels")
async def list_parcels(state: Literal["pending", "approved"] = "pending", user: dict = Depends(require_order_owner)):
    if state == "approved":
        query = {**parcel_scope(user), "approved_at": {"$ne": None}}
        orders = await pos.orders_col.find(query).sort("approved_at", -1).to_list(20)
    else:
        orders = await pos.orders_col.find(pending_scope(user)).sort("created_at", 1).to_list(100)
    return APIResponse(data=await order_summary(orders, user["tenant_id"]))


@router.get("/parcels/{order_id}/bill")
async def get_parcel_bill(order_id: str, user: dict = Depends(require_order_owner)):
    order = await pos.orders_col.find_one({
        "id": order_id, **parcel_scope(user), "approved_at": {"$ne": None},
    })
    if not order:
        raise NotFoundException("Approved parcel", order_id)
    return APIResponse(data=await pos.build_order_bill(order))


@router.post("/parcels/{order_id}/approve")
async def approve_parcel(order_id: str, request: Request, user: dict = Depends(require_order_owner)):
    query = {"id": order_id, **pending_scope(user)}
    order = await pos.orders_col.find_one(query)
    if not order:
        raise NotFoundException("Pending parcel", order_id)
    now = datetime.now(timezone.utc).isoformat()
    changes = {"status": "accepted", "approved_at": now, "approved_by": user["id"], "updated_at": now}
    result = await pos.orders_col.update_one(query, {"$set": changes})
    if not result.matched_count:
        raise BadRequestException("This parcel has already been reviewed.")
    order.update(changes)
    TenantContext.set_branch_id(order["branch_id"])
    request.state.audit_branch_id = order["branch_id"]
    await pos.dispatch_order(order)
    return APIResponse(data=order_confirmation(order))
