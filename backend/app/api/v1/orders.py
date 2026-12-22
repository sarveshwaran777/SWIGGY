import io
import secrets
from datetime import datetime, date, timezone
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import select
import qrcode
import qrcode.image.svg
from app.db.session import get_db
from app.api.deps import get_current_user, require_roles, get_vendor_for_user
from app.models.core import User, Vendor, VendorMember
from app.models.orders import MenuItem, PickupSlot, CampusOrder, CampusOrderItem
from app.models.engagement import Feedback
from app.models.extra import Notification, AuditLog
from app.schemas.schemas import OrderCreate, OrderOut, OrderStatusUpdate, PickupSlotOut, PickupVerifyRequest, PickupScanVerifyRequest
from app.core.utils import ensure_utc

router = APIRouter()

ALLOWED_TRANSITIONS = {
    "placed": {"accepted", "preparing", "rejected", "cancelled"},
    "accepted": {"preparing", "cancelled"},
    "preparing": {"ready", "cancelled"},
    "ready": {"completed", "cancelled"},
    "completed": set(),
    "cancelled": set(),
    "rejected": set(),
}


def notify_vendor_members(db: Session, campus_id: str, vendor_id: str, title: str, message: str, link: str = "/vendor/orders") -> None:
    """Create an in-app order notification for every member user of a vendor."""
    members = db.query(VendorMember).filter(VendorMember.vendor_id == vendor_id).all()
    for mem in members:
        db.add(Notification(
            campus_id=campus_id,
            user_id=mem.user_id,
            title=title,
            message=message,
            type="order",
            link=link,
        ))


def slot_to_dict(slot: PickupSlot | None) -> dict | None:
    if not slot:
        return None
    return {
        "id": slot.id,
        "slot_date": slot.slot_date.isoformat(),
        "start_time": slot.start_time.strftime("%H:%M"),
        "end_time": slot.end_time.strftime("%H:%M"),
    }


def gen_token() -> str:
    return secrets.token_hex(4).upper()


def gen_order_number() -> str:
    return f"CP-{datetime.now(timezone.utc).strftime('%y%m%d')}-{secrets.token_hex(3).upper()}"


def order_to_out(order: CampusOrder, db: Session) -> OrderOut:
    vendor = db.get(Vendor, order.vendor_id)
    slot = db.get(PickupSlot, order.pickup_slot_id) if order.pickup_slot_id else None
    fb = db.query(Feedback.id).filter(Feedback.order_id == order.id).first()
    menu_ids = [it.menu_item_id for it in order.items]
    img_map = (
        {m.id: m.image_url for m in db.query(MenuItem).filter(MenuItem.id.in_(menu_ids)).all()}
        if menu_ids else {}
    )
    return OrderOut(
        id=order.id, campus_id=order.campus_id, vendor_id=order.vendor_id, student_id=order.student_id,
        pickup_slot_id=order.pickup_slot_id, status=order.status, total_paise=order.total_paise,
        pickup_token=order.pickup_token, order_number=order.order_number, notes=order.notes,
        payment_method=order.payment_method, payment_status=order.payment_status,
        cancellation_fee_paise=order.cancellation_fee_paise, cancelled_by=order.cancelled_by,
        created_at=ensure_utc(order.created_at), accepted_at=ensure_utc(order.accepted_at),
        preparing_at=ensure_utc(order.preparing_at), ready_at=ensure_utc(order.ready_at),
        completed_at=ensure_utc(order.completed_at), cancelled_at=ensure_utc(order.cancelled_at),
        items=[{
            "id": it.id, "menu_item_id": it.menu_item_id, "item_name": it.item_name,
            "unit_price_paise": it.unit_price_paise, "quantity": it.quantity,
            "line_total_paise": it.line_total_paise, "image_url": img_map.get(it.menu_item_id),
        } for it in order.items],
        vendor_name=vendor.name if vendor else None,
        pickup_slot=slot_to_dict(slot),
        has_feedback=fb is not None,
        feedback_id=fb[0] if fb else None,
    )


@router.get("/pickup-slots", response_model=list[PickupSlotOut])
def list_pickup_slots(vendor_id: str, slot_date: date | None = None, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    v = db.get(Vendor, vendor_id)
    if not v or v.campus_id != current_user.campus_id:
        raise HTTPException(status_code=404, detail="Vendor not found")
    q = db.query(PickupSlot).filter(PickupSlot.vendor_id == vendor_id, PickupSlot.is_active == True)  # noqa: E712
    if slot_date:
        q = q.filter(PickupSlot.slot_date == slot_date)
    else:
        q = q.filter(PickupSlot.slot_date >= date.today())
    return q.order_by(PickupSlot.slot_date, PickupSlot.start_time).limit(50).all()


@router.post("/orders", response_model=OrderOut)
def create_order(payload: OrderCreate, current_user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    if not current_user.campus_id:
        raise HTTPException(status_code=400, detail="User has no campus")
    vendor = db.get(Vendor, payload.vendor_id)
    if not vendor or vendor.campus_id != current_user.campus_id or not vendor.is_approved or not vendor.is_active:
        raise HTTPException(status_code=400, detail="Vendor not available")
    if not payload.items:
        raise HTTPException(status_code=400, detail="Order must have items")

    try:
        # lock menu items
        item_ids = [i.menu_item_id for i in payload.items]
        stmt = select(MenuItem).where(MenuItem.id.in_(item_ids), MenuItem.vendor_id == vendor.id)
        # with_for_update works on Postgres; SQLite ignores but we run in a transaction
        try:
            menu_items = db.execute(stmt.with_for_update()).scalars().all()
        except Exception:
            menu_items = db.execute(stmt).scalars().all()
        menu_map = {m.id: m for m in menu_items}
        if len(menu_map) != len(set(item_ids)):
            raise HTTPException(status_code=400, detail="One or more items are invalid")

        total = 0
        order_items: list[CampusOrderItem] = []
        for req_item in payload.items:
            m = menu_map[req_item.menu_item_id]
            if not m.is_available:
                raise HTTPException(status_code=400, detail=f"{m.name} is not available")
            if m.stock_qty < req_item.quantity:
                raise HTTPException(status_code=400, detail=f"Insufficient stock for {m.name}")
            line_total = m.price_paise * req_item.quantity
            total += line_total
            order_items.append(CampusOrderItem(
                menu_item_id=m.id, item_name=m.name, unit_price_paise=m.price_paise,
                quantity=req_item.quantity, line_total_paise=line_total
            ))
            m.stock_qty -= req_item.quantity

        slot = None
        if payload.pickup_slot_id:
            try:
                slot = db.execute(select(PickupSlot).where(PickupSlot.id == payload.pickup_slot_id).with_for_update()).scalar_one_or_none()
            except Exception:
                slot = db.get(PickupSlot, payload.pickup_slot_id)
            if not slot or slot.vendor_id != vendor.id or not slot.is_active:
                raise HTTPException(status_code=400, detail="Invalid pickup slot")
            if slot.booked_count >= slot.capacity:
                raise HTTPException(status_code=400, detail="Pickup slot is full")
            slot.booked_count += 1

        order = CampusOrder(
            campus_id=current_user.campus_id, vendor_id=vendor.id, student_id=current_user.id,
            pickup_slot_id=slot.id if slot else None, status="placed", total_paise=total,
            pickup_token=gen_token(), order_number=gen_order_number(), notes=payload.notes,
            group_order_id=payload.group_order_id, payment_method="pay_at_pickup", payment_status="pending"
        )
        db.add(order)
        db.flush()
        for oi in order_items:
            oi.order_id = order.id
            db.add(oi)

        db.add(Notification(
            campus_id=current_user.campus_id, user_id=current_user.id, title="Order placed",
            message=f"Your order {order.pickup_token} was placed at {vendor.name}.", type="order", link=f"/orders/{order.id}"
        ))
        # notify vendor members so they can receive & start preparing the order
        item_summary = ", ".join(f"{oi.quantity}x {oi.item_name}" for oi in order_items)
        notify_vendor_members(
            db,
            campus_id=current_user.campus_id,
            vendor_id=vendor.id,
            title="New order received",
            message=f"New order {order.order_number or order.pickup_token} from {current_user.full_name} — {item_summary}. Total Rs {total/100:.2f}.",
            link="/vendor/orders",
        )
        db.add(AuditLog(campus_id=current_user.campus_id, actor_user_id=current_user.id, action="order.create", entity_type="campus_order", entity_id=order.id, details=f"vendor={vendor.id} total={total}"))
        db.commit()
        db.refresh(order)
        # load items
        order = db.query(CampusOrder).options(joinedload(CampusOrder.items)).filter(CampusOrder.id == order.id).first()
        return order_to_out(order, db)
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Could not place order: {str(e)}")


@router.get("/orders", response_model=list[OrderOut])
def list_my_orders(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    q = db.query(CampusOrder).options(joinedload(CampusOrder.items)).filter(CampusOrder.student_id == current_user.id)
    orders = q.order_by(CampusOrder.created_at.desc()).limit(100).all()
    return [order_to_out(o, db) for o in orders]


@router.get("/orders/{order_id}", response_model=OrderOut)
def get_order(order_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    order = db.query(CampusOrder).options(joinedload(CampusOrder.items)).filter(CampusOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    # access control
    if current_user.role == "student" and order.student_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not allowed")
    if current_user.role == "vendor":
        vid = get_vendor_for_user(current_user, db)
        if order.vendor_id != vid:
            raise HTTPException(status_code=403, detail="Not allowed")
    if current_user.role == "admin" and order.campus_id != current_user.campus_id:
        raise HTTPException(status_code=403, detail="Not allowed")
    return order_to_out(order, db)


@router.patch("/orders/{order_id}/status", response_model=OrderOut)
def update_order_status(order_id: str, payload: OrderStatusUpdate, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    order = db.query(CampusOrder).options(joinedload(CampusOrder.items)).filter(CampusOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    new_status = payload.status
    if new_status not in ALLOWED_TRANSITIONS.get(order.status, set()):
        raise HTTPException(status_code=400, detail=f"Cannot transition from {order.status} to {new_status}")

    # permissions
    if new_status in {"accepted", "rejected", "preparing", "ready", "completed"}:
        if current_user.role != "vendor":
            raise HTTPException(status_code=403, detail="Only vendor can update this status")
        vid = get_vendor_for_user(current_user, db)
        if order.vendor_id != vid:
            raise HTTPException(status_code=403, detail="Not your order")
    if new_status == "cancelled":
        if current_user.role == "student":
            if order.student_id != current_user.id:
                raise HTTPException(status_code=403, detail="Not your order")
            if order.status not in {"placed", "accepted"}:
                raise HTTPException(status_code=400, detail="Order can no longer be cancelled")
        elif current_user.role == "vendor":
            vid = get_vendor_for_user(current_user, db)
            if order.vendor_id != vid:
                raise HTTPException(status_code=403, detail="Not your order")
        else:
            raise HTTPException(status_code=403, detail="Not allowed")

    # restore stock/slot on cancel/reject
    if new_status in {"cancelled", "rejected"} and order.status not in {"cancelled", "rejected", "completed"}:
        for it in order.items:
            mi = db.get(MenuItem, it.menu_item_id)
            if mi:
                mi.stock_qty += it.quantity
        if order.pickup_slot_id:
            slot = db.get(PickupSlot, order.pickup_slot_id)
            if slot and slot.booked_count > 0:
                slot.booked_count -= 1

    # Student-initiated cancellations carry a 50% cancellation fee.
    # Vendor rejections/cancellations never charge the student.
    prev_status = order.status
    now = datetime.now(timezone.utc)
    if new_status in {"cancelled", "rejected"}:
        if current_user.role == "student":
            order.cancelled_by = "student"
            order.cancellation_fee_paise = int(round(order.total_paise * 0.5))
            order.payment_status = "cancellation_fee_due"
        else:
            order.cancelled_by = "vendor"
            order.cancellation_fee_paise = 0
            order.payment_status = "not_charged"
        order.cancelled_at = now
    elif new_status == "accepted":
        order.accepted_at = now
    elif new_status == "preparing":
        if order.accepted_at is None:
            order.accepted_at = now
        order.preparing_at = now
    elif new_status == "ready":
        order.ready_at = now
    elif new_status == "completed":
        order.completed_at = now
        order.payment_status = "paid"

    order.status = new_status
    if new_status == "cancelled" and order.cancelled_by == "student":
        notif_msg = f"Order {order.order_number or order.pickup_token} cancelled. A 50% cancellation fee of Rs {order.cancellation_fee_paise/100:.2f} applies as per campus policy."
        notify_vendor_members(
            db,
            campus_id=order.campus_id,
            vendor_id=order.vendor_id,
            title="Order cancelled by student",
            message=f"{current_user.full_name} cancelled order {order.order_number or order.pickup_token} (Rs {order.total_paise/100:.2f}).",
            link="/vendor/orders",
        )
    elif prev_status == "placed" and new_status == "preparing":
        notif_msg = f"Your order {order.order_number or order.pickup_token} was accepted and is now being prepared."
    else:
        notif_msg = f"Your order {order.order_number or order.pickup_token} is now {new_status}."
    db.add(Notification(
        campus_id=order.campus_id, user_id=order.student_id, title="Order update",
        message=notif_msg, type="order", link=f"/orders/{order.id}"
    ))
    db.add(AuditLog(campus_id=order.campus_id, actor_user_id=current_user.id, action="order.status", entity_type="campus_order", entity_id=order.id, details=f"{prev_status}->{new_status} fee={order.cancellation_fee_paise}"))
    db.commit()
    db.refresh(order)
    return order_to_out(order, db)


@router.get("/orders/{order_id}/qr.svg")
def order_qr_svg(order_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    order = db.get(CampusOrder, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if current_user.role == "student" and order.student_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not allowed")
    if current_user.role == "vendor":
        vid = get_vendor_for_user(current_user, db)
        if order.vendor_id != vid:
            raise HTTPException(status_code=403, detail="Not allowed")
    if current_user.role == "admin" and order.campus_id != current_user.campus_id:
        raise HTTPException(status_code=403, detail="Not allowed")
    payload = f"CAMPUSPASS:{order.id}:{order.pickup_token}"
    img = qrcode.make(payload, image_factory=qrcode.image.svg.SvgPathImage, box_size=8, border=2)
    buf = io.BytesIO()
    img.save(buf)
    return Response(content=buf.getvalue(), media_type="image/svg+xml")


@router.post("/orders/{order_id}/verify-pickup", response_model=OrderOut)
def verify_pickup(order_id: str, payload: PickupVerifyRequest, current_user: User = Depends(require_roles("vendor")), db: Session = Depends(get_db)):
    vid = get_vendor_for_user(current_user, db)
    order = db.query(CampusOrder).options(joinedload(CampusOrder.items)).filter(CampusOrder.id == order_id, CampusOrder.vendor_id == vid).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    raw = payload.token.strip()
    supplied_token = raw.split(":")[-1].strip().upper() if raw.upper().startswith("CAMPUSPASS:") else raw.upper()
    if order.pickup_token != supplied_token:
        raise HTTPException(status_code=400, detail="Invalid pickup token")
    if order.status != "ready":
        raise HTTPException(status_code=400, detail="Order must be ready before pickup verification")
    order.status = "completed"
    order.completed_at = datetime.now(timezone.utc)
    order.payment_status = "paid"
    db.add(Notification(campus_id=order.campus_id, user_id=order.student_id, title="Order completed", message=f"Order {order.order_number or order.pickup_token} was picked up.", type="order", link=f"/orders/{order.id}"))
    db.add(AuditLog(campus_id=order.campus_id, actor_user_id=current_user.id, action="order.pickup_verify", entity_type="campus_order", entity_id=order.id))
    db.commit()
    db.refresh(order)
    return order_to_out(order, db)


@router.post("/vendor/verify-pickup-scan", response_model=OrderOut)
def verify_pickup_by_scan(payload: PickupScanVerifyRequest, current_user: User = Depends(require_roles("vendor")), db: Session = Depends(get_db)):
    """Verify and complete an order directly from a scanned CampusPass QR payload or pickup token."""
    vid = get_vendor_for_user(current_user, db)
    raw = payload.qr_payload.strip()
    if not raw:
        raise HTTPException(status_code=400, detail="QR code or pickup token is empty")

    scanned_order_id = None
    supplied_token = raw.upper()
    if raw.upper().startswith("CAMPUSPASS:"):
        parts = raw.split(":")
        if len(parts) != 3 or not parts[1].strip() or not parts[2].strip():
            raise HTTPException(status_code=400, detail="Invalid CampusPass QR format")
        scanned_order_id = parts[1].strip()
        supplied_token = parts[2].strip().upper()

    if payload.order_id and scanned_order_id and payload.order_id != scanned_order_id:
        raise HTTPException(status_code=400, detail="Scanned QR belongs to a different order")

    target_order_id = payload.order_id or scanned_order_id
    if target_order_id:
        order = (
            db.query(CampusOrder)
            .options(joinedload(CampusOrder.items))
            .filter(CampusOrder.id == target_order_id, CampusOrder.vendor_id == vid)
            .first()
        )
    else:
        order = (
            db.query(CampusOrder)
            .options(joinedload(CampusOrder.items))
            .filter(CampusOrder.pickup_token == supplied_token, CampusOrder.vendor_id == vid)
            .first()
        )

    if not order:
        raise HTTPException(status_code=404, detail="No matching order found for your outlet")
    if order.pickup_token != supplied_token:
        raise HTTPException(status_code=400, detail="Scanned QR token does not match this order")
    if order.status == "completed":
        raise HTTPException(status_code=400, detail=f"Order {order.order_number or order.pickup_token} was already collected")
    if order.status != "ready":
        raise HTTPException(status_code=400, detail=f"Order {order.order_number or order.pickup_token} is currently '{order.status}' — mark it Ready before pickup verification")

    order.status = "completed"
    order.completed_at = datetime.now(timezone.utc)
    order.payment_status = "paid"
    db.add(Notification(
        campus_id=order.campus_id,
        user_id=order.student_id,
        title="Order completed",
        message=f"Order {order.order_number or order.pickup_token} was verified via QR pickup.",
        type="order",
        link=f"/orders/{order.id}",
    ))
    db.add(AuditLog(
        campus_id=order.campus_id,
        actor_user_id=current_user.id,
        action="order.pickup_qr_scan",
        entity_type="campus_order",
        entity_id=order.id,
    ))
    db.commit()
    db.refresh(order)
    return order_to_out(order, db)
