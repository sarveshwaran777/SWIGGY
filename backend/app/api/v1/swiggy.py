from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.api.deps import get_current_user, require_roles
from app.models.core import User
from app.models.extra import SwiggyConnection, SwiggyOrderRecord, AuditLog
from app.core.config import settings

router = APIRouter()

# NOTE: This module implements a safe integration boundary.
# - When SWIGGY_MOCK_MODE=true (default for local dev), it returns clearly labelled mock data.
# - When configured with real credentials and a working MCP/OAuth setup, the connect/action
#   endpoints should be extended to perform OAuth 2.1 PKCE and call the Swiggy MCP server.
# We do NOT hardcode tokens or invent MCP tool schemas.

MOCK_RESTAURANTS = [
    {"id": "mock-rest-1", "name": "Spice Hub (Mock)", "cuisine": "North Indian", "rating": 4.3, "eta_mins": 30, "area": "Near Campus", "source": "mock"},
    {"id": "mock-rest-2", "name": "Dosa Corner (Mock)", "cuisine": "South Indian", "rating": 4.5, "eta_mins": 25, "area": "City Center", "source": "mock"},
    {"id": "mock-rest-3", "name": "Wrap & Roll (Mock)", "cuisine": "Fast Food", "rating": 4.1, "eta_mins": 20, "area": "Main Road", "source": "mock"},
]


def _get_conn(db: Session, user_id: str) -> SwiggyConnection | None:
    return db.query(SwiggyConnection).filter(SwiggyConnection.user_id == user_id).first()


@router.get("/status")
def swiggy_status(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conn = _get_conn(db, current_user.id)
    return {
        "connected": bool(conn and conn.status == "connected"),
        "status": conn.status if conn else "disconnected",
        "provider": "swiggy",
        "mock_mode": settings.swiggy_mock_mode,
        "message": "Mock mode enabled: no live Swiggy data is used." if settings.swiggy_mock_mode else "Configure Swiggy MCP OAuth credentials on the server to enable live connection.",
    }


@router.post("/connect")
def connect_swiggy(current_user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    """
    In production: initiate OAuth 2.1 PKCE with Swiggy MCP and return an authorization URL.
    In mock mode: mark connection as connected for demonstration.
    """
    conn = _get_conn(db, current_user.id)
    if settings.swiggy_mock_mode:
        if not conn:
            conn = SwiggyConnection(user_id=current_user.id, provider="swiggy", status="connected", scopes="mock")
            db.add(conn)
        else:
            conn.status = "connected"
            conn.expires_at = datetime.now(timezone.utc) + timedelta(days=7)
        db.add(AuditLog(campus_id=current_user.campus_id, actor_user_id=current_user.id, action="swiggy.connect_mock", entity_type="swiggy_connection", entity_id=conn.id))
        db.commit()
        return {"ok": True, "mock_mode": True, "status": "connected", "message": "Connected to Swiggy (MOCK). No real Swiggy account was accessed."}

    # Real mode - return setup instructions / auth URL placeholder.
    # A full implementation would generate PKCE verifier/challenge, store state, and return Swiggy auth URL.
    if not settings.swiggy_client_id:
        raise HTTPException(status_code=400, detail="Swiggy MCP is not configured on the server. Set SWIGGY_CLIENT_ID/SECRET and OAuth settings, or enable SWIGGY_MOCK_MODE for local demo.")
    # Placeholder: real OAuth URL construction would go here.
    auth_url = f"{settings.swiggy_food_mcp_url}/oauth/authorize?client_id={settings.swiggy_client_id}&redirect_uri={settings.swiggy_redirect_uri}&response_type=code"
    return {"ok": False, "mock_mode": False, "authorization_url": auth_url, "message": "Redirect user to authorization_url to complete Swiggy OAuth (server-side PKCE implementation required for production)."}


@router.post("/disconnect")
def disconnect_swiggy(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conn = _get_conn(db, current_user.id)
    if conn:
        conn.status = "disconnected"
        conn.access_token_encrypted = None
        conn.refresh_token_encrypted = None
        conn.expires_at = None
        db.add(AuditLog(campus_id=current_user.campus_id, actor_user_id=current_user.id, action="swiggy.disconnect", entity_type="swiggy_connection", entity_id=conn.id))
        db.commit()
    return {"ok": True, "status": "disconnected"}


@router.get("/tools")
def list_tools(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conn = _get_conn(db, current_user.id)
    if not conn or conn.status != "connected":
        raise HTTPException(status_code=400, detail="Swiggy not connected")
    if settings.swiggy_mock_mode:
        return {
            "mock_mode": True,
            "source": "mock",
            "tools": [
                {"name": "search_restaurants", "description": "Mock: search nearby restaurants", "input_schema": {"type": "object", "properties": {"query": {"type": "string"}}}},
                {"name": "get_restaurant_menu", "description": "Mock: fetch menu for a restaurant", "input_schema": {"type": "object", "properties": {"restaurant_id": {"type": "string"}}}},
                {"name": "get_order_status", "description": "Mock: get order status", "input_schema": {"type": "object", "properties": {"order_id": {"type": "string"}}}},
            ],
            "note": "These are mock tools for local demonstration. Real tool discovery should query the Swiggy MCP server at runtime."
        }
    # Real mode would call MCP tools/list here.
    raise HTTPException(status_code=501, detail="Live Swiggy MCP tool discovery is not configured in this environment. Enable SWIGGY_MOCK_MODE for demo or configure server-side MCP client.")


@router.get("/restaurants")
def search_restaurants(query: str = "", current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conn = _get_conn(db, current_user.id)
    if not conn or conn.status != "connected":
        raise HTTPException(status_code=400, detail="Swiggy not connected")
    if settings.swiggy_mock_mode:
        items = MOCK_RESTAURANTS
        if query:
            q = query.lower()
            items = [r for r in items if q in r["name"].lower() or q in r["cuisine"].lower()]
        return {"mock_mode": True, "source": "mock", "restaurants": items, "note": "Mock results. Not live Swiggy data."}
    raise HTTPException(status_code=501, detail="Live Swiggy restaurant search requires configured MCP client.")


@router.post("/actions")
def swiggy_action(action: str, payload: dict | None = None, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conn = _get_conn(db, current_user.id)
    if not conn or conn.status != "connected":
        raise HTTPException(status_code=400, detail="Swiggy not connected")
    if settings.swiggy_mock_mode:
        # Safe mock actions only
        if action == "get_restaurant_menu":
            rid = (payload or {}).get("restaurant_id", "mock-rest-1")
            return {
                "mock_mode": True, "source": "mock", "restaurant_id": rid,
                "menu": [
                    {"id": "m1", "name": "Paneer Butter Masala", "price_paise": 22000, "is_veg": True},
                    {"id": "m2", "name": "Chicken Biryani", "price_paise": 28000, "is_veg": False},
                    {"id": "m3", "name": "Masala Dosa", "price_paise": 12000, "is_veg": True},
                ],
                "note": "Mock menu. Not live Swiggy data."
            }
        if action == "place_order":
            # Do not claim real order placed
            rec = SwiggyOrderRecord(user_id=current_user.id, external_order_id=f"MOCK-{int(datetime.now().timestamp())}", restaurant_name=(payload or {}).get("restaurant_name", "Mock Restaurant"), status="mock_placed", total_paise=(payload or {}).get("total_paise"), raw_payload=str(payload or {}))
            db.add(rec)
            db.commit()
            return {"mock_mode": True, "source": "mock", "status": "mock_placed", "order_id": rec.id, "external_order_id": rec.external_order_id, "note": "Mock order record created locally. No real Swiggy order was placed."}
        raise HTTPException(status_code=400, detail=f"Unsupported mock action: {action}")
    raise HTTPException(status_code=501, detail="Live Swiggy MCP actions require configured server-side MCP client.")


@router.get("/orders/{order_id}")
def get_swiggy_order(order_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rec = db.query(SwiggyOrderRecord).filter(SwiggyOrderRecord.id == order_id, SwiggyOrderRecord.user_id == current_user.id).first()
    if not rec:
        raise HTTPException(status_code=404, detail="Order not found")
    return {
        "id": rec.id, "external_order_id": rec.external_order_id, "restaurant_name": rec.restaurant_name,
        "status": rec.status, "total_paise": rec.total_paise, "created_at": rec.created_at.isoformat(),
        "mock_mode": settings.swiggy_mock_mode, "note": "Mock/local record." if str(rec.status).startswith("mock") else None
    }
