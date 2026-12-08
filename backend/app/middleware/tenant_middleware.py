from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from app.core.config import settings
from app.core.dependencies import authenticate_access_token
from app.core.exceptions import UnauthorizedException, ForbiddenException
from app.core.tenant_context import TenantContext


class TenantMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        TenantContext.clear()
        scheme, _, token = request.headers.get("Authorization", "").partition(" ")
        try:
            if scheme.lower() == "bearer" and token:
                try:
                    user = await authenticate_access_token(token)
                except (UnauthorizedException, ForbiddenException):
                    # Private routes reject an invalid session through their authentication dependency.
                    pass
                else:
                    request.state.authenticated_user = user
                    TenantContext.set_tenant_id(user["tenant_id"])
                    TenantContext.set_org_id(user["org_id"])
                    TenantContext.set_branch_id(user["branch_id"])
                    TenantContext.set_current_user(user)
            response = await call_next(request)
            if getattr(request.state, "authenticated_user", None) or request.url.path.startswith(f"{settings.API_V1_STR}/auth/"):
                response.headers["Cache-Control"] = "private, no-store"
            return response
        finally:
            TenantContext.clear()
