import secrets
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.core.utils import ensure_utc
from app.db.session import get_db
from app.api.deps import get_current_user, require_roles
from app.models.core import User, Vendor
from app.models.orders import MenuItem, CampusOrder, CampusOrderItem, PickupSlot
from app.models.extra import GroupOrder, GroupMember, GroupOrderItem, GroupMeta, Notification, AuditLog
from app.schemas.schemas import GroupCreate, GroupOut, GroupItemCreate, GroupItemOut

router = APIRouter()


def gen_code() -> str:
    return secrets.token_urlsafe(6)[:8].upper()


def _group_to_out(g: GroupOrder, db: Session) -> GroupOut:
    meta = db.query(GroupMeta).filter(GroupMeta.group_order_id == g.id).first()
    vendor = db.get(Vendor, g.vendor_id)
    cnt = db.query(GroupMember).filter(GroupMember.group_order_id == g.id).count()
    return GroupOut(
        id=g.id, campus_id=g.campus_id, vendor_id=g.vendor_id, leader_id=g.leader_id,
        invite_code=g.invite_code, status=g.status, closes_at=ensure_utc(g.closes_at),
        notes=g.notes, created_at=ensure_utc(g.created_at),
        group_name=meta.group_name if meta else None,
        pickup_slot_id=meta.pickup_slot_id if meta else None,
        vendor_name=vendor.name if vendor else None,
        member_count=cnt,
    )


def _check_group_deadline(group: GroupOrder):
    if group.closes_at:
        deadline = ensure_utc(group.closes_at)
        if deadline and datetime.now(timezone.utc) > deadline:
            raise HTTPException(status_code=400, detail="Group order deadline has passed")


@router.post("/groups", response_model=GroupOut)
def create_group(payload: GroupCreate, current_user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    vendor = db.get(Vendor, payload.vendor_id)
    if not vendor or vendor.campus_id != current_user.campus_id or not vendor.is_approved:
        raise HTTPException(status_code=400, detail="Invalid vendor")
    group = GroupOrder(
        campus_id=current_user.campus_id, vendor_id=vendor.id, leader_id=current_user.id,
        invite_code=gen_code(), status="open", closes_at=payload.closes_at, notes=payload.notes,
    )
    db.add(group)
    db.flush()
    db.add(GroupMeta(
        group_order_id=group.id,
        group_name=(payload.group_name or "").strip() or None,
        pickup_slot_id=payload.pickup_slot_id or None,
    ))
    db.add(GroupMember(group_order_id=group.id, user_id=current_user.id, role="leader"))
    db.add(AuditLog(campus_id=current_user.campus_id, actor_user_id=current_user.id, action="group.create", entity_type="group_order", entity_id=group.id))
    db.commit()
    db.refresh(group)
    return _group_to_out(group, db)


@router.get("/groups/mine", response_model=list[GroupOut])
def my_groups(current_user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    memberships = db.query(GroupMember).filter(GroupMember.user_id == current_user.id).all()
    ids = [m.group_order_id for m in memberships]
    if not ids:
        return []
    groups = db.query(GroupOrder).filter(GroupOrder.id.in_(ids)).order_by(GroupOrder.created_at.desc()).all()
    return [_group_to_out(g, db) for g in groups]


@router.post("/groups/{code}/join", response_model=GroupOut)
def join_group(code: str, current_user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    group = db.query(GroupOrder).filter(GroupOrder.invite_code == code.strip().upper()).first()
    if not group or group.campus_id != current_user.campus_id:
        raise HTTPException(status_code=404, detail="Group not found")
    if group.status != "open":
        raise HTTPException(status_code=400, detail="Group is not open")
    existing = db.query(GroupMember).filter(GroupMember.group_order_id == group.id, GroupMember.user_id == current_user.id).first()
    if not existing:
        db.add(GroupMember(group_order_id=group.id, user_id=current_user.id, role="member"))
        db.add(Notification(campus_id=group.campus_id, user_id=group.leader_id, title="Group member joined", message=f"{current_user.full_name} joined your group order.", type="group", link=f"/groups/{group.id}"))
        db.commit()
        db.refresh(group)
    return _group_to_out(group, db)


@router.post("/groups/{group_id}/leave")
def leave_group(group_id: str, current_user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    group = db.get(GroupOrder, group_id)
    if not group or group.campus_id != current_user.campus_id:
        raise HTTPException(status_code=404, detail="Group not found")
    if group.status != "open":
        raise HTTPException(status_code=400, detail="Cannot leave a closed group")
    if group.leader_id == current_user.id:
        raise HTTPException(status_code=400, detail="Group leader cannot leave; checkout or keep open")
    db.query(GroupOrderItem).filter(GroupOrderItem.group_order_id == group.id, GroupOrderItem.user_id == current_user.id).delete()
    db.query(GroupMember).filter(GroupMember.group_order_id == group.id, GroupMember.user_id == current_user.id).delete()
    db.commit()
    return {"ok": True}


@router.get("/groups/{group_id}")
def get_group(group_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    group = db.get(GroupOrder, group_id)
    if not group or group.campus_id != current_user.campus_id:
        raise HTTPException(status_code=404, detail="Group not found")
    member = db.query(GroupMember).filter(GroupMember.group_order_id == group.id, GroupMember.user_id == current_user.id).first()
    if not member and current_user.role not in ("admin", "vendor"):
        raise HTTPException(status_code=403, detail="Not a group member")
    members = db.query(GroupMember).filter(GroupMember.group_order_id == group.id).all()
    items = db.query(GroupOrderItem).filter(GroupOrderItem.group_order_id == group.id).all()
    users = {u.id: u.full_name for u in db.query(User).filter(User.id.in_([m.user_id for m in members] + [i.user_id for i in items] or ["none"])).all()}
    vendor = db.get(Vendor, group.vendor_id)
    meta = db.query(GroupMeta).filter(GroupMeta.group_order_id == group.id).first()
    slot = db.get(PickupSlot, meta.pickup_slot_id) if meta and meta.pickup_slot_id else None

    contrib: dict[str, int] = {m.user_id: 0 for m in members}
    for it in items:
        contrib[it.user_id] = contrib.get(it.user_id, 0) + it.unit_price_paise * it.quantity

    from app.api.v1.orders import slot_to_dict
    return {
        "group": {
            "id": group.id,
            "invite_code": group.invite_code,
            "status": group.status,
            "vendor_id": group.vendor_id,
            "vendor_name": vendor.name if vendor else None,
            "leader_id": group.leader_id,
            "closes_at": ensure_utc(group.closes_at),
            "notes": group.notes,
            "group_name": meta.group_name if meta else None,
            "pickup_slot_id": meta.pickup_slot_id if meta else None,
            "pickup_slot": slot_to_dict(slot),
        },
        "members": [
            {"user_id": m.user_id, "name": users.get(m.user_id, "Member"), "role": m.role, "subtotal_paise": contrib.get(m.user_id, 0)}
            for m in members
        ],
        "items": [
            {
                "id": i.id, "user_id": i.user_id, "user_name": users.get(i.user_id, "Member"),
                "menu_item_id": i.menu_item_id, "item_name": i.item_name,
                "unit_price_paise": i.unit_price_paise, "quantity": i.quantity,
                "line_total_paise": i.unit_price_paise * i.quantity,
            }
            for i in items
        ],
        "total_paise": sum(i.unit_price_paise * i.quantity for i in items),
    }


@router.post("/groups/{group_id}/items", response_model=GroupItemOut)
def add_group_item(group_id: str, payload: GroupItemCreate, current_user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    group = db.get(GroupOrder, group_id)
    if not group or group.campus_id != current_user.campus_id:
        raise HTTPException(status_code=404, detail="Group not found")
    if group.status != "open":
        raise HTTPException(status_code=400, detail="Group is not open")
    _check_group_deadline(group)
    member = db.query(GroupMember).filter(GroupMember.group_order_id == group.id, GroupMember.user_id == current_user.id).first()
    if not member:
        raise HTTPException(status_code=403, detail="Join the group first")
    item = db.get(MenuItem, payload.menu_item_id)
    if not item or item.vendor_id != group.vendor_id or not item.is_available:
        raise HTTPException(status_code=400, detail="Invalid menu item")
    gi = GroupOrderItem(group_order_id=group.id, user_id=current_user.id, menu_item_id=item.id, item_name=item.name, unit_price_paise=item.price_paise, quantity=payload.quantity)
    db.add(gi)
    db.commit()
    db.refresh(gi)
    return GroupItemOut(id=gi.id, user_id=gi.user_id, menu_item_id=gi.menu_item_id, item_name=gi.item_name, unit_price_paise=gi.unit_price_paise, quantity=gi.quantity, line_total_paise=gi.unit_price_paise * gi.quantity, user_name=current_user.full_name)


@router.delete("/groups/{group_id}/items/{item_id}")
def remove_group_item(group_id: str, item_id: str, current_user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    group = db.get(GroupOrder, group_id)
    if not group or group.campus_id != current_user.campus_id:
        raise HTTPException(status_code=404, detail="Group not found")
    if group.status != "open":
        raise HTTPException(status_code=400, detail="Group is not open")
    gi = db.get(GroupOrderItem, item_id)
    if not gi or gi.group_order_id != group.id:
        raise HTTPException(status_code=404, detail="Item not found")
    if gi.user_id != current_user.id and group.leader_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not allowed")
    db.delete(gi)
    db.commit()
    return {"ok": True}


@router.post("/groups/{group_id}/checkout")
def checkout_group(group_id: str, pickup_slot_id: str | None = None, current_user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    group = db.get(GroupOrder, group_id)
    if not group or group.campus_id != current_user.campus_id:
        raise HTTPException(status_code=404, detail="Group not found")
    if group.leader_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only leader can checkout")
    if group.status != "open":
        raise HTTPException(status_code=400, detail="Group is not open")
    items = db.query(GroupOrderItem).filter(GroupOrderItem.group_order_id == group.id).all()
    if not items:
        raise HTTPException(status_code=400, detail="Group has no items")

    try:
        vendor = db.get(Vendor, group.vendor_id)
        meta = db.query(GroupMeta).filter(GroupMeta.group_order_id == group.id).first()
        effective_slot_id = pickup_slot_id or (meta.pickup_slot_id if meta else None)
        agg: dict[str, int] = {}
        for it in items:
            agg[it.menu_item_id] = agg.get(it.menu_item_id, 0) + it.quantity
        menu_ids = list(agg.keys())
        from sqlalchemy import select
        try:
            menu_items = db.execute(select(MenuItem).where(MenuItem.id.in_(menu_ids), MenuItem.vendor_id == vendor.id).with_for_update()).scalars().all()
        except Exception:
            menu_items = db.execute(select(MenuItem).where(MenuItem.id.in_(menu_ids), MenuItem.vendor_id == vendor.id)).scalars().all()
        menu_map = {m.id: m for m in menu_items}
        if len(menu_map) != len(menu_ids):
            raise HTTPException(status_code=400, detail="Some items are no longer available")
        total = 0
        order_items = []
        for mid, qty in agg.items():
            m = menu_map[mid]
            if not m.is_available or m.stock_qty < qty:
                raise HTTPException(status_code=400, detail=f"Insufficient stock for {m.name}")
            line_total = m.price_paise * qty
            total += line_total
            order_items.append(CampusOrderItem(menu_item_id=m.id, item_name=m.name, unit_price_paise=m.price_paise, quantity=qty, line_total_paise=line_total))
            m.stock_qty -= qty
        slot = None
        if effective_slot_id:
            try:
                slot = db.execute(select(PickupSlot).where(PickupSlot.id == effective_slot_id).with_for_update()).scalar_one_or_none()
            except Exception:
                slot = db.get(PickupSlot, effective_slot_id)
            if not slot or slot.vendor_id != vendor.id or not slot.is_active:
                raise HTTPException(status_code=400, detail="Invalid pickup slot")
            if slot.booked_count >= slot.capacity:
                raise HTTPException(status_code=400, detail="Pickup slot is full")
            slot.booked_count += 1

        group_label = meta.group_name if meta and meta.group_name else group.invite_code
        order = CampusOrder(
            campus_id=group.campus_id, vendor_id=group.vendor_id, student_id=group.leader_id,
            pickup_slot_id=slot.id if slot else None, status="placed", total_paise=total,
            pickup_token=secrets.token_hex(4).upper(),
            order_number=f"CP-{datetime.now(timezone.utc).strftime('%y%m%d')}-{secrets.token_hex(3).upper()}",
            notes=f"Group order {group_label} ({group.invite_code})", group_order_id=group.id,
            payment_method="pay_at_pickup", payment_status="pending",
        )
        db.add(order)
        db.flush()
        for oi in order_items:
            oi.order_id = order.id
            db.add(oi)
        group.status = "checked_out"
        members = db.query(GroupMember).filter(GroupMember.group_order_id == group.id).all()
        for mem in members:
            db.add(Notification(campus_id=group.campus_id, user_id=mem.user_id, title="Group order placed", message=f"Group order {group.invite_code} was checked out. Total Rs {total/100:.2f}.", type="group", link=f"/orders/{order.id}"))
        from app.api.v1.orders import notify_vendor_members
        item_summary = ", ".join(f"{oi.quantity}x {oi.item_name}" for oi in order_items)
        notify_vendor_members(
            db,
            campus_id=group.campus_id,
            vendor_id=group.vendor_id,
            title="New group order received",
            message=f"Group order {order.order_number} ({group.invite_code}) from {current_user.full_name} — {item_summary}. Total Rs {total/100:.2f}.",
            link="/vendor/orders",
        )
        db.add(AuditLog(campus_id=group.campus_id, actor_user_id=current_user.id, action="group.checkout", entity_type="group_order", entity_id=group.id, details=f"order={order.id} total={total}"))
        db.commit()
        return {"ok": True, "order_id": order.id, "pickup_token": order.pickup_token, "total_paise": total}
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Checkout failed: {str(e)}")
