import uuid
from typing import Dict, Any
from datetime import datetime, timezone
from app.core.database import get_collection
from app.core.tenant_context import TenantContext
from app.websocket.manager import ws_manager
from app.core.exceptions import NotFoundException

def without_mongo_id(doc: Dict[str, Any]) -> Dict[str, Any]:
    return {key: value for key, value in doc.items() if key != "_id"}


class TableService:
    def __init__(self):
        self.floors_col = get_collection("floors")
        self.sections_col = get_collection("sections")
        self.tables_col = get_collection("tables")

    @staticmethod
    def table_scope() -> Dict[str, Any]:
        scope = {"tenant_id": TenantContext.get_tenant_id(), "is_deleted": {"$ne": True}}
        if branch_id := TenantContext.get_branch_id():
            scope["branch_id"] = branch_id
        return scope

    async def get_floor_plan(self) -> Dict[str, Any]:
        query = self.table_scope()

        floors = await self.floors_col.find(query).sort("level", 1).to_list(20)
        sections = await self.sections_col.find(query).to_list(50)
        tables = await self.tables_col.find(query).to_list(200)

        section_names = {section["id"]: section["name"] for section in sections}
        return {
            "floors": [without_mongo_id(floor) for floor in floors],
            "sections": [without_mongo_id(section) for section in sections],
            "tables": [
                {**without_mongo_id(table),
                 "section_name": table.get("section_name") or section_names.get(table.get("section_id"))}
                for table in tables
            ],
        }

    async def update_table_status(self, table_id: str, status: str) -> Dict[str, Any]:
        branch_id = TenantContext.get_branch_id()
        query = {"id": table_id, **self.table_scope()}
        table = await self.tables_col.find_one(query)
        if not table:
            raise NotFoundException("Table", table_id)

        update_data = {
            "status": status,
            "updated_at": datetime.now(timezone.utc).isoformat()
        }
        if status == "available":
            update_data["current_order_id"] = None
            update_data["guest_reservation_id"] = None

        await self.tables_col.update_one(query, {"$set": update_data})
        record = await self.tables_col.find_one(query)
        if not record:
            raise NotFoundException("Table", table_id)
        updated = without_mongo_id(record)

        if branch_id:
            await ws_manager.broadcast_to_channel(f"branch:{branch_id}:tables", {
                "event": "TABLE_STATUS_CHANGED",
                "data": updated
            })

        return updated

    async def create_table(self, table_data: Dict[str, Any]) -> Dict[str, Any]:
        tenant_id = TenantContext.get_tenant_id()
        branch_id = TenantContext.get_branch_id()
        
        table_id = f"tbl-{uuid.uuid4().hex[:8]}"
        new_table = {
            "_id": table_id,
            "id": table_id,
            "tenant_id": tenant_id,
            "branch_id": branch_id or "branch-main",
            "table_number": table_data.get("table_number", f"T-{uuid.uuid4().hex[:3]}"),
            "capacity": int(table_data.get("capacity", 4)),
            "shape": table_data.get("shape", "square"),
            "section_id": table_data.get("section_id") or "sec-main",
            "section_name": table_data.get("section_name", "Main Dining"),
            "floor_id": table_data.get("floor_id") or "flr-1",
            "floor_name": table_data.get("floor_name", "Ground Floor"),
            "status": table_data.get("status", "available"),
            "pos_x": int(table_data.get("pos_x", 100)),
            "pos_y": int(table_data.get("pos_y", 100)),
            "current_order_id": None,
            "is_active": table_data.get("is_active", True),
            "is_deleted": False,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat()
        }

        await self.tables_col.insert_one(new_table)
        created = without_mongo_id(new_table)

        if branch_id:
            await ws_manager.broadcast_to_channel(f"branch:{branch_id}:tables", {
                "event": "TABLE_CREATED",
                "data": created
            })

        return created

    async def update_table(self, table_id: str, update_fields: Dict[str, Any]) -> Dict[str, Any]:
        branch_id = TenantContext.get_branch_id()

        query = {"id": table_id, **self.table_scope()}
        table = await self.tables_col.find_one(query)
        if not table:
            raise NotFoundException("Table", table_id)

        clean_fields = {k: v for k, v in update_fields.items() if v is not None}
        clean_fields["updated_at"] = datetime.now(timezone.utc).isoformat()

        if clean_fields.get("status") == "available":
            clean_fields["current_order_id"] = None
            clean_fields["guest_reservation_id"] = None

        await self.tables_col.update_one(
            query,
            {"$set": clean_fields}
        )
        record = await self.tables_col.find_one(query)
        if not record:
            raise NotFoundException("Table", table_id)
        updated = without_mongo_id(record)

        if branch_id:
            await ws_manager.broadcast_to_channel(f"branch:{branch_id}:tables", {
                "event": "TABLE_UPDATED",
                "data": updated
            })

        return updated

    async def delete_table(self, table_id: str) -> Dict[str, Any]:
        branch_id = TenantContext.get_branch_id()

        query = {"id": table_id, **self.table_scope()}
        table = await self.tables_col.find_one(query)
        if not table:
            raise NotFoundException("Table", table_id)

        await self.tables_col.update_one(
            query,
            {"$set": {"is_deleted": True, "updated_at": datetime.now(timezone.utc).isoformat()}}
        )

        if branch_id:
            await ws_manager.broadcast_to_channel(f"branch:{branch_id}:tables", {
                "event": "TABLE_DELETED",
                "data": {"id": table_id}
            })

        return {"id": table_id, "deleted": True}
