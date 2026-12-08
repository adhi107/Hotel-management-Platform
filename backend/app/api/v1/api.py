from fastapi import APIRouter, Depends
from app.api.v1 import auth, tenants, menu, pos, kitchen, tables, inventory, recipes, crm, day_close, reports, ai, alerts, seed, superadmin, guest_ordering
from app.core.dependencies import require_tenant_user

api_router = APIRouter()
tenant_router = APIRouter(dependencies=[Depends(require_tenant_user)])

api_router.include_router(auth.router)
api_router.include_router(guest_ordering.router)
api_router.include_router(seed.router)
api_router.include_router(superadmin.router)

for module in (tenants, menu, pos, kitchen, tables, inventory, recipes, crm, day_close, reports, ai, alerts):
    tenant_router.include_router(module.router)
api_router.include_router(tenant_router)

