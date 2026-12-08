from fastapi import APIRouter, Depends
from typing import List, Dict, Any
from app.schemas.common import APIResponse
from app.schemas.pos import BillCharges, BillTemplate, QuickSaleRequest, CreateOrderRequest, ProcessPaymentRequest
from app.services.pos_service import PosService
from app.core.dependencies import get_current_user, use_requested_branch
from app.core.exceptions import ForbiddenException

router = APIRouter(prefix="/pos", tags=["POS & Quick Sale"], dependencies=[Depends(use_requested_branch)])
pos_service = PosService()


def require_billing_owner(user: dict = Depends(get_current_user)):
    if user.get("role") != "organization_owner" or not user.get("tenant_id"):
        raise ForbiddenException("Only the business owner can change bill charges and templates.")
    return user


@router.put("/bill-template", response_model=APIResponse[dict])
async def save_bill_template(template: BillTemplate, owner: dict = Depends(require_billing_owner)):
    return APIResponse(data=await pos_service.save_bill_template(template))


@router.post("/quick-sale", response_model=APIResponse[dict])
async def quick_sale(req: QuickSaleRequest, current_user: dict = Depends(get_current_user)):
    res = await pos_service.quick_sale(req)
    return APIResponse(data=res, message="Quick sale completed successfully")

@router.post("/orders", response_model=APIResponse[dict])
async def create_order(req: CreateOrderRequest, current_user: dict = Depends(get_current_user)):
    res = await pos_service.create_order(req)
    return APIResponse(data=res, message="Order placed successfully")

@router.get("/orders", response_model=APIResponse[List[dict]])
async def get_orders(status: str = None, limit: int = 100, current_user: dict = Depends(get_current_user)):
    orders = await pos_service.get_orders(status=status, limit=limit)
    return APIResponse(data=orders, message="Orders retrieved successfully")

@router.get("/orders/{order_id}/bill", response_model=APIResponse[dict])
async def get_order_bill(order_id: str, current_user: dict = Depends(get_current_user)):
    return APIResponse(data=await pos_service.get_order_bill(order_id))


@router.patch("/orders/{order_id}/bill/charges", response_model=APIResponse[dict])
async def edit_bill_charges(order_id: str, details: BillCharges, owner: dict = Depends(require_billing_owner)):
    return APIResponse(data=await pos_service.update_bill_charges(order_id, details))


@router.post("/orders/{order_id}/pay", response_model=APIResponse[dict])
async def pay_order(order_id: str, req: ProcessPaymentRequest, current_user: dict = Depends(get_current_user)):
    res = await pos_service.process_payment(order_id, req)
    return APIResponse(data=res, message="Payment recorded successfully")
