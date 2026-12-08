from fastapi import APIRouter, Depends, Query
from datetime import date
from typing import Literal
from app.schemas.common import APIResponse
from app.services.reporting_service import ReportingService
from app.core.dependencies import get_current_user, use_requested_branch
from app.core.exceptions import BadRequestException

router = APIRouter(prefix="/reports", tags=["Reporting & BI"])
rep_service = ReportingService()

@router.get("/dashboard-metrics", response_model=APIResponse[dict], dependencies=[Depends(use_requested_branch)])
async def get_dashboard_metrics(timeframe: str = Query("today"), current_user: dict = Depends(get_current_user)):
    metrics = await rep_service.get_dashboard_metrics(timeframe)
    return APIResponse(data=metrics, message="Dashboard KPIs retrieved")

@router.get("/menu-intelligence", response_model=APIResponse[dict])
async def get_menu_intelligence(current_user: dict = Depends(get_current_user)):
    matrix = await rep_service.get_menu_intelligence()
    return APIResponse(data=matrix, message="Menu intelligence matrix retrieved")

LivePeriod = Literal["all", "today", "7d", "30d"]
LiveMetric = Literal["revenue", "profit", "active", "average", "orders", "finished", "cancelled", "customers",
                     "on_time", "late", "items", "payments", "types"]


@router.get("/live-ops", response_model=APIResponse[dict], dependencies=[Depends(use_requested_branch)])
async def get_live_ops(period: LivePeriod = "all"):
    """Owner Live Operations: real-time revenue, orders, and kitchen status"""
    data = await rep_service.get_live_ops(period)
    return APIResponse(data=data, message="Live ops data retrieved")


@router.get("/live-ops/orders", response_model=APIResponse[dict], dependencies=[Depends(use_requested_branch)])
async def get_live_ops_orders(
    metric: LiveMetric = "orders",
    period: LivePeriod = "all",
    from_date: date | None = None,
    to_date: date | None = None,
    payment: str = Query("", max_length=50),
    order_type: str = Query("", max_length=50),
    status: str = Query("", max_length=50),
    search: str = Query("", max_length=120),
    item: str = Query("", max_length=200),
    min_amount: float | None = Query(None, ge=0, allow_inf_nan=False),
    max_amount: float | None = Query(None, ge=0, allow_inf_nan=False),
    hour: int | None = Query(None, ge=0, le=23),
    sort: Literal["newest", "oldest", "amount_high", "amount_low"] = "newest",
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=50),
):
    if from_date and to_date and from_date > to_date:
        raise BadRequestException("The start date must be before or on the end date.")
    if min_amount is not None and max_amount is not None and min_amount > max_amount:
        raise BadRequestException("The minimum amount must be less than or equal to the maximum.")
    return APIResponse(data=await rep_service.get_live_order_details(
        metric, period, from_date, to_date, payment.lower().strip(), order_type, status, search, item,
        min_amount, max_amount, hour, sort, page, page_size,
    ))


@router.get("/hourly-heatmap", response_model=APIResponse[dict], dependencies=[Depends(use_requested_branch)])
async def get_hourly_heatmap(period: LivePeriod = "all"):
    """Hourly revenue and order heatmap for today"""
    data = await rep_service.get_hourly_heatmap(period)
    return APIResponse(data=data, message="Hourly heatmap retrieved")

@router.get("/sales-analytics", response_model=APIResponse[dict])
async def get_sales_analytics(
    timeframe: str = Query("today"),
    start_date: str = Query(None),
    end_date: str = Query(None),
    current_user: dict = Depends(get_current_user)
):
    """Detailed sales analytics: day-wise, week-wise, month-wise, top & least ordered items, and growth insights"""
    data = await rep_service.get_sales_analytics(timeframe, start_date, end_date)
    return APIResponse(data=data, message="Sales analytics retrieved")

