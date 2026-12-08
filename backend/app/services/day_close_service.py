import uuid
from typing import Dict, Any
from datetime import date, datetime, timezone
from app.core.database import get_collection
from app.core.exceptions import BadRequestException, TenantIsolationException
from app.core.tenant_context import TenantContext
from app.schemas.day_close import DayCloseAmountField, DayCloseCreate
from app.services.reporting_service import BUSINESS_TZ, ReportingService

class DayCloseService:
    def __init__(self):
        self.day_close_col = get_collection("day_close")
        self.reporting = ReportingService()

    def _tenant_scope(self) -> Dict[str, Any]:
        tenant_id = TenantContext.get_tenant_id()
        if not tenant_id:
            raise TenantIsolationException()
        return {"tenant_id": tenant_id}

    async def get_close_history(
        self,
        *,
        from_date: date | None,
        to_date: date | None,
        amount_field: DayCloseAmountField,
        min_amount: float | None,
        max_amount: float | None,
        sort: str,
        page: int,
        page_size: int,
    ) -> Dict[str, Any]:
        query = {**self._tenant_scope(), "is_deleted": {"$ne": True}}
        branch_id = TenantContext.get_branch_id()
        if branch_id:
            query["branch_id"] = branch_id

        date_range = {}
        if from_date:
            date_range["$gte"] = from_date.isoformat()
        if to_date:
            date_range["$lte"] = to_date.isoformat()
        if date_range:
            query["business_date"] = date_range

        amount_range = {}
        if min_amount is not None:
            amount_range["$gte"] = min_amount
        if max_amount is not None:
            amount_range["$lte"] = max_amount
        if amount_range:
            query[amount_field] = amount_range

        date_direction = 1 if sort == "oldest" else -1
        order = [("business_date", date_direction), ("closed_at", date_direction), ("id", date_direction)]
        if sort in ("amount_high", "amount_low"):
            order.insert(0, (amount_field, 1 if sort == "amount_low" else -1))

        total = await self.day_close_col.count_documents(query)
        cursor = self.day_close_col.find(query).sort(order).skip((page - 1) * page_size)
        records = await cursor.to_list(page_size)
        for record in records:
            record_id = record.pop("_id", None)
            record["id"] = str(record.get("id") or record_id)
        return {"items": records, "total": total}

    async def get_day_summary(self, business_date: date | None = None) -> Dict[str, Any]:
        self._tenant_scope()
        target_date = business_date or datetime.now(BUSINESS_TZ).date()
        day_orders = await self.reporting.live_orders(target_date, target_date)
        total_sales = sum(o.get("grand_total", 0.0) for o in day_orders if o.get("status") != "cancelled")
        total_orders = len(day_orders)
        
        cash_sales = 0.0
        upi_sales = 0.0
        card_sales = 0.0
        khata_sales = 0.0

        for o in day_orders:
            for p in o.get("payments", []):
                amt = p.get("amount", 0.0)
                m = p.get("method", "cash").lower()
                if m == "cash":
                    cash_sales += amt
                elif m == "upi":
                    upi_sales += amt
                elif m == "card":
                    card_sales += amt
                elif m == "khata":
                    khata_sales += amt

        # Expenses
        day_expenses = await self.reporting.live_expenses(target_date, target_date)
        total_expenses = sum(e.get("amount", 0.0) for e in day_expenses)

        # Drawer reconciliation adds the opening float when the register closes.
        expected_cash = max(0.0, cash_sales)

        return {
            "business_date": target_date.isoformat(),
            "total_orders": total_orders,
            "total_sales": round(total_sales, 2),
            "cash_sales": round(cash_sales, 2),
            "upi_sales": round(upi_sales, 2),
            "card_sales": round(card_sales, 2),
            "khata_sales": round(khata_sales, 2),
            "total_expenses": round(total_expenses, 2),
            "expected_cash": round(expected_cash, 2)
        }

    async def execute_day_close(self, req: DayCloseCreate) -> Dict[str, Any]:
        branch_id = TenantContext.get_branch_id()
        if not branch_id:
            raise BadRequestException("Select a restaurant location before closing the register.")
        user = TenantContext.get_current_user()

        summary = await self.get_day_summary(req.business_date)
        expected_cash = round(summary["expected_cash"] + req.opening_cash_float, 2)
        discrepancy = round(req.actual_cash_counted - expected_cash, 2)

        close_id = str(uuid.uuid4())
        doc = {
            "_id": close_id,
            "id": close_id,
            **self._tenant_scope(),
            "organization_id": TenantContext.get_org_id(),
            "branch_id": branch_id,
            "business_date": summary["business_date"],
            "closed_at": datetime.now(timezone.utc).isoformat(),
            "closed_by_user_id": user.get("id") if user else "system",
            "closed_by_name": (user.get("full_name") or user.get("role", "Owner")) if user else "Admin",
            "total_orders": summary["total_orders"],
            "total_sales": summary["total_sales"],
            "cash_sales": summary["cash_sales"],
            "upi_sales": summary["upi_sales"],
            "card_sales": summary["card_sales"],
            "khata_credit_sales": summary["khata_sales"],
            "total_expenses": summary["total_expenses"],
            "opening_cash_float": req.opening_cash_float,
            "expected_cash_in_drawer": expected_cash,
            "actual_cash_counted": req.actual_cash_counted,
            "cash_discrepancy": discrepancy,
            "notes": req.notes,
            "created_at": datetime.now(timezone.utc).isoformat()
        }
        await self.day_close_col.insert_one(doc)
        return doc
