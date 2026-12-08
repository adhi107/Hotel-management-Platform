import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.core.database import connect_to_mongo, close_mongo_connection
from app.core.dependencies import authenticate_access_token, verify_branch_access
from app.core.exceptions import ForbiddenException, UnauthorizedException
from app.core.redis import connect_to_redis, close_redis_connection
from app.middleware.tenant_middleware import TenantMiddleware
from app.middleware.audit_middleware import AuditMiddleware
from app.middleware.error_middleware import ErrorHandlerMiddleware
from app.api.v1.api import api_router
from app.websocket.manager import ws_manager
from app.services.seed_service import SeedService

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("aura.main")

@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Starting AURA Restaurant OS Application Engine...")
    await connect_to_mongo()
    await connect_to_redis()
    
    # Auto-seed default enterprise datasets on startup for seamless first run
    if settings.demo_accounts_enabled:
        try:
            await SeedService.seed_enterprise_data()
        except Exception:
            logger.exception("Demo data seeding failed")

    yield
    
    logger.info("Shutting down AURA Restaurant OS Application Engine...")
    await close_mongo_connection()
    await close_redis_connection()

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    docs_url=f"{settings.API_V1_STR}/docs",
    redoc_url=f"{settings.API_V1_STR}/redoc",
    lifespan=lifespan
)

# Middleware Stack
app.add_middleware(ErrorHandlerMiddleware)
app.add_middleware(AuditMiddleware)
app.add_middleware(TenantMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount API Routers
app.include_router(api_router, prefix=settings.API_V1_STR)

# Real-Time WebSocket endpoint
@app.websocket("/ws/{channel}")
async def websocket_endpoint(websocket: WebSocket, channel: str):
    protocols = websocket.scope.get("subprotocols", [])
    token = next((value.removeprefix("bearer.") for value in protocols if value.startswith("bearer.")), "")
    try:
        if "aura.session" not in protocols or not token:
            raise UnauthorizedException()
        user = await authenticate_access_token(token)
        tenant_id = user["tenant_id"]
        scope, _, remainder = channel.partition(":")
        location_id, _, topic = remainder.partition(":")
        if not tenant_id or user["role"] == "super_admin":
            raise ForbiddenException()
        if scope == "branch" and topic in {"pos", "kds", "tables", "inventory", "alerts"}:
            await verify_branch_access(user, location_id)
        elif not (scope == "tenant" and location_id == tenant_id and topic == "inventory"):
            raise ForbiddenException()
    except (UnauthorizedException, ForbiddenException):
        await websocket.close(code=1008)
        return

    await ws_manager.connect(websocket, tenant_id, channel)
    try:
        while True:
            data = await websocket.receive_text()
            await websocket.send_json({"event": "PONG", "data": data})
    except WebSocketDisconnect:
        pass
    except Exception as e:
        logger.warning(f"WebSocket exception: {e}")
    finally:
        ws_manager.disconnect(websocket)

# Health & Observability Endpoints
@app.get("/health", tags=["Observability"])
async def health_check():
    return {"status": "healthy", "service": settings.PROJECT_NAME, "version": settings.VERSION}

@app.get("/readiness", tags=["Observability"])
async def readiness_check():
    return {"status": "ready", "database": "connected", "redis": "connected"}

@app.get("/liveness", tags=["Observability"])
async def liveness_check():
    return {"status": "live"}
