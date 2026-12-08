from fastapi import Depends, Header, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from typing import Optional, Dict, Any
from app.core.config import DEMO_TENANT_ID, settings
from app.core.security import decode_token
from app.core.tenant_context import TenantContext
from app.core.exceptions import UnauthorizedException, ForbiddenException, TenantIsolationException
from app.core.permissions import has_permission
from app.core.database import get_collection

security_bearer = HTTPBearer(auto_error=False)

async def get_current_user(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_bearer)
) -> Dict[str, Any]:
    if not credentials:
        raise UnauthorizedException("Authentication token missing")

    user = getattr(request.state, "authenticated_user", None)
    if user is None:
        raise UnauthorizedException("Invalid or expired session")
    return user


async def authenticate_access_token(token: str) -> Dict[str, Any]:
    try:
        payload = decode_token(token)
    except Exception as exc:
        raise UnauthorizedException("Invalid or expired session") from exc
    tenant_id = payload.get("tenant_id")
    user_id = payload.get("sub")
    if payload.get("type") != "access" or not user_id:
        raise UnauthorizedException("Invalid session")
    if tenant_id == DEMO_TENANT_ID and not settings.demo_accounts_enabled:
        raise UnauthorizedException("Demo accounts are only available in development")
    account = await get_collection("users").find_one({
        "id": user_id, "tenant_id": tenant_id, "is_deleted": {"$ne": True}, "is_active": {"$ne": False},
    })
    if not account or payload.get("role") != account.get("role"):
        raise UnauthorizedException("Account or restaurant membership has changed")

    branch_id = payload.get("branch_id")
    if branch_id:
        await verify_branch_access(account, branch_id)
    return {
        "id": user_id,
        "tenant_id": tenant_id,
        "org_id": account.get("organization_id"),
        "branch_id": branch_id,
        "role": account.get("role"),
        "permissions": payload.get("permissions", []),
        "full_name": account.get("full_name"),
        "assigned_branch_ids": account.get("assigned_branch_ids") or [],
        "home_branch_id": account.get("branch_id"),
    }

async def require_tenant_user(current_user: dict = Depends(get_current_user)) -> Dict[str, Any]:
    if not current_user.get("tenant_id") or current_user["role"] == "super_admin":
        raise TenantIsolationException()
    if not current_user.get("branch_id") and current_user["role"] != "organization_owner":
        raise ForbiddenException("Your account has no assigned location.")
    return current_user


async def use_requested_branch(
    request: Request,
    current_user: dict = Depends(get_current_user),
    requested_branch: str | None = Header(default=None, alias="X-Branch-ID"),
):
    if not requested_branch or requested_branch == current_user.get("branch_id"):
        return
    await verify_branch_access(current_user, requested_branch)
    TenantContext.set_branch_id(requested_branch)
    request.state.audit_branch_id = requested_branch


async def verify_branch_access(user: dict, branch_id: str):
    tenant_id = user.get("tenant_id")
    branch = await get_collection("branches").find_one({
        "id": branch_id, "tenant_id": tenant_id,
        "is_deleted": {"$ne": True}, "is_active": {"$ne": False},
    }) if tenant_id else None
    if not branch:
        raise ForbiddenException("This location is not part of your business.")
    assigned_branches = set(user.get("assigned_branch_ids") or [])
    assigned_branches.add(user.get("home_branch_id") or user.get("branch_id"))
    if user.get("role") != "organization_owner" and branch_id not in assigned_branches:
        raise ForbiddenException("Your account does not have access to this location.")


def require_permission(permission: str):
    async def permission_checker(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
        user_perms = current_user.get("permissions", [])
        user_role = current_user.get("role")
        
        if user_role == "super_admin":
            return current_user
            
        if not has_permission(user_perms, permission):
            raise ForbiddenException(f"Permission denied. Required: '{permission}'")
            
        return current_user
    return permission_checker

def require_super_admin(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    if current_user.get("role") != "super_admin":
        raise ForbiddenException("Super Admin access required")
    return current_user
