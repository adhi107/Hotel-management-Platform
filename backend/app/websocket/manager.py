from typing import Dict, Set, Any
from fastapi import WebSocket
import logging
import json
from app.core.tenant_context import TenantContext

logger = logging.getLogger("aura.websocket")

class ConnectionManager:
    def __init__(self):
        # Map of channel/room name -> Set of active WebSocket connections
        self.active_rooms: Dict[tuple[str, str], Set[WebSocket]] = {}
        # Map of WebSocket -> Set of room names it subscribed to
        self.socket_rooms: Dict[WebSocket, tuple[str, str]] = {}

    async def connect(self, websocket: WebSocket, tenant_id: str, channel: str):
        await websocket.accept(subprotocol="aura.session")
        room_key = (tenant_id, channel)
        self.active_rooms.setdefault(room_key, set()).add(websocket)
        self.socket_rooms[websocket] = room_key

    def disconnect(self, websocket: WebSocket):
        room_key = self.socket_rooms.pop(websocket, None)
        if room_key is not None:
            room = self.active_rooms[room_key]
            room.discard(websocket)
            if not room:
                del self.active_rooms[room_key]

    async def broadcast_to_channel(self, channel: str, message: Dict[str, Any]):
        tenant_id = TenantContext.get_tenant_id()
        if not tenant_id:
            return
        connections = list(self.active_rooms.get((tenant_id, channel), ()))
        if not connections:
            return
        payload = json.dumps(message, default=str)
        for connection in connections:
            try:
                await connection.send_text(payload)
            except Exception as e:
                logger.warning(f"Error sending message to socket: {e}")
                self.disconnect(connection)

ws_manager = ConnectionManager()
