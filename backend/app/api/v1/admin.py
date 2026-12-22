from datetime import datetime, timedelta, timezone, date
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func
from app.db.session import get_db
from app.api.deps import get_current_user, require_roles
from app.core.security import get_password_hash
from app.core.utils import iso_utc, local_day_utc_bounds
from app.models.core import User, Vendor, Campus, College, VendorMember, LoginOTP, StudentProfile
from app.models.orders import CampusOrder, MenuItem, PickupSlot
from app.models.engagement import Poll, PollOption, Feedback, Vote, DishSuggestion
from app.models.extra import AuditLog, GroupOrder, Notification
from app.schemas.schemas import AdminVendorCreate, PollCreate, PollOut

router = APIRouter()


def _campus_guard(current_user: User):
    if not current_user.campus_id:
        raise HTTPException(status_code=400, detail="Admin has no campus")


@router.get("/analytics")
def admin_analytics(current_user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    _campus_guard(current_user)
    cid = current_user.campus_id
    total_students = db.query(User).filter(User.campus_id == cid, User.role == "student").count()
    total_vendors = db.query(Vendor).filter(Vendor.campus_id == cid).count()
    approved_vendors = db.query(Vendor).filter(Vendor.campus_id == cid, Vendor.is_approved == True).count()  # noqa
    total_orders = db.query(CampusOrder).filter(CampusOrder.campus_id == cid).count()
    completed_orders = db.query(CampusOrder).filter(CampusOrder.campus_id == cid, CampusOrder.status == "completed").count()
    revenue = db.query(func.coalesce(func.sum(CampusOrder.total_paise), 0)).filter(CampusOrder.campus_id == cid, CampusOrder.status == "completed").scalar() or 0
    avg_rating = db.query(func.avg(Feedback.rating_overall)).filter(Feedback.campus_id == cid).scalar()
    pending_feedback = db.query(Feedback).filter(Feedback.campus_id == cid, Feedback.status == "pending").count()
    total_feedback = db.query(Feedback).filter(Feedback.campus_id == cid).count()
    resolved_feedback = db.query(Feedback).filter(Feedback.campus_id == cid, Feedback.status == "resolved").count()
    active_polls = db.query(Poll).filter(Poll.campus_id == cid, Poll.status == "open").count()
    total_votes = db.query(Vote).join(Poll, Poll.id == Vote.poll_id).filter(Poll.campus_id == cid).count()

    # daily orders last 7 days
    today = datetime.now().astimezone().date()
    daily = []
    for i in range(6, -1, -1):
        d = today - timedelta(days=i)
        day_start, day_end = local_day_utc_bounds(d)
        count = db.query(CampusOrder).filter(CampusOrder.campus_id == cid, CampusOrder.created_at >= day_start, CampusOrder.created_at < day_end).count()
        rev = db.query(func.coalesce(func.sum(CampusOrder.total_paise), 0)).filter(CampusOrder.campus_id == cid, CampusOrder.created_at >= day_start, CampusOrder.created_at < day_end, CampusOrder.status == "completed").scalar() or 0
        daily.append({"date": d.isoformat(), "orders": count, "revenue_paise": int(rev)})

    # popular items by ordered quantity
    from app.models.orders import CampusOrderItem
    popular = db.query(CampusOrderItem.item_name, func.sum(CampusOrderItem.quantity).label("qty")).join(CampusOrder, CampusOrder.id == CampusOrderItem.order_id).filter(CampusOrder.campus_id == cid).group_by(CampusOrderItem.item_name).order_by(func.sum(CampusOrderItem.quantity).desc()).limit(8).all()

    status_breakdown = db.query(CampusOrder.status, func.count(CampusOrder.id)).filter(CampusOrder.campus_id == cid).group_by(CampusOrder.status).all()
    category_breakdown = db.query(Feedback.category, func.count(Feedback.id)).filter(Feedback.campus_id == cid).group_by(Feedback.category).all()

    return {
        "metrics": {
            "total_students": total_students,
            "total_vendors": total_vendors,
            "approved_vendors": approved_vendors,
            "total_orders": total_orders,
            "completed_orders": completed_orders,
            "completion_rate": round((completed_orders / total_orders * 100), 1) if total_orders else 0,
            "revenue_paise": int(revenue),
            "avg_rating": round(float(avg_rating), 2) if avg_rating else None,
            "pending_feedback": pending_feedback,
            "total_feedback": total_feedback,
            "feedback_resolution_rate": round((resolved_feedback / total_feedback * 100), 1) if total_feedback else 0,
            "active_polls": active_polls,
            "total_votes": total_votes,
        },
        "daily": daily,
        "popular_items": [{"name": n, "quantity": int(q)} for n, q in popular],
        "status_breakdown": [{"status": s, "count": c} for s, c in status_breakdown],
        "feedback_categories": [{"category": cat, "count": c} for cat, c in category_breakdown],
    }


def _admin_vendor_dict(v: Vendor, db: Session) -> dict:
    orders = db.query(CampusOrder).filter(CampusOrder.vendor_id == v.id).count()
    avg = db.query(func.avg(Feedback.rating_overall)).filter(Feedback.vendor_id == v.id).scalar()
    member = db.query(VendorMember).filter(VendorMember.vendor_id == v.id).first()
    owner = db.get(User, member.user_id) if member else None
    return {
        "id": v.id,
        "name": v.name,
        "description": v.description,
        "cuisine_type": v.cuisine_type,
        "is_approved": v.is_approved,
        "is_active": v.is_active,
        "opening_time": v.opening_time,
        "closing_time": v.closing_time,
        "image_url": v.image_url,
        "orders": orders,
        "avg_rating": round(float(avg), 2) if avg else None,
        "owner_name": owner.full_name if owner else None,
        "owner_email": owner.email if owner else None,
        "owner_phone": owner.phone if owner else None,
        "created_at": iso_utc(v.created_at),
    }


@router.get("/vendors")
def admin_vendors(include_removed: bool = False, current_user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    _campus_guard(current_user)
    q = db.query(Vendor).filter(Vendor.campus_id == current_user.campus_id)
    if not include_removed:
        q = q.filter((Vendor.is_active == True) | (Vendor.is_approved == True))  # noqa: E712
    vendors = q.order_by(Vendor.created_at.desc()).all()
    return [_admin_vendor_dict(v, db) for v in vendors]


@router.post("/vendors")
def admin_create_vendor(payload: AdminVendorCreate, current_user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    _campus_guard(current_user)
    email = payload.owner_email.lower().strip()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=400, detail="Owner email is already registered")
    if db.query(Vendor).filter(Vendor.campus_id == current_user.campus_id, Vendor.name.ilike(payload.name.strip()), Vendor.is_active == True).first():  # noqa: E712
        raise HTTPException(status_code=400, detail="An active vendor with this name already exists on your campus")

    campus = db.get(Campus, current_user.campus_id)
    college = db.get(College, campus.college_id) if campus else None

    vendor = Vendor(
        campus_id=current_user.campus_id,
        name=payload.name.strip(),
        description=(payload.description or "").strip() or None,
        cuisine_type=(payload.cuisine_type or "").strip() or None,
        is_approved=payload.is_approved,
        is_active=True,
        opening_time=(payload.opening_time or "").strip() or None,
        closing_time=(payload.closing_time or "").strip() or None,
        image_url="/uploads/seed/vendor1.jpg",
    )
    db.add(vendor)
    db.flush()

    owner = User(
        campus_id=current_user.campus_id,
        email=email,
        full_name=payload.owner_name.strip(),
        hashed_password=get_password_hash(payload.owner_password),
        role="vendor",
        phone=(payload.owner_phone or "").strip() or None,
        institute_name=college.name if college else current_user.institute_name,
        is_active=True,
    )
    db.add(owner)
    db.flush()
    db.add(VendorMember(vendor_id=vendor.id, user_id=owner.id, role="owner"))
    db.add(AuditLog(campus_id=current_user.campus_id, actor_user_id=current_user.id, action="vendor.create", entity_type="vendor", entity_id=vendor.id, details=f"name={vendor.name} owner={email}"))
    db.commit()
    db.refresh(vendor)
    return _admin_vendor_dict(vendor, db)


@router.post("/vendors/{vendor_id}/approve")
def approve_vendor(vendor_id: str, approve: bool = True, current_user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    _campus_guard(current_user)
    v = db.get(Vendor, vendor_id)
    if not v or v.campus_id != current_user.campus_id:
        raise HTTPException(status_code=404, detail="Vendor not found")
    v.is_approved = approve
    if approve and not v.is_active:
        v.is_active = True
    db.add(AuditLog(campus_id=current_user.campus_id, actor_user_id=current_user.id, action="vendor.approve", entity_type="vendor", entity_id=v.id, details=f"approved={approve}"))
    for mem in db.query(VendorMember).filter(VendorMember.vendor_id == v.id).all():
        db.add(Notification(campus_id=current_user.campus_id, user_id=mem.user_id, title="Vendor approval update", message=f"Your vendor '{v.name}' was {'approved' if approve else 'set to pending'}.", type="admin"))
    db.commit()
    return {"ok": True, "vendor_id": v.id, "is_approved": v.is_approved}


@router.patch("/vendors/{vendor_id}/active")
def toggle_vendor_active(vendor_id: str, active: bool, current_user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    _campus_guard(current_user)
    v = db.get(Vendor, vendor_id)
    if not v or v.campus_id != current_user.campus_id:
        raise HTTPException(status_code=404, detail="Vendor not found")
    v.is_active = active
    for mem in db.query(VendorMember).filter(VendorMember.vendor_id == v.id).all():
        u = db.get(User, mem.user_id)
        if u:
            u.is_active = active
    db.add(AuditLog(campus_id=current_user.campus_id, actor_user_id=current_user.id, action="vendor.active", entity_type="vendor", entity_id=v.id, details=f"active={active}"))
    db.commit()
    return {"ok": True, "vendor_id": v.id, "is_active": v.is_active}


@router.delete("/vendors/{vendor_id}")
def remove_vendor(vendor_id: str, current_user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    _campus_guard(current_user)
    v = db.get(Vendor, vendor_id)
    if not v or v.campus_id != current_user.campus_id:
        raise HTTPException(status_code=404, detail="Vendor not found")

    has_orders = db.query(CampusOrder.id).filter(CampusOrder.vendor_id == v.id).first() is not None
    has_groups = db.query(GroupOrder.id).filter(GroupOrder.vendor_id == v.id).first() is not None
    members = db.query(VendorMember).filter(VendorMember.vendor_id == v.id).all()
    member_user_ids = [m.user_id for m in members]

    if has_orders or has_groups:
        # Preserve historical student orders & receipts while disabling vendor & its menu/logins
        v.is_active = False
        v.is_approved = False
        db.query(MenuItem).filter(MenuItem.vendor_id == v.id).update({"is_available": False})
        for uid in member_user_ids:
            u = db.get(User, uid)
            if u:
                u.is_active = False
        db.add(AuditLog(campus_id=current_user.campus_id, actor_user_id=current_user.id, action="vendor.remove_archive", entity_type="vendor", entity_id=v.id, details=f"name={v.name}"))
        db.commit()
        return {"ok": True, "removed": "archived", "message": f"'{v.name}' has past order history, so it was deactivated, hidden from students, and vendor login was disabled."}

    # No order history: clean hard delete
    db.query(Feedback).filter(Feedback.vendor_id == v.id).update({"vendor_id": None})
    db.query(PickupSlot).filter(PickupSlot.vendor_id == v.id).delete()
    db.query(MenuItem).filter(MenuItem.vendor_id == v.id).delete()
    db.query(VendorMember).filter(VendorMember.vendor_id == v.id).delete()
    db.delete(v)
    db.flush()

    for uid in member_user_ids:
        still_member = db.query(VendorMember).filter(VendorMember.user_id == uid).first()
        if not still_member:
            db.query(Notification).filter(Notification.user_id == uid).delete()
            db.query(LoginOTP).filter(LoginOTP.user_id == uid).delete()
            db.query(StudentProfile).filter(StudentProfile.user_id == uid).delete()
            db.query(AuditLog).filter(AuditLog.actor_user_id == uid).update({"actor_user_id": None})
            u = db.get(User, uid)
            if u and u.role == "vendor":
                db.delete(u)

    db.add(AuditLog(campus_id=current_user.campus_id, actor_user_id=current_user.id, action="vendor.delete", entity_type="vendor", entity_id=vendor_id, details=f"name={v.name}"))
    db.commit()
    return {"ok": True, "removed": "deleted", "message": f"Vendor '{v.name}' was permanently removed."}


@router.get("/students")
def admin_students(current_user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    _campus_guard(current_user)
    users = db.query(User).filter(User.campus_id == current_user.campus_id, User.role == "student").order_by(User.created_at.desc()).limit(200).all()
    return [{"id": u.id, "full_name": u.full_name, "email": u.email, "phone": u.phone, "institute_name": u.institute_name, "is_active": u.is_active, "created_at": iso_utc(u.created_at)} for u in users]


@router.get("/orders")
def admin_orders(current_user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    _campus_guard(current_user)
    orders = db.query(CampusOrder).filter(CampusOrder.campus_id == current_user.campus_id).order_by(CampusOrder.created_at.desc()).limit(200).all()
    result = []
    for o in orders:
        vendor = db.get(Vendor, o.vendor_id)
        student = db.get(User, o.student_id)
        result.append({"id": o.id, "pickup_token": o.pickup_token, "order_number": o.order_number, "status": o.status, "total_paise": o.total_paise, "cancellation_fee_paise": o.cancellation_fee_paise, "cancelled_by": o.cancelled_by, "payment_status": o.payment_status, "vendor_name": vendor.name if vendor else None, "student_name": student.full_name if student else None, "created_at": iso_utc(o.created_at)})
    return result


@router.post("/polls", response_model=PollOut)
def create_poll(payload: PollCreate, current_user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    _campus_guard(current_user)
    poll = Poll(
        campus_id=current_user.campus_id, created_by=current_user.id, title=payload.title,
        description=payload.description, status="open", is_multiple_choice=payload.is_multiple_choice,
        max_choices=payload.max_choices, closes_at=payload.closes_at
    )
    db.add(poll)
    db.flush()
    for opt in payload.options:
        db.add(PollOption(poll_id=poll.id, label=opt.label, description=opt.description, image_url=opt.image_url))
    db.add(AuditLog(campus_id=current_user.campus_id, actor_user_id=current_user.id, action="poll.create", entity_type="poll", entity_id=poll.id))
    # notify students
    students = db.query(User).filter(User.campus_id == current_user.campus_id, User.role == "student", User.is_active == True).all()  # noqa
    for s in students:
        db.add(Notification(campus_id=current_user.campus_id, user_id=s.id, title="New MenuVote poll", message=f"Vote now: {poll.title}", type="poll", link="/polls"))
    db.commit()
    db.refresh(poll)
    poll = db.query(Poll).options(joinedload(Poll.options)).filter(Poll.id == poll.id).first()
    from app.api.v1.polls import poll_to_out
    return poll_to_out(poll, db, current_user.id)


@router.patch("/polls/{poll_id}/status")
def update_poll_status(poll_id: str, status_value: str, current_user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    _campus_guard(current_user)
    poll = db.get(Poll, poll_id)
    if not poll or poll.campus_id != current_user.campus_id:
        raise HTTPException(status_code=404, detail="Poll not found")
    if status_value not in {"draft", "open", "closed", "approved"}:
        raise HTTPException(status_code=400, detail="Invalid status")
    poll.status = status_value
    db.add(AuditLog(campus_id=current_user.campus_id, actor_user_id=current_user.id, action="poll.status", entity_type="poll", entity_id=poll.id, details=f"status={status_value}"))
    db.commit()
    return {"ok": True}


@router.post("/polls/{poll_id}/approve-menu")
def approve_poll_menu(
    poll_id: str,
    note: str = "",
    option_ids: str = "",
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    _campus_guard(current_user)
    import json
    poll = db.query(Poll).options(joinedload(Poll.options)).filter(Poll.id == poll_id).first()
    if not poll or poll.campus_id != current_user.campus_id:
        raise HTTPException(status_code=404, detail="Poll not found")
    chosen = [oid.strip() for oid in option_ids.split(",") if oid.strip()]
    if not chosen and poll.options:
        # default to top-voted option
        counts = dict(db.query(Vote.option_id, func.count(Vote.id)).filter(Vote.poll_id == poll.id).group_by(Vote.option_id).all())
        top = max(poll.options, key=lambda o: counts.get(o.id, 0))
        chosen = [top.id]
    poll.status = "approved"
    poll.approved_menu_note = json.dumps({"note": note, "approved_option_ids": chosen})
    db.add(AuditLog(campus_id=current_user.campus_id, actor_user_id=current_user.id, action="poll.approve_menu", entity_type="poll", entity_id=poll.id, details=note))
    db.commit()
    return {"ok": True, "approved_option_ids": chosen}


@router.patch("/suggestions/{suggestion_id}")
def review_dish_suggestion(
    suggestion_id: str,
    status_value: str,
    admin_note: str = "",
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    _campus_guard(current_user)
    if status_value not in {"pending", "approved", "rejected"}:
        raise HTTPException(status_code=400, detail="Invalid suggestion status")
    s = db.get(DishSuggestion, suggestion_id)
    if not s or s.campus_id != current_user.campus_id:
        raise HTTPException(status_code=404, detail="Suggestion not found")
    s.status = status_value
    if admin_note:
        s.admin_note = admin_note
    db.add(Notification(campus_id=current_user.campus_id, user_id=s.user_id, title="Dish suggestion update", message=f"Your suggestion '{s.dish_name}' was marked {status_value}.", type="poll", link="/polls"))
    db.commit()
    return {"ok": True}


@router.get("/audit-logs")
def audit_logs(current_user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    _campus_guard(current_user)
    logs = db.query(AuditLog).filter(AuditLog.campus_id == current_user.campus_id).order_by(AuditLog.created_at.desc()).limit(200).all()
    return [{"id": l.id, "action": l.action, "entity_type": l.entity_type, "entity_id": l.entity_id, "details": l.details, "actor_user_id": l.actor_user_id, "created_at": iso_utc(l.created_at)} for l in logs]


@router.get("/feedback")
def admin_feedback(status_filter: str | None = None, current_user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    _campus_guard(current_user)
    from app.api.v1.feedback import feedback_to_out
    q = db.query(Feedback).filter(Feedback.campus_id == current_user.campus_id)
    if status_filter:
        q = q.filter(Feedback.status == status_filter)
    rows = q.order_by(Feedback.created_at.desc()).limit(300).all()
    return [feedback_to_out(f, db).model_dump() for f in rows]
