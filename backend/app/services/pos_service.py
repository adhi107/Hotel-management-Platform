import uuid
from typing import Dict, Any, List, Optional
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from app.core.database import get_collection
from app.core.tenant_context import TenantContext
from app.core.exceptions import AppException, NotFoundException, BadRequestException
from app.schemas.pos import BillCharges, BillTemplate, QuickSaleRequest, CreateOrderRequest, ProcessPaymentRequest
from app.websocket.manager import ws_manager
from app.services.inventory_service import InventoryService
import logging

logger = logging.getLogger("aura.pos")


def bill_total(subtotal: float, tax: float, discount: float, charges: list[dict]) -> float:
    return max(0.0, round(subtotal + tax - discount + sum(charge["amount"] for charge in charges), 2))


def bill_tax(subtotal: float, tax_percent: float) -> float:
    precision = Decimal("0.01")
    amount = Decimal(str(subtotal)).quantize(precision, rounding=ROUND_HALF_UP)
    tax = amount * Decimal(str(tax_percent)) / 100
    return float(tax.quantize(precision, rounding=ROUND_HALF_UP))


def can_edit_bill(order: dict) -> bool:
    return (
        not order.get("payments")
        and order.get("payment_status") not in {"paid", "partially_paid", "refunded"}
        and order.get("status") not in {"completed", "cancelled", "refunded", "voided"}
    )


class PosService:
    def __init__(self):
        self.orders_col = get_collection("orders")
        self.tables_col = get_collection("tables")
        self.products_col = get_collection("products")
        self.tenants_col = get_collection("tenants")
        self.ingredients_col = get_collection("ingredients")
        self.recipes_col = get_collection("recipes")
        self.khata_col = get_collection("customer_khata")
        self.customers_col = get_collection("customers")

    async def check_menu_availability(self, tenant_id: str, items) -> None:
        names = {item.product_id: item.product_name for item in items if item.product_id}
        if not names:
            return
        available = {
            product["id"] async for product in self.products_col.find({
                "tenant_id": tenant_id, "id": {"$in": list(names)}, "is_available": {"$ne": False},
                "is_active": {"$ne": False}, "is_deleted": {"$ne": True},
            }, {"_id": 0, "id": 1})
        }
        missing = [name for product_id, name in names.items() if product_id not in available]
        if missing:
            raise AppException(409, "ITEM_UNAVAILABLE", f"{missing[0]} is no longer available. Update the order and try again.")

    async def check_customer(self, tenant_id: str, customer_id: str | None) -> None:
        if customer_id and not await self.customers_col.find_one({
            "id": customer_id, "tenant_id": tenant_id, "is_deleted": {"$ne": True},
        }):
            raise NotFoundException("Customer", customer_id)

    async def quick_sale(self, req: QuickSaleRequest) -> Dict[str, Any]:
        tenant_id = TenantContext.get_tenant_id()
        branch_id = TenantContext.get_branch_id()
        user = TenantContext.get_current_user()
        await self.check_menu_availability(tenant_id, req.items)
        await self.check_customer(tenant_id, req.customer_id)

        order_id = str(uuid.uuid4())
        short_num = f"QS-{datetime.now().strftime('%H%M%S')}"

        subtotal = 0.0
        items_doc = []
        for itm in req.items:
            t_price = itm.unit_price * itm.quantity
            subtotal += t_price
            items_doc.append({
                "id": str(uuid.uuid4()),
                "product_id": itm.product_id or str(uuid.uuid4()),
                "product_name": itm.product_name,
                "unit_price": itm.unit_price,
                "quantity": itm.quantity,
                "total_price": t_price,
                "status": "completed"
            })

        # Calculate tax from tenant settings
        tenant = await self.tenants_col.find_one({"id": tenant_id})
        tax_pct = tenant.get("config", {}).get("tax_percent", 0.0) if tenant else 0.0
        tax_amount = bill_tax(subtotal, tax_pct)
        charges = ((tenant or {}).get("bill_template") or {}).get("charges", [])
        grand_total = bill_total(subtotal, tax_amount, req.discount_amount, charges)

        payment_entry = {
            "method": req.payment_method,
            "amount": grand_total,
            "transaction_ref": f"TXN-{order_id[:8].upper()}",
            "status": "completed",
            "created_at": datetime.now(timezone.utc).isoformat()
        }

        order_doc = {
            "_id": order_id,
            "id": order_id,
            "tenant_id": tenant_id,
            "branch_id": branch_id,
            "order_number": short_num,
            "order_type": "quick_sale",
            "customer_id": req.customer_id,
            "customer_name": req.customer_name or "Walk-in Customer",
            "customer_phone": req.customer_phone,
            "server_id": user.get("id") if user else None,
            "server_name": user.get("role") if user else "Cashier",
            "items": items_doc,
            "subtotal": subtotal,
            "tax_amount": tax_amount,
            "tax_percent": tax_pct,
            "charges": charges,
            "discount_amount": req.discount_amount,
            "grand_total": grand_total,
            "status": "completed",
            "payment_status": "paid",
            "payments": [payment_entry],
            "notes": req.notes,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat(),
            "completed_at": datetime.now(timezone.utc).isoformat()
        }
        await self.orders_col.insert_one(order_doc)

        # If payment is Khata / Credit, record in Customer Khata
        if req.payment_method == "khata" and req.customer_phone:
            khata_rec = await self.khata_col.find_one({"tenant_id": tenant_id, "customer_phone": req.customer_phone})
            khata_entry = {
                "id": str(uuid.uuid4()),
                "entry_type": "credit",
                "amount": grand_total,
                "order_id": order_id,
                "description": f"Quick Sale Order #{short_num}",
                "created_at": datetime.now(timezone.utc).isoformat()
            }
            if khata_rec:
                new_bal = khata_rec.get("current_balance", 0.0) + grand_total
                new_cred = khata_rec.get("total_credit", 0.0) + grand_total
                entries = khata_rec.get("entries", [])
                entries.append(khata_entry)
                await self.khata_col.update_one(
                    {"id": khata_rec["id"], "tenant_id": tenant_id},
                    {"$set": {"current_balance": new_bal, "total_credit": new_cred, "entries": entries}}
                )
            else:
                new_khata = {
                    "_id": str(uuid.uuid4()),
                    "id": str(uuid.uuid4()),
                    "tenant_id": tenant_id,
                    "branch_id": branch_id,
                    "customer_id": req.customer_id or str(uuid.uuid4()),
                    "customer_name": req.customer_name or "Credit Customer",
                    "customer_phone": req.customer_phone,
                    "credit_limit": 5000.0,
                    "total_credit": grand_total,
                    "total_paid": 0.0,
                    "current_balance": grand_total,
                    "status": "active",
                    "entries": [khata_entry],
                    "created_at": datetime.now(timezone.utc).isoformat(),
                    "updated_at": datetime.now(timezone.utc).isoformat()
                }
                await self.khata_col.insert_one(new_khata)

        # Automatically deduct recipe inventory in real-time
        try:
            await InventoryService().deduct_order_inventory(order_doc)
        except Exception as e:
            logger.warning(f"Automatic inventory deduction failed for quick sale {order_id}: {e}")

        # Broadcast order to real-time websocket
        if branch_id:
            await ws_manager.broadcast_to_channel(f"branch:{branch_id}:pos", {
                "event": "NEW_ORDER",
                "data": order_doc
            })

        return order_doc

    async def create_order(
        self, req: CreateOrderRequest, *, guest_order_id: Optional[str] = None, guest_count: Optional[int] = None,
    ) -> Dict[str, Any]:
        tenant_id = TenantContext.get_tenant_id()
        branch_id = TenantContext.get_branch_id()
        user = TenantContext.get_current_user()

        order_id = guest_order_id or str(uuid.uuid4())
        short_num = f"WEB-{order_id[:8].upper()}" if guest_order_id else f"ORD-{datetime.now().strftime('%H%M%S')}"
        pending_approval = bool(guest_order_id and req.order_type == "takeaway")
        await self.check_menu_availability(tenant_id, req.items)
        await self.check_customer(tenant_id, req.customer_id)

        subtotal = 0.0
        items_doc = []
        for itm in req.items:
            item_dict = itm.model_dump()
            if not item_dict.get("id"):
                item_dict["id"] = str(uuid.uuid4())
            if not item_dict.get("product_id"):
                item_dict["product_id"] = str(uuid.uuid4())
            calc_total = item_dict.get("total_price") or (item_dict.get("unit_price", 0.0) * item_dict.get("quantity", 1))
            item_dict["total_price"] = calc_total
            subtotal += calc_total
            items_doc.append(item_dict)

        tenant = await self.tenants_col.find_one({"id": tenant_id})
        tax_pct = tenant.get("config", {}).get("tax_percent", 5.0) if tenant else 5.0
        tax_amount = bill_tax(subtotal, tax_pct)
        charges = ((tenant or {}).get("bill_template") or {}).get("charges", [])
        grand_total = bill_total(subtotal, tax_amount, req.discount_amount, charges)
        if req.expected_total is not None and round(req.expected_total, 2) != grand_total:
            raise AppException(409, "BILL_TOTAL_CHANGED", "The bill total changed. Review the new total and try again.")

        table_number = req.table_number
        if req.table_id and not guest_order_id:
            table_scope = {"id": req.table_id, "tenant_id": tenant_id, "is_deleted": {"$ne": True}}
            if branch_id:
                table_scope["branch_id"] = branch_id
            tbl = await self.tables_col.find_one(table_scope)
            if not tbl:
                raise NotFoundException("Table", req.table_id)
            table_number = tbl.get("table_number") or req.table_number
            claimed = await self.tables_col.update_one(
                {**table_scope, "guest_reservation_id": None},
                {"$set": {"status": "occupied", "current_order_id": order_id}}
            )
            if not claimed.matched_count:
                raise AppException(409, "TABLE_RESERVED", "This table already has a guest booking.")
            if branch_id:
                await ws_manager.broadcast_to_channel(f"branch:{branch_id}:tables", {
                    "event": "TABLE_UPDATED",
                    "data": {"id": req.table_id, "status": "occupied", "table_number": table_number}
                })

        # Check if payments were supplied with creation
        payment_entries = []
        for p in req.payments:
            p_dict = p.model_dump()
            p_dict["created_at"] = datetime.now(timezone.utc).isoformat()
            if not p_dict.get("transaction_ref"):
                p_dict["transaction_ref"] = f"TXN-{order_id[:6].upper()}"
            payment_entries.append(p_dict)

        total_paid = sum(p.get("amount", 0.0) for p in payment_entries)
        is_paid = len(payment_entries) > 0 and total_paid >= grand_total

        order_doc = {
            "_id": order_id,
            "id": order_id,
            "tenant_id": tenant_id,
            "branch_id": branch_id,
            "order_number": short_num,
            "order_type": req.order_type,
            "table_id": req.table_id,
            "table_number": table_number,
            "customer_id": req.customer_id,
            "customer_name": req.customer_name or "Dine-in Guest",
            "customer_phone": req.customer_phone,
            "server_id": user.get("id") if user else None,
            "server_name": user.get("role") if user else "Server",
            "items": items_doc,
            "subtotal": subtotal,
            "tax_amount": tax_amount,
            "tax_percent": tax_pct,
            "charges": charges,
            "discount_amount": req.discount_amount,
            "discount_reason": req.discount_reason,
            "grand_total": grand_total,
            "status": "pending_approval" if pending_approval else ("completed" if is_paid else "confirmed"),
            "payment_status": "paid" if is_paid else ("partially_paid" if total_paid > 0 else "pending"),
            "payments": payment_entries,
            "notes": req.notes,
            "kitchen_notes": req.kitchen_notes,
            "idempotency_key": req.idempotency_key,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat(),
            "completed_at": datetime.now(timezone.utc).isoformat() if is_paid else None
        }
        if guest_order_id:
            order_doc["source"] = "guest_booking"
            if guest_count is not None:
                order_doc["guests"] = guest_count
            reservation = None
            if req.table_id and guest_count is not None:
                scope = {"id": req.table_id, "tenant_id": tenant_id, "branch_id": branch_id}
                claimed = await self.tables_col.update_one({
                    **scope, "status": "available", "current_order_id": None,
                    "guest_reservation_id": None, "capacity": {"$gte": guest_count},
                    "is_active": {"$ne": False}, "is_deleted": {"$ne": True},
                }, {"$set": {"status": "reserved", "current_order_id": order_id, "guest_reservation_id": order_id}})
                if not claimed.matched_count:
                    retry = await self.orders_col.find_one({"_id": order_id, "tenant_id": tenant_id, "branch_id": branch_id})
                    if retry:
                        return retry
                    raise AppException(409, "TABLE_UNAVAILABLE", "That table is no longer free or is too small. Choose another table.")
                reservation = {**scope, "guest_reservation_id": order_id}

            try:
                result = await self.orders_col.update_one(
                    {"_id": order_id, "tenant_id": tenant_id, "branch_id": branch_id}, {"$setOnInsert": order_doc}, upsert=True,
                )
            except Exception:
                existing = await self.orders_col.find_one({"_id": order_id, "tenant_id": tenant_id, "branch_id": branch_id})
                if not existing:
                    if reservation:
                        await self.release_guest_table(reservation)
                    raise
            else:
                existing = None if result.upserted_id else await self.orders_col.find_one({"_id": order_id, "tenant_id": tenant_id, "branch_id": branch_id})

            if existing:
                if reservation and existing.get("table_id") != req.table_id:
                    await self.release_guest_table(reservation)
                return existing
            if reservation and branch_id:
                await ws_manager.broadcast_to_channel(f"branch:{branch_id}:tables", {
                    "event": "TABLE_UPDATED",
                    "data": {"id": req.table_id, "status": "reserved", "table_number": table_number},
                })
        else:
            await self.orders_col.insert_one(order_doc)

        if pending_approval:
            await ws_manager.broadcast_to_channel(f"branch:{branch_id}:pos", {"event": "ORDER_CREATED", "data": order_doc})
        else:
            await self.dispatch_order(order_doc)
        return order_doc

    async def release_guest_table(self, reservation: dict) -> None:
        await self.tables_col.update_one(reservation, {"$set": {
            "status": "available", "current_order_id": None, "guest_reservation_id": None,
        }})

    async def dispatch_order(self, order_doc: Dict[str, Any]) -> None:
        try:
            await InventoryService().deduct_order_inventory(order_doc)
        except Exception as e:
            logger.warning("Automatic inventory deduction failed for order %s: %s", order_doc["id"], e)

        branch_id = order_doc.get("branch_id")
        if branch_id:
            await ws_manager.broadcast_to_channel(f"branch:{branch_id}:pos", {"event": "ORDER_CREATED", "data": order_doc})
            await ws_manager.broadcast_to_channel(f"branch:{branch_id}:kds", {"event": "KDS_TICKET_NEW", "data": order_doc})

    async def process_payment(self, order_id: str, req: ProcessPaymentRequest) -> Dict[str, Any]:
        tenant_id = TenantContext.get_tenant_id()
        branch_id = TenantContext.get_branch_id()
        order = await self.orders_col.find_one({"id": order_id, "tenant_id": tenant_id})
        if not order:
            raise NotFoundException("Order", order_id)

        payment_entries = [p.model_dump() for p in req.payments]
        for p in payment_entries:
            p["created_at"] = datetime.now(timezone.utc).isoformat()
            if not p.get("transaction_ref"):
                p["transaction_ref"] = f"TXN-{order_id[:6].upper()}"

        existing_payments = order.get("payments", [])
        combined_payments = existing_payments + payment_entries
        total_collected = sum(p.get("amount", 0.0) for p in combined_payments)

        if order.get("status") == "pending_approval":
            raise BadRequestException("This parcel is still awaiting owner approval.")

        new_payment_status = "paid" if total_collected >= order.get("grand_total", 0.0) else "partially_paid"
        new_order_status = "completed" if new_payment_status == "paid" else order.get("status")

        update_data = {
            "payments": combined_payments,
            "payment_status": new_payment_status,
            "status": new_order_status,
            "tip_amount": req.tip_amount,
            "updated_at": datetime.now(timezone.utc).isoformat(),
            "completed_at": datetime.now(timezone.utc).isoformat() if new_payment_status == "paid" else None
        }
        updated = await self.orders_col.update_one(
            {"id": order_id, "tenant_id": tenant_id, "updated_at": order.get("updated_at")},
            {"$set": update_data},
        )
        if not updated.matched_count:
            raise AppException(409, "ORDER_CHANGED", "The order changed. Refresh the bill before recording payment.")

        # Free up table if dine_in
        if new_payment_status == "paid" and order.get("table_id") and order.get("source") != "guest_booking":
            released = await self.tables_col.update_one(
                {"id": order["table_id"], "tenant_id": tenant_id, "current_order_id": order_id},
                {"$set": {"status": "available", "current_order_id": None}}
            )
            if branch_id and released.matched_count:
                await ws_manager.broadcast_to_channel(f"branch:{branch_id}:tables", {
                    "event": "TABLE_UPDATED",
                    "data": {"id": order["table_id"], "status": "available"}
                })

        updated_order = await self.orders_col.find_one({"id": order_id, "tenant_id": tenant_id})

        if branch_id:
            await ws_manager.broadcast_to_channel(f"branch:{branch_id}:pos", {"event": "PAYMENT_COMPLETED", "data": updated_order})

        return updated_order

    async def get_order_bill(self, order_id: str) -> Dict[str, Any]:
        query = {"id": order_id, "tenant_id": TenantContext.get_tenant_id(), "is_deleted": {"$ne": True}}
        if branch_id := TenantContext.get_branch_id():
            query["branch_id"] = branch_id
        order = await self.orders_col.find_one(query)
        if not order:
            raise NotFoundException("Order", order_id)
        return await self.build_order_bill(order)

    async def save_bill_template(self, template: BillTemplate) -> dict:
        data = template.model_dump()
        result = await self.tenants_col.update_one(
            {"id": TenantContext.get_tenant_id()}, {"$set": {"bill_template": data}},
        )
        if not result.matched_count:
            raise NotFoundException("Business")
        return data

    async def update_bill_charges(self, order_id: str, details: BillCharges) -> dict:
        query = {"id": order_id, "tenant_id": TenantContext.get_tenant_id(), "is_deleted": {"$ne": True}}
        order = await self.orders_col.find_one(query)
        if not order:
            raise NotFoundException("Order", order_id)
        if not can_edit_bill(order):
            raise AppException(409, "BILL_LOCKED", "Charges can only be edited before payment.")
        charges = details.model_dump()["charges"]
        updated = {
            "charges": charges,
            "grand_total": bill_total(
                order.get("subtotal", 0), order.get("tax_amount", 0), order.get("discount_amount") or 0, charges,
            ),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        result = await self.orders_col.update_one(
            {**query, "updated_at": order.get("updated_at")}, {"$set": updated},
        )
        if not result.matched_count:
            raise AppException(409, "ORDER_CHANGED", "The order changed. Reopen the bill and try again.")
        return await self.build_order_bill({**order, **updated})

    async def build_order_bill(self, order: Dict[str, Any]) -> Dict[str, Any]:
        tenant_id = order["tenant_id"]
        tenant = await self.tenants_col.find_one({"id": tenant_id})
        branch = await get_collection("branches").find_one({"tenant_id": tenant_id, "id": order.get("branch_id")})
        config = (tenant or {}).get("config") or {}
        paid = round(sum(item.get("amount") or 0 for item in order.get("payments") or []), 2)
        status = order.get("status") or "unknown"
        subtotal = order.get("subtotal") or 0
        tax = order.get("tax_amount") or 0
        tax_percent = order.get("tax_percent")
        if tax_percent is None and subtotal:
            # Older orders kept the amount and subtotal, but lacked the separate rate.
            tax_percent = round(tax / subtotal * 100, 2)
        return {
            "id": order["id"],
            "restaurant": config.get("restaurant_name") or (tenant or {}).get("name") or "Hotel Management",
            "branch": branch.get("name") if branch else None,
            "branch_address": branch.get("address") if branch else None,
            "currency": config.get("currency_symbol", "₹"),
            "number": order["order_number"],
            "order_type": order.get("order_type"),
            "table_number": order.get("table_number"),
            "customer_name": order.get("customer_name"),
            "pickup_name": order.get("customer_name") if order.get("order_type") == "takeaway" else None,
            "created_at": order.get("created_at"),
            "approved_at": order.get("approved_at"),
            "status": status,
            "printable": status != "pending_approval",
            "charges_editable": can_edit_bill(order),
            "paper_size": ((tenant or {}).get("bill_template") or {}).get("paper_size", "a4"),
            "items": [{
                "name": item.get("product_name") or "Item", "quantity": item.get("quantity", 0),
                "unit_price": item.get("unit_price", 0), "total": item.get("total_price", 0),
            } for item in order.get("items") or []],
            "subtotal": subtotal,
            "tax": tax,
            "tax_percent": tax_percent,
            "charges": order.get("charges") or [],
            "discount": order.get("discount_amount") or 0,
            "total": order.get("grand_total", 0),
            "paid": paid,
            "payment_status": order.get("payment_status") or "pending",
        }

    async def get_orders(self, status: Optional[str] = None, limit: int = 100) -> List[Dict[str, Any]]:
        tenant_id = TenantContext.get_tenant_id()
        branch_id = TenantContext.get_branch_id()
        query: Dict[str, Any] = {
            "tenant_id": tenant_id,
            "is_deleted": {"$ne": True}
        }
        if branch_id:
            query["branch_id"] = branch_id
        if status and status.lower() != "all":
            query["status"] = status.lower()

        cursor = self.orders_col.find(query).sort("created_at", -1)
        return await cursor.to_list(limit)
