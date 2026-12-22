from datetime import date, datetime, timedelta, timezone
from pathlib import Path
import uuid
from fastapi import APIRouter, Depends, HTTPException, File, UploadFile
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func
from app.db.session import get_db
from app.api.deps import get_current_user, require_roles, get_vendor_for_user
from app.core.utils import iso_utc, local_day_utc_bounds
from app.models.core import User, Vendor
from app.models.orders import MenuItem, CampusOrder, CampusOrderItem, PickupSlot
from app.models.engagement import Feedback
from app.models.extra import GroupOrder, GroupOrderItem, AuditLog
from app.schemas.schemas import MenuItemCreate, MenuItemUpdate, MenuItemOut, OrderOut, VendorOut, VendorProfileUpdate

router = APIRouter()

UPLOAD_DIR = Path(__file__).resolve().parents[3] / "uploads"
MAX_IMAGE_BYTES = 3 * 1024 * 1024
IMAGE_EXT = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}


def _slot_dict(slot: PickupSlot | None) -> dict | None:
    if not slot:
        return None
    return {
        "id": slot.id,
        "slot_date": slot.slot_date.isoformat(),
        "start_time": slot.start_time.strftime("%H:%M"),
        "end_time": slot.end_time.strftime("%H:%M"),
    }


def _order_out(order: CampusOrder, db: Session) -> OrderOut:
    from app.api.v1.orders import order_to_out
    if not order.items:
        order = db.query(CampusOrder).filter(CampusOrder.id == order.id).first()
    return order_to_out(order, db)


@router.get("/dashboard")
def vendor_dashboard(current_user: User = Depends(require_roles("vendor")), db: Session = Depends(get_db)):
    vid = get_vendor_for_user(current_user, db)
    vendor = db.get(Vendor, vid)
    today_start, today_end = local_day_utc_bounds()
    orders_q = db.query(CampusOrder).filter(CampusOrder.vendor_id == vid)
    total_orders = orders_q.count()
    active_orders = orders_q.filter(CampusOrder.status.in_(["placed", "accepted", "preparing", "ready"])).count()
    completed = orders_q.filter(CampusOrder.status == "completed").count()
    revenue = db.query(func.coalesce(func.sum(CampusOrder.total_paise), 0)).filter(CampusOrder.vendor_id == vid, CampusOrder.status == "completed").scalar() or 0
    today_orders = orders_q.filter(CampusOrder.created_at >= today_start, CampusOrder.created_at < today_end).count()
    pending_feedback = db.query(Feedback).filter(Feedback.vendor_id == vid, Feedback.status == "pending").count()
    avg_rating = db.query(func.avg(Feedback.rating_overall)).filter(Feedback.vendor_id == vid).scalar()
    popular = db.query(CampusOrderItem.item_name, func.sum(CampusOrderItem.quantity).label("qty")).join(CampusOrder, CampusOrder.id == CampusOrderItem.order_id).filter(CampusOrder.vendor_id == vid, CampusOrder.status != "cancelled").group_by(CampusOrderItem.item_name).order_by(func.sum(CampusOrderItem.quantity).desc()).limit(5).all()
    return {
        "vendor": {"id": vendor.id, "name": vendor.name, "is_approved": vendor.is_approved},
        "metrics": {
            "total_orders": total_orders,
            "active_orders": active_orders,
            "completed_orders": completed,
            "today_orders": today_orders,
            "revenue_paise": int(revenue),
            "pending_feedback": pending_feedback,
            "avg_rating": round(float(avg_rating), 2) if avg_rating else None,
        },
        "popular_items": [{"name": n, "quantity": int(q)} for n, q in popular],
    }


@router.get("/profile", response_model=VendorOut)
def get_vendor_profile(current_user: User = Depends(require_roles("vendor")), db: Session = Depends(get_db)):
    vid = get_vendor_for_user(current_user, db)
    vendor = db.get(Vendor, vid)
    from app.api.v1.campus import _vendor_metrics, _vendor_to_out
    stats = _vendor_metrics(db, [vid]).get(vid, {})
    return _vendor_to_out(vendor, stats)


@router.patch("/profile", response_model=VendorOut)
def update_vendor_profile(payload: VendorProfileUpdate, current_user: User = Depends(require_roles("vendor")), db: Session = Depends(get_db)):
    vid = get_vendor_for_user(current_user, db)
    vendor = db.get(Vendor, vid)
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(vendor, k, v.strip() if isinstance(v, str) else v)
    db.add(AuditLog(campus_id=current_user.campus_id, actor_user_id=current_user.id, action="vendor.profile_update", entity_type="vendor", entity_id=vendor.id))
    db.commit()
    db.refresh(vendor)
    from app.api.v1.campus import _vendor_metrics, _vendor_to_out
    stats = _vendor_metrics(db, [vid]).get(vid, {})
    return _vendor_to_out(vendor, stats)


@router.post("/profile/image", response_model=VendorOut)
async def upload_vendor_cover_image(file: UploadFile = File(...), current_user: User = Depends(require_roles("vendor")), db: Session = Depends(get_db)):
    vid = get_vendor_for_user(current_user, db)
    vendor = db.get(Vendor, vid)
    if file.content_type not in IMAGE_EXT:
        raise HTTPException(status_code=400, detail="Only JPG, PNG or WEBP images are allowed")
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty file")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=400, detail="Image must be 3 MB or smaller")
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    fname = f"vendor_{uuid.uuid4().hex}.{IMAGE_EXT[file.content_type]}"
    (UPLOAD_DIR / fname).write_bytes(data)
    vendor.image_url = f"/uploads/{fname}"
    db.commit()
    db.refresh(vendor)
    from app.api.v1.campus import _vendor_metrics, _vendor_to_out
    stats = _vendor_metrics(db, [vid]).get(vid, {})
    return _vendor_to_out(vendor, stats)


@router.get("/food-gallery")
def list_seed_food_images(current_user: User = Depends(require_roles("vendor"))):
    """Return built-in food photos from uploads/seed so vendors can pick or upload custom photos."""
    seed_dir = UPLOAD_DIR / "seed"
    if not seed_dir.exists():
        return []
    files = sorted(
        f.name for f in seed_dir.iterdir()
        if f.is_file() and f.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"} and not f.name.startswith("vendor")
    )
    return [{"name": f.rsplit(".", 1)[0].replace("_", " ").title(), "image_url": f"/uploads/seed/{f}"} for f in files]


@router.get("/menu-items", response_model=list[MenuItemOut])
def list_menu_items(current_user: User = Depends(require_roles("vendor")), db: Session = Depends(get_db)):
    vid = get_vendor_for_user(current_user, db)
    return db.query(MenuItem).filter(MenuItem.vendor_id == vid).order_by(MenuItem.category, MenuItem.name).all()


@router.post("/menu-items", response_model=MenuItemOut)
def create_menu_item(payload: MenuItemCreate, current_user: User = Depends(require_roles("vendor")), db: Session = Depends(get_db)):
    vid = get_vendor_for_user(current_user, db)
    data = payload.model_dump()
    if data.get("category"):
        data["category"] = data["category"].strip().lower().replace(" ", "_")
    item = MenuItem(vendor_id=vid, **data)
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


@router.patch("/menu-items/{item_id}", response_model=MenuItemOut)
def update_menu_item(item_id: str, payload: MenuItemUpdate, current_user: User = Depends(require_roles("vendor")), db: Session = Depends(get_db)):
    vid = get_vendor_for_user(current_user, db)
    item = db.query(MenuItem).filter(MenuItem.id == item_id, MenuItem.vendor_id == vid).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        if k == "category" and isinstance(v, str):
            v = v.strip().lower().replace(" ", "_")
        setattr(item, k, v)
    db.commit()
    db.refresh(item)
    return item


@router.delete("/menu-items/{item_id}")
def delete_menu_item(item_id: str, current_user: User = Depends(require_roles("vendor")), db: Session = Depends(get_db)):
    vid = get_vendor_for_user(current_user, db)
    item = db.query(MenuItem).filter(MenuItem.id == item_id, MenuItem.vendor_id == vid).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    has_orders = db.query(CampusOrderItem.id).filter(CampusOrderItem.menu_item_id == item.id).first() is not None
    if has_orders:
        item.is_available = False
        item.stock_qty = 0
        db.commit()
        return {"ok": True, "archived": True, "message": "Item has past order history, so it was hidden and marked sold out."}
    db.delete(item)
    db.commit()
    return {"ok": True, "archived": False, "message": "Menu item deleted."}


@router.post("/menu-items/{item_id}/image", response_model=MenuItemOut)
async def upload_menu_item_image(item_id: str, file: UploadFile = File(...), current_user: User = Depends(require_roles("vendor")), db: Session = Depends(get_db)):
    vid = get_vendor_for_user(current_user, db)
    item = db.query(MenuItem).filter(MenuItem.id == item_id, MenuItem.vendor_id == vid).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    if file.content_type not in IMAGE_EXT:
        raise HTTPException(status_code=400, detail="Only JPG, PNG or WEBP images are allowed")
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty file")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=400, detail="Image must be 3 MB or smaller")
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    fname = f"{uuid.uuid4().hex}.{IMAGE_EXT[file.content_type]}"
    (UPLOAD_DIR / fname).write_bytes(data)
    item.image_url = f"/uploads/{fname}"
    db.add(AuditLog(campus_id=current_user.campus_id, actor_user_id=current_user.id, action="menu_item.image_update", entity_type="menu_item", entity_id=item.id, details=f"image={item.image_url}"))
    db.commit()
    db.refresh(item)
    return item


@router.get("/orders")
def list_vendor_orders(status_filter: str | None = None, current_user: User = Depends(require_roles("vendor")), db: Session = Depends(get_db)):
    vid = get_vendor_for_user(current_user, db)
    q = (
        db.query(CampusOrder)
        .options(joinedload(CampusOrder.items), joinedload(CampusOrder.student), joinedload(CampusOrder.pickup_slot))
        .filter(CampusOrder.vendor_id == vid)
    )
    if status_filter:
        q = q.filter(CampusOrder.status == status_filter)
    orders = q.order_by(CampusOrder.created_at.desc()).limit(200).all()
    result = []
    for o in orders:
        result.append({
            "id": o.id,
            "status": o.status,
            "total_paise": o.total_paise,
            "pickup_token": o.pickup_token,
            "order_number": o.order_number,
            "created_at": iso_utc(o.created_at),
            "accepted_at": iso_utc(o.accepted_at),
            "preparing_at": iso_utc(o.preparing_at),
            "ready_at": iso_utc(o.ready_at),
            "completed_at": iso_utc(o.completed_at),
            "cancelled_at": iso_utc(o.cancelled_at),
            "student_name": o.student.full_name if o.student else None,
            "student_phone": o.student.phone if o.student else None,
            "pickup_slot_id": o.pickup_slot_id,
            "pickup_slot": _slot_dict(o.pickup_slot),
            "group_order_id": o.group_order_id,
            "notes": o.notes,
            "payment_method": o.payment_method,
            "payment_status": o.payment_status,
            "cancellation_fee_paise": o.cancellation_fee_paise,
            "cancelled_by": o.cancelled_by,
            "items": [
                {
                    "name": i.item_name,
                    "quantity": i.quantity,
                    "unit_price_paise": i.unit_price_paise,
                    "line_total_paise": i.line_total_paise,
                }
                for i in o.items
            ],
        })
    return result


@router.get("/order-alerts")
def vendor_order_alerts(current_user: User = Depends(require_roles("vendor")), db: Session = Depends(get_db)):
    """Lightweight feed polled by the vendor app to receive incoming orders in near real-time."""
    vid = get_vendor_for_user(current_user, db)
    vendor = db.get(Vendor, vid)
    placed = (
        db.query(CampusOrder)
        .options(joinedload(CampusOrder.items), joinedload(CampusOrder.student), joinedload(CampusOrder.pickup_slot))
        .filter(CampusOrder.vendor_id == vid, CampusOrder.status == "placed")
        .order_by(CampusOrder.created_at.desc())
        .all()
    )
    new_orders = []
    for o in placed:
        new_orders.append({
            "id": o.id,
            "order_number": o.order_number,
            "pickup_token": o.pickup_token,
            "student_name": o.student.full_name if o.student else "Student",
            "student_phone": o.student.phone if o.student else None,
            "total_paise": o.total_paise,
            "notes": o.notes,
            "pickup_slot": _slot_dict(o.pickup_slot),
            "group_order_id": o.group_order_id,
            "created_at": iso_utc(o.created_at),
            "items_summary": ", ".join(f"{i.quantity}x {i.item_name}" for i in o.items),
            "items_count": sum(i.quantity for i in o.items),
            "items": [
                {
                    "name": i.item_name,
                    "quantity": i.quantity,
                    "unit_price_paise": i.unit_price_paise,
                    "line_total_paise": i.line_total_paise,
                }
                for i in o.items
            ],
        })
    counts = {
        s: db.query(CampusOrder).filter(CampusOrder.vendor_id == vid, CampusOrder.status == s).count()
        for s in ["placed", "accepted", "preparing", "ready"]
    }
    counts["active"] = sum(counts.values())
    return {
        "vendor": {
            "id": vendor.id,
            "name": vendor.name,
            "is_approved": vendor.is_approved,
        } if vendor else None,
        "new_count": counts["placed"],
        "counts": counts,
        "new_orders": new_orders,
        "server_time": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/analytics")
def vendor_analytics(current_user: User = Depends(require_roles("vendor")), db: Session = Depends(get_db)):
    vid = get_vendor_for_user(current_user, db)
    today = datetime.now().astimezone().date()
    days = []
    for i in range(6, -1, -1):
        d = today - timedelta(days=i)
        day_start, day_end = local_day_utc_bounds(d)
        count = db.query(CampusOrder).filter(CampusOrder.vendor_id == vid, CampusOrder.created_at >= day_start, CampusOrder.created_at < day_end).count()
        revenue = db.query(func.coalesce(func.sum(CampusOrder.total_paise), 0)).filter(CampusOrder.vendor_id == vid, CampusOrder.created_at >= day_start, CampusOrder.created_at < day_end, CampusOrder.status == "completed").scalar() or 0
        days.append({"date": d.isoformat(), "orders": count, "revenue_paise": int(revenue)})
    status_counts = db.query(CampusOrder.status, func.count(CampusOrder.id)).filter(CampusOrder.vendor_id == vid).group_by(CampusOrder.status).all()
    top_items = db.query(CampusOrderItem.item_name, func.sum(CampusOrderItem.quantity).label("qty")).join(CampusOrder, CampusOrder.id == CampusOrderItem.order_id).filter(CampusOrder.vendor_id == vid).group_by(CampusOrderItem.item_name).order_by(func.sum(CampusOrderItem.quantity).desc()).limit(10).all()
    return {
        "daily": days,
        "status_breakdown": [{"status": s, "count": c} for s, c in status_counts],
        "top_items": [{"name": n, "quantity": int(q)} for n, q in top_items],
    }


@router.get("/pickup-slots")
def vendor_pickup_slots(current_user: User = Depends(require_roles("vendor")), db: Session = Depends(get_db)):
    vid = get_vendor_for_user(current_user, db)
    slots = db.query(PickupSlot).filter(PickupSlot.vendor_id == vid, PickupSlot.slot_date >= date.today()).order_by(PickupSlot.slot_date, PickupSlot.start_time).limit(50).all()
    return [{"id": s.id, "slot_date": s.slot_date.isoformat(), "start_time": s.start_time.strftime("%H:%M"), "end_time": s.end_time.strftime("%H:%M"), "capacity": s.capacity, "booked_count": s.booked_count, "is_active": s.is_active} for s in slots]


@router.post("/pickup-slots")
def create_pickup_slot(slot_date: date, start_time: str, end_time: str, capacity: int = 20, current_user: User = Depends(require_roles("vendor")), db: Session = Depends(get_db)):
    from datetime import time as dtime
    vid = get_vendor_for_user(current_user, db)
    def parse_t(s):
        h, m = s.split(":")
        return dtime(int(h), int(m))
    slot = PickupSlot(vendor_id=vid, slot_date=slot_date, start_time=parse_t(start_time), end_time=parse_t(end_time), capacity=capacity)
    db.add(slot)
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(status_code=400, detail="Slot already exists or invalid")
    db.refresh(slot)
    return {"id": slot.id, "slot_date": slot.slot_date.isoformat(), "start_time": slot.start_time.strftime("%H:%M"), "end_time": slot.end_time.strftime("%H:%M"), "capacity": slot.capacity, "booked_count": slot.booked_count}
