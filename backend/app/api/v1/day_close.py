from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Query

from app.core.dependencies import use_requested_branch
from app.core.exceptions import BadRequestException
from app.schemas.common import APIResponse
from app.schemas.day_close import DayCloseAmountField, DayCloseCreate
from app.services.day_close_service import DayCloseService

router = APIRouter(
    prefix="/day-close", tags=["Day Close"],
    dependencies=[Depends(use_requested_branch)],
)
day_close_service = DayCloseService()

@router.get("/summary", response_model=APIResponse[dict])
async def get_summary(business_date: date | None = None):
    summary = await day_close_service.get_day_summary(business_date)
    return APIResponse(data=summary, message="Day summary calculated")


@router.get("/history", response_model=APIResponse[dict])
async def get_history(
    from_date: date | None = None,
    to_date: date | None = None,
    amount_field: DayCloseAmountField = "total_sales",
    min_amount: float | None = Query(None, allow_inf_nan=False),
    max_amount: float | None = Query(None, allow_inf_nan=False),
    sort: Literal["newest", "oldest", "amount_high", "amount_low"] = "newest",
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=50),
):
    if from_date and to_date and from_date > to_date:
        raise BadRequestException("The start date must be on or before the end date.")
    if min_amount is not None and max_amount is not None and min_amount > max_amount:
        raise BadRequestException("The minimum amount must be at or below the maximum.")

    history = await day_close_service.get_close_history(
        from_date=from_date,
        to_date=to_date,
        amount_field=amount_field,
        min_amount=min_amount,
        max_amount=max_amount,
        sort=sort,
        page=page,
        page_size=page_size,
    )
    return APIResponse(data=history)


@router.post("/close", response_model=APIResponse[dict])
async def execute_close(req: DayCloseCreate):
    res = await day_close_service.execute_day_close(req)
    return APIResponse(data=res, message="Business day closed successfully")
