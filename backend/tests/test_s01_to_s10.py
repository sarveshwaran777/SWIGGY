import uuid
from fastapi.testclient import TestClient

from app.main import app
from app.db.session import SessionLocal
from app.models.core import LoginOTP, StudentProfile, User
from app.models.engagement import DishSuggestion, Poll, PollOption, Vote
from app.models.extra import AuditLog, GroupMember, GroupMeta, GroupOrder, GroupOrderItem, Notification
from app.models.orders import CampusOrder, CampusOrderItem, MenuItem

client = TestClient(app)


def test_s01_student_id_otp_and_s10_profile():
    colleges = client.get("/api/v1/colleges").json()
    campus_id = colleges[0]["campuses"][0]["id"]
    sid_code = f"NIT{uuid.uuid4().hex[:6].upper()}"
    email = f"s01_{uuid.uuid4().hex[:8]}@campuspass.demo"

    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "full_name": "Kiosk Student",
            "password": "secret123",
            "role": "student",
            "campus_id": campus_id,
            "phone": "9876540000",
            "institute_name": "National Institute of Technology Demo",
            "student_id_code": sid_code,
            "department": "CSE",
            "year_of_study": "3rd Year",
        },
    )
    assert reg.status_code == 200, reg.text
    uid = reg.json()["id"]
    assert reg.json()["student_id_code"] == sid_code

    try:
        # Duplicate student_id_code on same campus is blocked
        dup = client.post(
            "/api/v1/auth/register",
            json={
                "email": f"dup_{uuid.uuid4().hex[:8]}@campuspass.demo",
                "full_name": "Dup Student",
                "password": "secret123",
                "role": "student",
                "campus_id": campus_id,
                "phone": "9876540001",
                "institute_name": "National Institute of Technology Demo",
                "student_id_code": sid_code,
            },
        )
        assert dup.status_code == 400

        # Login with Student ID + password
        l_sid = client.post(
            "/api/v1/auth/login",
            json={"identifier": sid_code, "password": "secret123", "campus_id": campus_id},
        )
        assert l_sid.status_code == 200, l_sid.text

        # OTP request & verify with Student ID
        otp_req = client.post("/api/v1/auth/otp/request", json={"identifier": sid_code, "campus_id": campus_id})
        assert otp_req.status_code == 200, otp_req.text
        dev_otp = otp_req.json()["dev_otp"]
        assert dev_otp and len(dev_otp) == 6

        otp_ver = client.post(
            "/api/v1/auth/otp/verify",
            json={"identifier": sid_code, "otp": dev_otp, "campus_id": campus_id},
        )
        assert otp_ver.status_code == 200, otp_ver.text
        hdr = {"Authorization": f"Bearer {otp_ver.json()['access_token']}"}

        # Update S10 profile preferences
        prof = client.patch(
            "/api/v1/auth/profile",
            headers=hdr,
            json={
                "dietary_pref": "veg",
                "allergies": "Peanuts",
                "preferred_cuisines": "South Indian",
                "notif_prefs": {"order_alerts": True, "poll_reminders": False},
            },
        )
        assert prof.status_code == 200, prof.text
        pdata = prof.json()
        assert pdata["dietary_pref"] == "veg"
        assert pdata["allergies"] == "Peanuts"
        assert pdata["notif_prefs"]["poll_reminders"] is False
    finally:
        db = SessionLocal()
        try:
            db.query(LoginOTP).filter(LoginOTP.user_id == uid).delete()
            db.query(StudentProfile).filter(StudentProfile.user_id == uid).delete()
            db.query(AuditLog).filter(AuditLog.actor_user_id == uid).delete()
            u = db.get(User, uid)
            if u:
                db.delete(u)
            db.commit()
        finally:
            db.close()


def test_s02_home_s05_qr_s06_budget_s07_menuflex_s08_discovery_s09_group():
    s1 = client.post("/api/v1/auth/login", json={"email": "student1@campuspass.demo", "password": "student123"}).json()
    s2 = client.post("/api/v1/auth/login", json={"email": "student2@campuspass.demo", "password": "student123"}).json()
    v1 = client.post("/api/v1/auth/login", json={"email": "vendor1@campuspass.demo", "password": "vendor123"}).json()
    a1 = client.post("/api/v1/auth/login", json={"email": "admin@campuspass.demo", "password": "admin123"}).json()

    h1 = {"Authorization": f"Bearer {s1['access_token']}"}
    h2 = {"Authorization": f"Bearer {s2['access_token']}"}
    vh = {"Authorization": f"Bearer {v1['access_token']}"}
    ah = {"Authorization": f"Bearer {a1['access_token']}"}

    # S02 Campus Home
    home = client.get("/api/v1/campus/home", headers=h1)
    assert home.status_code == 200
    hdata = home.json()
    assert "todays_menu" in hdata and "breakfast" in hdata["todays_menu"]
    assert "budget_deals" in hdata
    assert hdata["featured_vendors"] and "est_wait_mins" in hdata["featured_vendors"][0]

    # S08 Discovery filters + reviews
    vendors = client.get("/api/v1/vendors?cuisine=South%20Indian&price_bucket=30_50", headers=h1).json()
    assert len(vendors) >= 1
    revs = client.get(f"/api/v1/vendors/{vendors[0]['id']}/reviews", headers=h1)
    assert revs.status_code == 200

    # S06 BudgetBite combos
    budget = client.get("/api/v1/budget/recommendations?max_price_paise=12000&veg_only=true", headers=h1)
    assert budget.status_code == 200
    bdata = budget.json()
    assert "combos" in bdata and len(bdata["items"]) > 0

    # S04 Suggest dish + S07 MenuFlex integration
    sugg_res = client.post(
        "/api/v1/polls/suggestions",
        headers=h1,
        json={"dish_name": "Mini Tiffin Combo", "meal_category": "breakfast", "is_veg": True},
    )
    assert sugg_res.status_code == 200
    sugg_id = sugg_res.json()["id"]
    weekly = client.get("/api/v1/menus/weekly", headers=h1)
    assert weekly.status_code == 200
    assert "repetitions" in weekly.json() and "approved_specials" in weekly.json()

    # S05 QR SVG + S09 GroupBite contribution breakdown & leave
    canteen = next(v for v in client.get("/api/v1/vendors", headers=h1).json() if v["name"] == "Campus Canteen")
    menu = client.get(f"/api/v1/vendors/{canteen['id']}/menu", headers=h1).json()
    grp = client.post("/api/v1/groups", headers=h1, json={"vendor_id": canteen["id"], "group_name": "Test Lunch"}).json()
    gid = grp["id"]
    created_oid = None
    try:
        assert grp["group_name"] == "Test Lunch"
        assert client.post(f"/api/v1/groups/{grp['invite_code']}/join", headers=h2).status_code == 200
        assert client.post(f"/api/v1/groups/{gid}/items", headers=h1, json={"menu_item_id": menu[0]["id"], "quantity": 1}).status_code == 200
        assert client.post(f"/api/v1/groups/{gid}/items", headers=h2, json={"menu_item_id": menu[1]["id"], "quantity": 1}).status_code == 200

        gdetail = client.get(f"/api/v1/groups/{gid}", headers=h1).json()
        assert len(gdetail["members"]) == 2
        assert all(m["subtotal_paise"] > 0 for m in gdetail["members"])

        # Student 2 leaves cleanly before checkout
        assert client.post(f"/api/v1/groups/{gid}/leave", headers=h2).status_code == 200
        chk = client.post(f"/api/v1/groups/{gid}/checkout", headers=h1).json()
        created_oid = chk["order_id"]

        qr = client.get(f"/api/v1/orders/{created_oid}/qr.svg", headers=h1)
        assert qr.status_code == 200
        assert "image/svg+xml" in qr.headers["content-type"]
        assert "<svg" in qr.text

        # Vendor scans QR before ready -> clear error; once ready -> global scan completes order
        assert client.patch(f"/api/v1/orders/{created_oid}/status", headers=vh, json={"status": "preparing"}).status_code == 200
        early_scan = client.post(
            "/api/v1/vendor/verify-pickup-scan",
            headers=vh,
            json={"qr_payload": f"CAMPUSPASS:{created_oid}:{chk['pickup_token']}"},
        )
        assert early_scan.status_code == 400
        assert "preparing" in early_scan.json()["detail"]

        assert client.patch(f"/api/v1/orders/{created_oid}/status", headers=vh, json={"status": "ready"}).status_code == 200
        ver = client.post(
            "/api/v1/vendor/verify-pickup-scan",
            headers=vh,
            json={"qr_payload": f"CAMPUSPASS:{created_oid}:{chk['pickup_token']}"},
        )
        assert ver.status_code == 200
        assert ver.json()["status"] == "completed"

        dup_scan = client.post(
            "/api/v1/vendor/verify-pickup-scan",
            headers=vh,
            json={"qr_payload": chk["pickup_token"]},
        )
        assert dup_scan.status_code == 400
        assert "already collected" in dup_scan.json()["detail"]
    finally:
        db = SessionLocal()
        try:
            db.query(DishSuggestion).filter(DishSuggestion.id == sugg_id).delete()
            if created_oid:
                o = db.get(CampusOrder, created_oid)
                if o:
                    for it in db.query(CampusOrderItem).filter(CampusOrderItem.order_id == created_oid).all():
                        mi = db.get(MenuItem, it.menu_item_id)
                        if mi:
                            mi.stock_qty += it.quantity
                    db.query(CampusOrderItem).filter(CampusOrderItem.order_id == created_oid).delete()
                    db.delete(o)
            db.query(GroupOrderItem).filter(GroupOrderItem.group_order_id == gid).delete()
            db.query(GroupMember).filter(GroupMember.group_order_id == gid).delete()
            db.query(GroupMeta).filter(GroupMeta.group_order_id == gid).delete()
            go = db.get(GroupOrder, gid)
            if go:
                db.delete(go)
            db.commit()
        finally:
            db.close()
