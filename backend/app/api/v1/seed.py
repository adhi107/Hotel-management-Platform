from fastapi import APIRouter, HTTPException
from app.core.config import settings
from app.schemas.common import APIResponse
from app.services.seed_service import SeedService

router = APIRouter(prefix="/seed", tags=["Seed & Demo Data"])

@router.post("/generate", response_model=APIResponse[dict])
async def seed_data():
    if not settings.demo_accounts_enabled:
        raise HTTPException(status_code=404, detail="Demo data is only available in development")
    res = await SeedService.seed_enterprise_data(restore_demo_logins=True)
    return APIResponse(data=res, message="Enterprise seed generator completed")
