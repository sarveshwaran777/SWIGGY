import uuid
from fastapi.testclient import TestClient

from app.main import app
from app.db.session import SessionLocal
from app.models.core import User
from app.models.engagement import Feedback, FeedbackItem, FeedbackResponse
from app.models.extra import AuditLog, Notification
from app.models.orders import CampusOrder, CampusOrderItem, MenuItem

client = TestClient(app)


def _create_student(campus_id: str) -> tuple[dict, str]:
    email = f"fbtest_{uuid.uuid4().hex[:10]}@campuspass.demo"
    r = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "full_name": "Feedback Tester",
            "password": "secret123",
            "role": "student",
            "campus_id": campus_id,
            "phone": "9876512345",
            "institute_name": "National Institute of Technology Demo",
        },
    )
    assert r.status_code == 200, r.text
    uid = r.json()["id"]
    login = client.post("/api/v1/auth/login", json={"email": email, "password": "secret123"})
    assert login.status_code == 200
    return {"Authorization": f"Bearer {login.json()['access_token']}"}, uid


def test_personalized_order_feedback_flow_and_anonymity():
    colleges = client.get("/api/v1/colleges").json()
    campus_id = colleges[0]["campuses"][0]["id"]
    s_hdr, s_uid = _create_student(campus_id)

    vlogin = client.post("/api/v1/auth/login", json={"email": "vendor2@campuspass.demo", "password": "vendor123"})
    assert vlogin.status_code == 200
    v_hdr = {"Authorization": f"Bearer {vlogin.json()['access_token']}"}
    v_me = client.get("/api/v1/auth/me", headers=v_hdr).json()

    alogin = client.post("/api/v1/auth/login", json={"email": "admin@campuspass.demo", "password": "admin123"})
    a_hdr = {"Authorization": f"Bearer {alogin.json()['access_token']}"}

    before_v_notifs = {n["id"] for n in client.get("/api/v1/notifications", headers=v_hdr).json()}
    created_order_id = None
    created_fb_id = None

    try:
        vendors = client.get("/api/v1/vendors", headers=s_hdr).json()
        vendor = next(v for v in vendors if v["name"] == "Snack Shack")
        menu = client.get(f"/api/v1/vendors/{vendor['id']}/menu", headers=s_hdr).json()
        item1, item2 = menu[0], menu[1]

        order_res = client.post(
            "/api/v1/orders",
            headers=s_hdr,
            json={
                "vendor_id": vendor["id"],
                "items": [
                    {"menu_item_id": item1["id"], "quantity": 2},
                    {"menu_item_id": item2["id"], "quantity": 1},
                ],
            },
        )
        assert order_res.status_code == 200, order_res.text
        order = order_res.json()
        created_order_id = order["id"]

        # Cannot review while still placed
        early = client.post(
            "/api/v1/feedback",
            headers=s_hdr,
            json={"order_id": order["id"], "rating_overall": 5},
        )
        assert early.status_code == 400

        # Move to preparing -> ready -> completed
        assert client.patch(f"/api/v1/orders/{order['id']}/status", headers=v_hdr, json={"status": "preparing"}).status_code == 200
        assert client.patch(f"/api/v1/orders/{order['id']}/status", headers=v_hdr, json={"status": "ready"}).status_code == 200
        assert client.post(f"/api/v1/orders/{order['id']}/verify-pickup", headers=v_hdr, json={"token": order["pickup_token"]}).status_code == 200

        # Appears in pending-orders with exact items & category metadata
        pending = client.get("/api/v1/feedback/pending-orders", headers=s_hdr).json()
        p_order = next((p for p in pending if p["id"] == order["id"]), None)
        assert p_order is not None
        assert len(p_order["items"]) == 2
        assert "category" in p_order["items"][0]

        # Submit personalized anonymous feedback for each item (Google Form structured payload)
        oi_map = {it["menu_item_id"]: it["id"] for it in order["items"]}
        fb_res = client.post(
            "/api/v1/feedback",
            headers=s_hdr,
            json={
                "order_id": order["id"],
                "is_anonymous": True,
                "category": "taste",
                "rating_overall": 4,
                "rating_taste": 5,
                "rating_freshness": 4,
                "rating_hygiene": 5,
                "rating_quantity": 4,
                "rating_price": 4,
                "pickup_experience": "Ready right on time",
                "order_accuracy": "Yes, 100% accurate",
                "would_recommend": "Yes",
                "form_answers": [{"question": "Pickup timing", "answer": "Ready right on time"}],
                "comment": "Great snack combo!",
                "items": [
                    {
                        "order_item_id": oi_map[item1["id"]],
                        "menu_item_id": item1["id"],
                        "rating": 5,
                        "tags": ["Hot & fresh", "Delicious"],
                        "would_reorder": "Yes, definitely",
                        "comment": "Crispy and warm",
                    },
                    {
                        "order_item_id": oi_map[item2["id"]],
                        "menu_item_id": item2["id"],
                        "rating": 3,
                        "tags": ["Small portion"],
                        "would_reorder": "Maybe",
                        "comment": "Good taste, slightly small",
                    },
                ],
            },
        )
        assert fb_res.status_code == 200, fb_res.text
        fb = fb_res.json()
        created_fb_id = fb["id"]
        assert fb["order_id"] == order["id"]
        assert fb["order_number"] == order["order_number"]
        assert fb["vendor_id"] == vendor["id"]
        assert fb["user_id"] is None
        assert fb["student_name"] is None
        assert fb["pickup_experience"] == "Ready right on time"
        assert fb["order_accuracy"] == "Yes, 100% accurate"
        assert fb["would_recommend"] == "Yes"
        assert fb["items"][0]["would_reorder"] in {"Yes, definitely", "Maybe"}
        assert len(fb["items"]) == 2

        # Duplicate review on same order is blocked
        dup = client.post(
            "/api/v1/feedback",
            headers=s_hdr,
            json={"order_id": order["id"], "rating_overall": 5},
        )
        assert dup.status_code == 400

        # Order now shows has_feedback=True and is removed from pending-orders
        order_after = client.get(f"/api/v1/orders/{order['id']}", headers=s_hdr).json()
        assert order_after["has_feedback"] is True
        assert order_after["feedback_id"] == created_fb_id
        pending_after = client.get("/api/v1/feedback/pending-orders", headers=s_hdr).json()
        assert all(p["id"] != order["id"] for p in pending_after)

        # Student still sees their anonymous order review in /feedback/mine
        mine = client.get("/api/v1/feedback/mine", headers=s_hdr).json()
        assert any(m["id"] == created_fb_id and len(m["items"]) == 2 for m in mine)

        # Vendor sees feedback with order items & anonymous identity masked
        v_fb = client.get("/api/v1/feedback", headers=v_hdr).json()
        v_match = next(x for x in v_fb if x["id"] == created_fb_id)
        assert v_match["user_id"] is None
        assert v_match["student_name"] is None
        assert v_match["order_number"] == order["order_number"]
        assert len(v_match["items"]) == 2

        # Dish summary aggregates item ratings & tags
        summary = client.get("/api/v1/feedback/dish-summary", headers=v_hdr).json()
        assert any(s["menu_item_id"] == item1["id"] and s["review_count"] >= 1 for s in summary)

        # Admin moderation view also gets enriched order & items while keeping anonymity
        a_fb = client.get("/api/v1/admin/feedback", headers=a_hdr).json()
        a_match = next(x for x in a_fb if x["id"] == created_fb_id)
        assert a_match["user_id"] is None
        assert a_match["student_name"] is None
        assert len(a_match["items"]) == 2

        # Vendor replies -> student gets notification linking to /orders/{order_id}
        upd = client.patch(
            f"/api/v1/feedback/{created_fb_id}/status",
            headers=v_hdr,
            json={"status": "resolved", "vendor_response": "Thanks for the detailed feedback!"},
        )
        assert upd.status_code == 200
        assert upd.json()["vendor_response"] == "Thanks for the detailed feedback!"
        s_notifs = client.get("/api/v1/notifications", headers=s_hdr).json()
        assert any(n["title"] == "Feedback updated" and n["link"] == f"/orders/{order['id']}" for n in s_notifs)
    finally:
        db = SessionLocal()
        try:
            if created_fb_id:
                db.query(FeedbackResponse).filter(FeedbackResponse.feedback_id == created_fb_id).delete()
                db.query(FeedbackItem).filter(FeedbackItem.feedback_id == created_fb_id).delete()
                db.query(AuditLog).filter(AuditLog.entity_id == created_fb_id).delete()
                fb_obj = db.get(Feedback, created_fb_id)
                if fb_obj:
                    db.delete(fb_obj)
            if created_order_id:
                o = db.get(CampusOrder, created_order_id)
                if o:
                    for it in db.query(CampusOrderItem).filter(CampusOrderItem.order_id == created_order_id).all():
                        mi = db.get(MenuItem, it.menu_item_id)
                        if mi:
                            mi.stock_qty += it.quantity
                    db.query(CampusOrderItem).filter(CampusOrderItem.order_id == created_order_id).delete()
                    db.query(AuditLog).filter(AuditLog.entity_id == created_order_id).delete()
                    db.delete(o)
            db.query(Notification).filter(
                Notification.user_id == v_me["id"],
                ~Notification.id.in_(before_v_notifs or {"_none_"}),
            ).delete(synchronize_session=False)
            db.query(Notification).filter(Notification.user_id == s_uid).delete()
            db.query(AuditLog).filter(AuditLog.actor_user_id == s_uid).delete()
            u = db.get(User, s_uid)
            if u:
                db.delete(u)
            db.commit()
        finally:
            db.close()
