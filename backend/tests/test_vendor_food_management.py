from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_vendor_manages_all_food_categories_allergens_profile_and_delete():
    vlogin = client.post("/api/v1/auth/login", json={"email": "vendor2@campuspass.demo", "password": "vendor123"})
    assert vlogin.status_code == 200
    vh = {"Authorization": f"Bearer {vlogin.json()['access_token']}"}

    slogin = client.post("/api/v1/auth/login", json={"email": "student1@campuspass.demo", "password": "student123"})
    sh = {"Authorization": f"Bearer {slogin.json()['access_token']}"}

    # Food gallery available
    gal = client.get("/api/v1/vendor/food-gallery", headers=vh)
    assert gal.status_code == 200
    assert len(gal.json()) > 0

    # Profile read & update (and restore in finally)
    orig_prof = client.get("/api/v1/vendor/profile", headers=vh).json()
    created_id = None
    try:
        upd = client.patch(
            "/api/v1/vendor/profile",
            headers=vh,
            json={"cuisine_type": "Snacks, Chinese, Desserts"},
        )
        assert upd.status_code == 200
        assert upd.json()["cuisine_type"] == "Snacks, Chinese, Desserts"

        # Add a custom/specialty food item with allergens and gallery image
        create = client.post(
            "/api/v1/vendor/menu-items",
            headers=vh,
            json={
                "name": "Veg Hakka Noodles Test",
                "description": "Wok tossed noodles",
                "category": "chinese",
                "price_paise": 7500,
                "is_veg": True,
                "is_available": True,
                "stock_qty": 25,
                "allergens": "Gluten, Soy",
                "image_url": gal.json()[0]["image_url"],
            },
        )
        assert create.status_code == 200, create.text
        item = create.json()
        created_id = item["id"]
        assert item["category"] == "chinese"
        assert item["allergens"] == "Gluten, Soy"

        # Student discovery finds vendor via food category & dish name
        found_cat = client.get("/api/v1/vendors?cuisine=Chinese", headers=sh).json()
        assert any(v["id"] == orig_prof["id"] for v in found_cat)
        found_dish = client.get("/api/v1/vendors?search=Hakka", headers=sh).json()
        assert any(v["id"] == orig_prof["id"] for v in found_dish)

        # Delete unused item removes it cleanly
        del_res = client.delete(f"/api/v1/vendor/menu-items/{created_id}", headers=vh)
        assert del_res.status_code == 200
        assert del_res.json()["archived"] is False
        created_id = None
    finally:
        if created_id:
            client.delete(f"/api/v1/vendor/menu-items/{created_id}", headers=vh)
        client.patch(
            "/api/v1/vendor/profile",
            headers=vh,
            json={"cuisine_type": orig_prof["cuisine_type"], "is_active": orig_prof["is_active"]},
        )
