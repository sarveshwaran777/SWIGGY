import uuid
from datetime import datetime
from fastapi.testclient import TestClient

from app.main import app
from app.db.session import SessionLocal
from app.models.core import User
from app.models.extra import AuditLog, GroupMember, GroupOrder, GroupOrderItem, Notification
from app.models.orders import CampusOrder, CampusOrderItem, MenuItem, PickupSlot

client = TestClient(app)


def _create_student_headers(campus_id: str) -> tuple[dict, str]:
    email = f"vtest_{uuid.uuid4().hex[:10]}@campuspass.demo"
    r = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "full_name": "Order Flow Student",
            "password": "secret123",
            "role": "student",
            "campus_id": campus_id,
            "phone": "9876500001",
            "institute_name": "National Institute of Technology Demo",
        },
    )
    assert r.status_code == 200, r.text
    uid = r.json()["id"]
    login = client.post("/api/v1/auth/login", json={"email": email, "password": "secret123"})
    assert login.status_code == 200
    return {"Authorization": f"Bearer {login.json()['access_token']}"}, uid


def _cleanup_orders_and_user(order_ids: list[str], user_ids: list[str], group_ids: list[str] | None = None):
    db = SessionLocal()
    try:
        for oid in order_ids:
            o = db.get(CampusOrder, oid)
            if o:
                if o.status not in {"cancelled", "rejected"}:
                    for it in db.query(CampusOrderItem).filter(CampusOrderItem.order_id == oid).all():
                        mi = db.get(MenuItem, it.menu_item_id)
                        if mi:
                            mi.stock_qty += it.quantity
                    if o.pickup_slot_id:
                        slot = db.get(PickupSlot, o.pickup_slot_id)
                        if slot and slot.booked_count > 0:
                            slot.booked_count -= 1
                db.query(CampusOrderItem).filter(CampusOrderItem.order_id == oid).delete()
                db.query(AuditLog).filter(AuditLog.entity_id == oid).delete()
                db.delete(o)
        for gid in (group_ids or []):
            db.query(GroupOrderItem).filter(GroupOrderItem.group_order_id == gid).delete()
            db.query(GroupMember).filter(GroupMember.group_order_id == gid).delete()
            db.query(AuditLog).filter(AuditLog.entity_id == gid).delete()
            g = db.get(GroupOrder, gid)
            if g:
                db.delete(g)
        for uid in user_ids:
            db.query(Notification).filter(Notification.user_id == uid).delete()
            db.query(AuditLog).filter(AuditLog.actor_user_id == uid).delete()
            u = db.get(User, uid)
            if u:
                db.delete(u)
        # Clean order notifications created during this test referencing these tokens/users
        db.commit()
    finally:
        db.close()


def test_vendor_receives_student_order_and_completes_lifecycle():
    colleges = client.get("/api/v1/colleges").json()
    campus_id = colleges[0]["campuses"][0]["id"]
    s_hdr, s_uid = _create_student_headers(campus_id)

    vlogin = client.post("/api/v1/auth/login", json={"email": "vendor2@campuspass.demo", "password": "vendor123"})
    assert vlogin.status_code == 200
    v_hdr = {"Authorization": f"Bearer {vlogin.json()['access_token']}"}
    v_me = client.get("/api/v1/auth/me", headers=v_hdr).json()

    created_orders: list[str] = []
    before_notifs = {n["id"] for n in client.get("/api/v1/notifications", headers=v_hdr).json()}

    try:
        vendors = client.get("/api/v1/vendors", headers=s_hdr).json()
        vendor = next(v for v in vendors if v["name"] == "Snack Shack")
        menu = client.get(f"/api/v1/vendors/{vendor['id']}/menu", headers=s_hdr).json()
        slots = client.get(f"/api/v1/pickup-slots?vendor_id={vendor['id']}", headers=s_hdr).json()
        slot_id = slots[0]["id"] if slots else None

        order_res = client.post(
            "/api/v1/orders",
            headers=s_hdr,
            json={
                "vendor_id": vendor["id"],
                "pickup_slot_id": slot_id,
                "notes": "Extra ketchup",
                "items": [{"menu_item_id": menu[0]["id"], "quantity": 2}],
            },
        )
        assert order_res.status_code == 200, order_res.text
        order = order_res.json()
        created_orders.append(order["id"])

        # UTC-aware timestamp must include offset so browsers render local time accurately
        parsed = datetime.fromisoformat(order["created_at"])
        assert parsed.tzinfo is not None

        # Vendor /order-alerts receives the new order with full metadata
        alerts = client.get("/api/v1/vendor/order-alerts", headers=v_hdr).json()
        assert alerts["vendor"]["name"] == "Snack Shack"
        alert_match = next((a for a in alerts["new_orders"] if a["id"] == order["id"]), None)
        assert alert_match is not None
        assert alert_match["student_name"] == "Order Flow Student"
        assert alert_match["student_phone"] == "9876500001"
        assert alert_match["notes"] == "Extra ketchup"
        assert alert_match["items_count"] == 2
        assert datetime.fromisoformat(alert_match["created_at"]).tzinfo is not None

        # Vendor /orders includes pickup_slot and UTC timestamp
        v_orders = client.get("/api/v1/vendor/orders", headers=v_hdr).json()
        vo = next(x for x in v_orders if x["id"] == order["id"])
        assert vo["status"] == "placed"
        assert datetime.fromisoformat(vo["created_at"]).tzinfo is not None
        if slot_id:
            assert vo["pickup_slot"]["id"] == slot_id

        # Vendor notification created with valid /vendor/orders link
        after_notifs = client.get("/api/v1/notifications", headers=v_hdr).json()
        new_notifs = [n for n in after_notifs if n["id"] not in before_notifs]
        assert any(n["title"] == "New order received" and n["link"] == "/vendor/orders" for n in new_notifs)

        # Vendor accepts & starts preparing in a single atomic PATCH
        prep = client.patch(f"/api/v1/orders/{order['id']}/status", headers=v_hdr, json={"status": "preparing"})
        assert prep.status_code == 200, prep.text
        prep_data = prep.json()
        assert prep_data["status"] == "preparing"
        assert prep_data["accepted_at"] is not None
        assert prep_data["preparing_at"] is not None

        # No longer in new_orders alerts
        alerts_after = client.get("/api/v1/vendor/order-alerts", headers=v_hdr).json()
        assert all(a["id"] != order["id"] for a in alerts_after["new_orders"])

        # Mark ready and verify pickup with token
        ready = client.patch(f"/api/v1/orders/{order['id']}/status", headers=v_hdr, json={"status": "ready"})
        assert ready.status_code == 200
        done = client.post(
            f"/api/v1/orders/{order['id']}/verify-pickup",
            headers=v_hdr,
            json={"token": order["pickup_token"]},
        )
        assert done.status_code == 200
        assert done.json()["status"] == "completed"
        assert done.json()["payment_status"] == "paid"
    finally:
        # Remove test notifications added to vendor2
        db = SessionLocal()
        try:
            db.query(Notification).filter(Notification.user_id == v_me["id"], ~Notification.id.in_(before_notifs or {"_none_"})).delete(synchronize_session=False)
            db.commit()
        finally:
            db.close()
        _cleanup_orders_and_user(created_orders, [s_uid])


def test_group_checkout_and_student_cancel_notify_vendor():
    colleges = client.get("/api/v1/colleges").json()
    campus_id = colleges[0]["campuses"][0]["id"]
    s_hdr, s_uid = _create_student_headers(campus_id)

    vlogin = client.post("/api/v1/auth/login", json={"email": "vendor2@campuspass.demo", "password": "vendor123"})
    v_hdr = {"Authorization": f"Bearer {vlogin.json()['access_token']}"}
    v_me = client.get("/api/v1/auth/me", headers=v_hdr).json()
    before_notifs = {n["id"] for n in client.get("/api/v1/notifications", headers=v_hdr).json()}

    created_orders: list[str] = []
    created_groups: list[str] = []

    try:
        vendors = client.get("/api/v1/vendors", headers=s_hdr).json()
        vendor = next(v for v in vendors if v["name"] == "Snack Shack")
        menu = client.get(f"/api/v1/vendors/{vendor['id']}/menu", headers=s_hdr).json()

        grp = client.post("/api/v1/groups", headers=s_hdr, json={"vendor_id": vendor["id"]}).json()
        created_groups.append(grp["id"])
        add = client.post(
            f"/api/v1/groups/{grp['id']}/items",
            headers=s_hdr,
            json={"menu_item_id": menu[0]["id"], "quantity": 1},
        )
        assert add.status_code == 200
        chk = client.post(f"/api/v1/groups/{grp['id']}/checkout", headers=s_hdr)
        assert chk.status_code == 200, chk.text
        oid = chk.json()["order_id"]
        created_orders.append(oid)

        alerts = client.get("/api/v1/vendor/order-alerts", headers=v_hdr).json()
        assert any(a["id"] == oid and a["group_order_id"] == grp["id"] for a in alerts["new_orders"])

        notifs = client.get("/api/v1/notifications", headers=v_hdr).json()
        assert any(n["id"] not in before_notifs and n["title"] == "New group order received" for n in notifs)

        # Student cancels -> vendor gets cancellation notification
        cancel = client.patch(f"/api/v1/orders/{oid}/status", headers=s_hdr, json={"status": "cancelled"})
        assert cancel.status_code == 200
        notifs2 = client.get("/api/v1/notifications", headers=v_hdr).json()
        assert any(n["id"] not in before_notifs and n["title"] == "Order cancelled by student" for n in notifs2)
    finally:
        db = SessionLocal()
        try:
            db.query(Notification).filter(Notification.user_id == v_me["id"], ~Notification.id.in_(before_notifs or {"_none_"})).delete(synchronize_session=False)
            db.commit()
        finally:
            db.close()
        _cleanup_orders_and_user(created_orders, [s_uid], created_groups)
