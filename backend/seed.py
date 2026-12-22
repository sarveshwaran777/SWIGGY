import secrets
from datetime import datetime, timedelta, timezone, date, time

from app.db.session import SessionLocal, Base, engine
from app.models import *  # noqa
from app.models.core import College, Campus, User, Vendor, VendorMember
from app.models.orders import MenuItem, PickupSlot, CampusOrder, CampusOrderItem
from app.models.engagement import Poll, PollOption, Feedback
from app.core.security import get_password_hash

INSTITUTE = "National Institute of Technology"


def seed():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if db.query(College).first():
            print("Seed data already exists.")
            return

        college = College(name=INSTITUTE, code="NIT", city="Chennai")
        db.add(college)
        db.flush()
        campus = Campus(college_id=college.id, name="Main Campus", address="Main Campus Road, Chennai", timezone="Asia/Kolkata")
        db.add(campus)
        db.flush()

        # Admin
        admin = User(
            campus_id=campus.id, email="admin@campuspass.demo", full_name="Campus Admin",
            hashed_password=get_password_hash("admin123"), role="admin", phone="9000000001",
            institute_name=INSTITUTE,
        )
        db.add(admin)

        # Students
        students = []
        for i in range(1, 6):
            s = User(
                campus_id=campus.id, email=f"student{i}@campuspass.demo", full_name=f"Student {i}",
                hashed_password=get_password_hash("student123"), role="student",
                phone=f"90000010{i:02d}", institute_name=INSTITUTE,
            )
            db.add(s)
            students.append(s)
        db.flush()

        # Vendors (with cover images)
        vendor_specs = [
            ("Campus Canteen", "South Indian staples and meals", "South Indian", "08:00", "20:00", "/uploads/seed/vendor1.jpg"),
            ("Snack Shack", "Quick bites and beverages", "Snacks", "09:00", "21:00", "/uploads/seed/vendor2.jpg"),
            ("Biryani House", "Biryanis and combos", "North Indian", "11:00", "22:00", "/uploads/seed/vendor3.jpg"),
            ("Healthy Bowl", "Fresh bowls and salads", "Healthy", "08:30", "18:30", "/uploads/seed/vendor4.jpg"),
            ("Chai Point", "Tea, coffee and snacks", "Beverages", "07:30", "21:30", "/uploads/seed/vendor5.jpg"),
        ]
        vendors = []
        vendor_users = []
        for idx, (name, desc, cuisine, ot, ct, image_url) in enumerate(vendor_specs, start=1):
            v = Vendor(
                campus_id=campus.id, name=name, description=desc, cuisine_type=cuisine,
                is_approved=True, is_active=True, opening_time=ot, closing_time=ct, image_url=image_url,
            )
            db.add(v)
            db.flush()
            u = User(
                campus_id=campus.id, email=f"vendor{idx}@campuspass.demo", full_name=f"{name} Manager",
                hashed_password=get_password_hash("vendor123"), role="vendor",
                phone=f"90000120{idx:02d}", institute_name=INSTITUTE,
            )
            db.add(u)
            db.flush()
            db.add(VendorMember(vendor_id=v.id, user_id=u.id, role="owner"))
            vendors.append(v)
            vendor_users.append(u)

        # Menu items (20) — every item has an image
        menu_data = [
            (0, "Idli Sambar", "Soft idlis with sambar", "breakfast", 4000, True, 80, "idli.jpg"),
            (0, "Masala Dosa", "Crispy dosa with potato masala", "breakfast", 6000, True, 60, "dosa.jpg"),
            (0, "Veg Meals", "Rice, sambar, rasam, poriyal", "lunch", 9000, True, 50, "meals.jpg"),
            (0, "Curd Rice", "Comforting curd rice", "lunch", 5000, True, 40, "curd_rice.jpg"),
            (1, "Veg Puff", "Flaky veg puff", "snacks", 2500, True, 100, "puff.jpg"),
            (1, "Samosa", "Crispy samosa (2 pcs)", "snacks", 3000, True, 120, "samosa.jpg"),
            (1, "Cold Coffee", "Chilled coffee", "beverage", 5000, True, 70, "cold_coffee.jpg"),
            (1, "French Fries", "Salted fries", "snacks", 7000, True, 60, "fries.jpg"),
            (2, "Chicken Biryani", "Aromatic chicken biryani", "lunch", 15000, False, 40, "chicken_biryani.jpg"),
            (2, "Veg Biryani", "Flavorful veg biryani", "lunch", 12000, True, 40, "veg_biryani.jpg"),
            (2, "Raita", "Fresh curd raita", "snacks", 2000, True, 80, "raita.jpg"),
            (2, "Gulab Jamun", "Sweet dessert (2 pcs)", "snacks", 4000, True, 50, "gulab_jamun.jpg"),
            (3, "Protein Bowl", "Chickpea, quinoa, veggies", "lunch", 13000, True, 30, "protein_bowl.jpg"),
            (3, "Fruit Salad", "Seasonal fruits", "breakfast", 7000, True, 35, "fruit_salad.jpg"),
            (3, "Sprouts Salad", "Healthy sprouts mix", "snacks", 5000, True, 40, "sprouts.jpg"),
            (3, "Grilled Paneer Wrap", "Whole wheat wrap", "dinner", 11000, True, 25, "wrap.jpg"),
            (4, "Masala Chai", "Hot masala tea", "beverage", 1500, True, 200, "chai.jpg"),
            (4, "Filter Coffee", "South Indian filter coffee", "beverage", 2000, True, 200, "filter_coffee.jpg"),
            (4, "Banana Cake", "Slice of banana cake", "snacks", 3500, True, 40, "banana_cake.jpg"),
            (4, "Veg Sandwich", "Grilled veg sandwich", "breakfast", 5500, True, 50, "sandwich.jpg"),
        ]
        items = []
        for vi, name, desc, cat, price, veg, stock, img in menu_data:
            mi = MenuItem(
                vendor_id=vendors[vi].id, name=name, description=desc, category=cat,
                price_paise=price, is_veg=veg, is_available=True, stock_qty=stock,
                image_url=f"/uploads/seed/{img}",
            )
            db.add(mi)
            items.append(mi)
        db.flush()

        # Pickup slots for each vendor for today and next 2 days
        today = date.today()
        slots = {}
        for v in vendors:
            for day_offset in range(0, 3):
                d = today + timedelta(days=day_offset)
                for start_h in [9, 12, 13, 17]:
                    st = time(start_h, 0)
                    et = time(start_h, 30)
                    s = PickupSlot(vendor_id=v.id, slot_date=d, start_time=st, end_time=et, capacity=20, booked_count=0, is_active=True)
                    db.add(s)
                    slots.setdefault((v.id, day_offset), []).append(s)
        db.flush()

        # Poll
        poll = Poll(
            campus_id=campus.id, created_by=admin.id, title="This Week's Special Lunch",
            description="Vote for the special lunch menu this Friday.", status="open",
            is_multiple_choice=False, max_choices=1,
            closes_at=datetime.now(timezone.utc) + timedelta(days=3),
        )
        db.add(poll)
        db.flush()
        db.add(PollOption(poll_id=poll.id, label="Paneer Butter Masala + Naan", description="Classic favorite"))
        db.add(PollOption(poll_id=poll.id, label="Veg Fried Rice + Gobi Manchurian", description="Indo-Chinese combo"))
        db.add(PollOption(poll_id=poll.id, label="Lemon Rice + Potato Fry", description="Light and tasty"))

        # Feedback samples
        db.add(Feedback(
            campus_id=campus.id, vendor_id=vendors[0].id, user_id=students[0].id, is_anonymous=False,
            category="taste", rating_overall=4, rating_taste=5, rating_hygiene=4,
            comment="Masala dosa was great!", status="reviewed", vendor_response="Thanks for the feedback!",
        ))
        db.add(Feedback(
            campus_id=campus.id, vendor_id=vendors[1].id, user_id=None, is_anonymous=True,
            category="hygiene", rating_overall=3, rating_hygiene=3,
            comment="Please keep the snack counter cleaner during rush hour.", status="pending",
        ))
        db.add(Feedback(
            campus_id=campus.id, vendor_id=vendors[2].id, user_id=students[1].id, is_anonymous=False,
            category="quantity", rating_overall=4, rating_quantity=4,
            comment="Biryani portion was good value.", status="resolved", vendor_response="Glad you enjoyed it.",
        ))

        # Sample orders for Student 1 (demonstrates the order lifecycle & fees)
        now = datetime.now(timezone.utc)
        student1 = students[0]

        def make_order(vendor, item_list, status, created_ago_minutes, timestamps=None, slot=None, fee=0.0, cancelled_by=None):
            total = sum(it.price_paise * qty for it, qty in item_list)
            o = CampusOrder(
                campus_id=campus.id, vendor_id=vendor.id, student_id=student1.id,
                pickup_slot_id=slot.id if slot else None, status=status, total_paise=total,
                pickup_token=secrets.token_hex(4).upper(),
                order_number=f"CP-{now.strftime('%y%m%d')}-{vendor.name[:3].upper()}{created_ago_minutes:03d}",
                payment_method="pay_at_pickup",
                payment_status="paid" if status == "completed" else ("cancellation_fee_due" if fee else "pending"),
                cancellation_fee_paise=int(total * fee) if fee else 0,
                cancelled_by=cancelled_by,
                created_at=now - timedelta(minutes=created_ago_minutes),
            )
            if timestamps:
                for field, delta in timestamps.items():
                    setattr(o, field, now - timedelta(minutes=delta))
            db.add(o)
            db.flush()
            for it, qty in item_list:
                db.add(CampusOrderItem(
                    order_id=o.id, menu_item_id=it.id, item_name=it.name,
                    unit_price_paise=it.price_paise, quantity=qty, line_total_paise=it.price_paise * qty,
                ))
            if slot:
                slot.booked_count += 1
            return o

        # 1) Completed order — Campus Canteen
        make_order(
            vendors[0], [(items[0], 2), (items[1], 1)], "completed", 60 * 26,
            timestamps={"accepted_at": 60 * 25, "preparing_at": 60 * 24, "ready_at": 60 * 24 - 15, "completed_at": 60 * 24 - 5},
            slot=slots[(vendors[0].id, 0)][1],
        )
        # 2) Ready for pickup — Chai Point
        make_order(
            vendors[4], [(items[16], 2), (items[18], 1)], "ready", 25,
            timestamps={"accepted_at": 22, "preparing_at": 18, "ready_at": 6},
            slot=slots[(vendors[4].id, 0)][0],
        )
        # 3) Newly placed order — Snack Shack
        make_order(vendors[1], [(items[4], 1), (items[6], 2)], "placed", 4)

        # 4) A cancelled order with 50% fee — demonstrates cancellation policy
        make_order(
            vendors[3], [(items[12], 1)], "cancelled", 180,
            timestamps={"cancelled_at": 170}, fee=0.5, cancelled_by="student",
        )

        db.commit()
        print("Seed complete.")
        print("Demo accounts:")
        print("  Admin:   admin@campuspass.demo / admin123")
        print("  Student: student1@campuspass.demo / student123")
        print("  Vendor:  vendor1@campuspass.demo / vendor123")
    finally:
        db.close()


if __name__ == "__main__":
    seed()
