import uuid
from fastapi.testclient import TestClient

from app.main import app
from app.db.session import SessionLocal
from app.models.core import User, Vendor, VendorMember
from app.models.extra import AuditLog, Notification
from app.models.orders import CampusOrder, CampusOrderItem, MenuItem

client = TestClient(app)


def test_admin_can_add_and_remove_vendor_without_orders():
    alogin = client.post("/api/v1/auth/login", json={"email": "admin@campuspass.demo", "password": "admin123"})
    assert alogin.status_code == 200
    ah = {"Authorization": f"Bearer {alogin.json()['access_token']}"}

    slogin = client.post("/api/v1/auth/login", json={"email": "student1@campuspass.demo", "password": "student123"})
    sh = {"Authorization": f"Bearer {slogin.json()['access_token']}"}

    suffix = uuid.uuid4().hex[:6]
    owner_email = f"newvendor_{suffix}@campuspass.demo"
    vendor_name = f"Test Cafe {suffix}"
    vid = None

    try:
        res = client.post(
            "/api/v1/admin/vendors",
            headers=ah,
            json={
                "name": vendor_name,
                "cuisine_type": "Snacks, Beverages",
                "description": "Added by campus admin",
                "opening_time": "08:30",
                "closing_time": "19:30",
                "is_approved": True,
                "owner_name": "Cafe Manager",
                "owner_email": owner_email,
                "owner_password": "password123",
                "owner_phone": "9876543210",
            },
        )
        assert res.status_code == 200, res.text
        v = res.json()
        vid = v["id"]
        assert v["name"] == vendor_name
        assert v["owner_email"] == owner_email
        assert v["is_approved"] is True

        # New vendor can log in
        vlogin = client.post("/api/v1/auth/login", json={"email": owner_email, "password": "password123"})
        assert vlogin.status_code == 200, vlogin.text

        # Student sees new vendor
        sv = client.get("/api/v1/vendors", headers=sh).json()
        assert any(x["id"] == vid for x in sv)

        # Admin pauses & reactivates
        p = client.patch(f"/api/v1/admin/vendors/{vid}/active?active=false", headers=ah)
        assert p.status_code == 200 and p.json()["is_active"] is False
        a = client.patch(f"/api/v1/admin/vendors/{vid}/active?active=true", headers=ah)
        assert a.status_code == 200 and a.json()["is_active"] is True

        # Admin removes vendor (no orders -> hard delete)
        rem = client.delete(f"/api/v1/admin/vendors/{vid}", headers=ah)
        assert rem.status_code == 200, rem.text
        assert rem.json()["removed"] == "deleted"
        vid = None

        # Vendor login no longer works and vendor disappears from admin & student lists
        assert client.post("/api/v1/auth/login", json={"email": owner_email, "password": "password123"}).status_code == 401
        assert all(x["name"] != vendor_name for x in client.get("/api/v1/admin/vendors", headers=ah).json())
        assert all(x["name"] != vendor_name for x in client.get("/api/v1/vendors", headers=sh).json())
    finally:
        if vid:
            client.delete(f"/api/v1/admin/vendors/{vid}", headers=ah)


def test_admin_removing_vendor_with_orders_deactivates_safely():
    alogin = client.post("/api/v1/auth/login", json={"email": "admin@campuspass.demo", "password": "admin123"})
    ah = {"Authorization": f"Bearer {alogin.json()['access_token']}"}
    slogin = client.post("/api/v1/auth/login", json={"email": "student1@campuspass.demo", "password": "student123"})
    sh = {"Authorization": f"Bearer {slogin.json()['access_token']}"}

    suffix = uuid.uuid4().hex[:6]
    owner_email = f"histvendor_{suffix}@campuspass.demo"
    vendor_name = f"Hist Cafe {suffix}"
    v = client.post(
        "/api/v1/admin/vendors",
        headers=ah,
        json={
            "name": vendor_name,
            "cuisine_type": "Meals",
            "is_approved": True,
            "owner_name": "Hist Manager",
            "owner_email": owner_email,
            "owner_password": "password123",
        },
    ).json()
    vid = v["id"]
    oid = None
    mid = None
    uid = None
    try:
        vh = {"Authorization": f"Bearer {client.post('/api/v1/auth/login', json={'email': owner_email, 'password': 'password123'}).json()['access_token']}"}
        uid = client.get("/api/v1/auth/me", headers=vh).json()["id"]
        mi = client.post("/api/v1/vendor/menu-items", headers=vh, json={"name": "Test Meal", "category": "lunch", "price_paise": 5000, "stock_qty": 10}).json()
        mid = mi["id"]
        ord_res = client.post("/api/v1/orders", headers=sh, json={"vendor_id": vid, "items": [{"menu_item_id": mid, "quantity": 1}]})
        assert ord_res.status_code == 200
        oid = ord_res.json()["id"]

        # Remove vendor -> archives safely instead of breaking order history
        rem = client.delete(f"/api/v1/admin/vendors/{vid}", headers=ah)
        assert rem.status_code == 200
        assert rem.json()["removed"] == "archived"

        # Hidden from default admin list & student discovery, and vendor login is disabled
        assert all(x["id"] != vid for x in client.get("/api/v1/admin/vendors", headers=ah).json())
        assert any(x["id"] == vid for x in client.get("/api/v1/admin/vendors?include_removed=true", headers=ah).json())
        assert all(x["id"] != vid for x in client.get("/api/v1/vendors", headers=sh).json())
        assert client.post("/api/v1/auth/login", json={"email": owner_email, "password": "password123"}).status_code == 403
    finally:
        db = SessionLocal()
        try:
            if oid:
                db.query(CampusOrderItem).filter(CampusOrderItem.order_id == oid).delete()
                db.query(AuditLog).filter(AuditLog.entity_id == oid).delete()
                o = db.get(CampusOrder, oid)
                if o:
                    db.delete(o)
            if mid:
                m = db.get(MenuItem, mid)
                if m:
                    db.delete(m)
            db.query(VendorMember).filter(VendorMember.vendor_id == vid).delete()
            vobj = db.get(Vendor, vid)
            if vobj:
                db.delete(vobj)
            if uid:
                db.query(Notification).filter(Notification.user_id == uid).delete()
                db.query(AuditLog).filter(AuditLog.actor_user_id == uid).delete()
                uobj = db.get(User, uid)
                if uobj:
                    db.delete(uobj)
            db.commit()
        finally:
            db.close()
