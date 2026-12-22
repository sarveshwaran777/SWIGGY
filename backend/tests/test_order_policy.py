import io
import uuid

from fastapi.testclient import TestClient

from app.main import app
from app.db.session import SessionLocal
from app.models.core import StudentProfile, User
from app.models.extra import AuditLog, Notification
from app.models.orders import CampusOrder, CampusOrderItem
from app.api.v1.vendor_portal import UPLOAD_DIR

client = TestClient(app)


def _cleanup_test_student(uid: str, order_ids: list[str]):
    db = SessionLocal()
    try:
        for oid in order_ids:
            db.query(CampusOrderItem).filter(CampusOrderItem.order_id == oid).delete()
            db.query(AuditLog).filter(AuditLog.entity_id == oid).delete()
            o = db.get(CampusOrder, oid)
            if o:
                db.delete(o)
        db.query(Notification).filter(Notification.user_id == uid).delete()
        db.query(StudentProfile).filter(StudentProfile.user_id == uid).delete()
        db.query(AuditLog).filter(AuditLog.actor_user_id == uid).delete()
        u = db.get(User, uid)
        if u:
            db.delete(u)
        db.commit()
    finally:
        db.close()


def _campus_id() -> str:
    r = client.get("/api/v1/colleges")
    assert r.status_code == 200
    colleges = r.json()
    return colleges[0]["campuses"][0]["id"]


def _register_student() -> tuple[dict, str]:
    email = f"test_{uuid.uuid4().hex[:10]}@campuspass.demo"
    payload = {
        "email": email,
        "full_name": "Test Student",
        "password": "secret123",
        "role": "student",
        "campus_id": _campus_id(),
        "phone": "9876543210",
        "institute_name": "National Institute of Technology",
    }
    r = client.post("/api/v1/auth/register", json=payload)
    assert r.status_code == 200, r.text
    uid = r.json()["id"]
    login = client.post("/api/v1/auth/login", json={"email": email, "password": "secret123"})
    assert login.status_code == 200
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {login.json()['access_token']}"})
    assert me.status_code == 200
    assert me.json()["phone"] == "9876543210"
    assert me.json()["institute_name"] == "National Institute of Technology"
    return {"Authorization": f"Bearer {login.json()['access_token']}"}, uid


def test_student_registration_requires_phone_and_institute():
    email = f"test_{uuid.uuid4().hex[:10]}@campuspass.demo"
    base = {
        "email": email,
        "full_name": "No Phone",
        "password": "secret123",
        "role": "student",
        "campus_id": _campus_id(),
        "institute_name": "Demo Institute",
    }
    r = client.post("/api/v1/auth/register", json=base)
    assert r.status_code == 400
    assert "Phone" in r.json()["detail"]

    base["phone"] = "9999999999"
    base.pop("institute_name")
    r = client.post("/api/v1/auth/register", json=base)
    assert r.status_code == 400
    assert "Institute" in r.json()["detail"]


def test_student_registration_without_campus_uses_default():
    email = f"test_{uuid.uuid4().hex[:10]}@campuspass.demo"
    uid = ""
    try:
        r = client.post(
            "/api/v1/auth/register",
            json={
                "email": email,
                "full_name": "Default Campus Student",
                "password": "secret123",
                "role": "student",
                "phone": "9876543210",
                "institute_name": "National Institute of Technology",
            },
        )
        assert r.status_code == 200, r.text
        data = r.json()
        uid = data["id"]
        assert data["campus_id"] == _campus_id()
    finally:
        if uid:
            _cleanup_test_student(uid, [])


def test_student_cancellation_charges_50_percent():
    headers, uid = _register_student()
    order_ids: list[str] = []
    try:
        vendors = client.get("/api/v1/vendors", headers=headers).json()
        vendor = next(v for v in vendors if v["name"] == "Campus Canteen")
        menu = client.get(f"/api/v1/vendors/{vendor['id']}/menu", headers=headers).json()
        item = menu[0]
        order_resp = client.post(
            "/api/v1/orders",
            headers=headers,
            json={"vendor_id": vendor["id"], "items": [{"menu_item_id": item["id"], "quantity": 2}]},
        )
        assert order_resp.status_code == 200, order_resp.text
        order = order_resp.json()
        order_ids.append(order["id"])
        assert order["order_number"] and order["order_number"].startswith("CP-")
        assert order["cancellation_fee_paise"] == 0

        cancel = client.patch(f"/api/v1/orders/{order['id']}/status", headers=headers, json={"status": "cancelled"})
        assert cancel.status_code == 200, cancel.text
        cancelled = cancel.json()
        assert cancelled["status"] == "cancelled"
        assert cancelled["cancelled_by"] == "student"
        assert cancelled["cancellation_fee_paise"] == round(order["total_paise"] * 0.5)
        assert cancelled["payment_status"] == "cancellation_fee_due"
        assert cancelled["cancelled_at"] is not None
    finally:
        _cleanup_test_student(uid, order_ids)


def test_vendor_cancellation_does_not_charge_student():
    headers, uid = _register_student()
    order_ids: list[str] = []
    try:
        vendors = client.get("/api/v1/vendors", headers=headers).json()
        vendor = next(v for v in vendors if v["name"] == "Campus Canteen")
        menu = client.get(f"/api/v1/vendors/{vendor['id']}/menu", headers=headers).json()
        item = menu[0]
        order = client.post(
            "/api/v1/orders",
            headers=headers,
            json={"vendor_id": vendor["id"], "items": [{"menu_item_id": item["id"], "quantity": 1}]},
        ).json()
        order_ids.append(order["id"])

        vlogin = client.post("/api/v1/auth/login", json={"email": "vendor1@campuspass.demo", "password": "vendor123"})
        vheaders = {"Authorization": f"Bearer {vlogin.json()['access_token']}"}
        r = client.patch(f"/api/v1/orders/{order['id']}/status", headers=vheaders, json={"status": "rejected"})
        assert r.status_code == 200, r.text
        rejected = r.json()
        assert rejected["cancelled_by"] == "vendor"
        assert rejected["cancellation_fee_paise"] == 0
        assert rejected["payment_status"] == "not_charged"
    finally:
        _cleanup_test_student(uid, order_ids)


def test_vendor_can_update_menu_item_image():
    vlogin = client.post("/api/v1/auth/login", json={"email": "vendor1@campuspass.demo", "password": "vendor123"})
    vheaders = {"Authorization": f"Bearer {vlogin.json()['access_token']}"}
    items = client.get("/api/v1/vendor/menu-items", headers=vheaders).json()
    item = items[0]
    # 1x1 PNG
    png = bytes.fromhex(
        "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
        "0000000d49444154789c6360f8cfc000000301010018dd8db00000000049454e44ae426082"
    )
    r = client.post(
        f"/api/v1/vendor/menu-items/{item['id']}/image",
        headers=vheaders,
        files={"file": ("test.png", io.BytesIO(png), "image/png")},
    )
    assert r.status_code == 200, r.text
    updated = r.json()
    assert updated["image_url"].startswith("/uploads/")
    assert updated["image_url"] != item["image_url"]
    # cleanup uploaded file and restore original image
    tail = updated["image_url"].rsplit("/", 1)[-1]
    try:
        (UPLOAD_DIR / tail).unlink()
    except OSError:
        pass
    restore = client.patch(f"/api/v1/vendor/menu-items/{item['id']}", headers=vheaders, json={"image_url": item["image_url"]})
    assert restore.status_code == 200


def test_vendor_image_upload_rejects_non_image():
    vlogin = client.post("/api/v1/auth/login", json={"email": "vendor1@campuspass.demo", "password": "vendor123"})
    vheaders = {"Authorization": f"Bearer {vlogin.json()['access_token']}"}
    items = client.get("/api/v1/vendor/menu-items", headers=vheaders).json()
    r = client.post(
        f"/api/v1/vendor/menu-items/{items[0]['id']}/image",
        headers=vheaders,
        files={"file": ("evil.txt", io.BytesIO(b"hello"), "text/plain")},
    )
    assert r.status_code == 400
