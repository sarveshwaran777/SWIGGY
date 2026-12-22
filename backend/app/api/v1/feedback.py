import json
import uuid
from collections import Counter
from pathlib import Path
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload
from app.db.session import get_db
from app.api.deps import get_current_user, require_roles, get_vendor_for_user
from app.core.utils import ensure_utc, iso_utc
from app.models.core import User, Vendor, VendorMember
from app.models.orders import CampusOrder, MenuItem
from app.models.engagement import Feedback, FeedbackItem, FeedbackResponse
from app.models.extra import Notification, AuditLog
from app.schemas.schemas import FeedbackCreate, FeedbackItemOut, FeedbackOut, FeedbackStatusUpdate

router = APIRouter()

UPLOAD_DIR = Path(__file__).resolve().parents[3] / "uploads"
MAX_IMAGE_BYTES = 3 * 1024 * 1024
IMAGE_EXT = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
ELIGIBLE_ORDER_STATUSES = {"completed", "ready"}


@router.post("/feedback/image")
async def upload_feedback_image(file: UploadFile = File(...), current_user: User = Depends(require_roles("student"))):
    if file.content_type not in IMAGE_EXT:
        raise HTTPException(status_code=400, detail="Only JPG, PNG or WEBP images are allowed")
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty file")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=400, detail="Image must be 3 MB or smaller")
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    fname = f"fb_{uuid.uuid4().hex}.{IMAGE_EXT[file.content_type]}"
    (UPLOAD_DIR / fname).write_bytes(data)
    return {"image_url": f"/uploads/{fname}"}


def _split_tags(raw: str | None) -> list[str]:
    if not raw:
        return []
    return [t.strip() for t in raw.split(",") if t.strip()]


def feedback_to_out(f: Feedback, db: Session) -> FeedbackOut:
    vendor_name = None
    if f.vendor_id:
        v = db.get(Vendor, f.vendor_id)
        vendor_name = v.name if v else None

    order = db.get(CampusOrder, f.order_id) if f.order_id else None
    student_name = None
    if not f.is_anonymous and f.user_id:
        u = db.get(User, f.user_id)
        student_name = u.full_name if u else None

    fb_items = db.query(FeedbackItem).filter(FeedbackItem.feedback_id == f.id).all()
    menu_ids = [fi.menu_item_id for fi in fb_items if fi.menu_item_id]
    img_map = (
        {m.id: m.image_url for m in db.query(MenuItem).filter(MenuItem.id.in_(menu_ids)).all()}
        if menu_ids else {}
    )
    resp = db.query(FeedbackResponse).filter(FeedbackResponse.feedback_id == f.id).first()
    extra = {}
    if resp and resp.extra_json:
        try:
            extra = json.loads(resp.extra_json)
        except Exception:
            extra = {}
    reorder_map = extra.get("item_reorder") or {}
    form_answers = extra.get("form_answers") or []

    return FeedbackOut(
        id=f.id,
        campus_id=f.campus_id,
        vendor_id=f.vendor_id,
        user_id=None if f.is_anonymous else f.user_id,
        order_id=f.order_id,
        order_number=order.order_number if order else None,
        order_status=order.status if order else None,
        order_total_paise=order.total_paise if order else None,
        order_created_at=ensure_utc(order.created_at) if order else None,
        is_anonymous=f.is_anonymous,
        category=f.category,
        rating_overall=f.rating_overall,
        rating_taste=f.rating_taste,
        rating_freshness=f.rating_freshness,
        rating_hygiene=f.rating_hygiene,
        rating_quantity=f.rating_quantity,
        rating_price=f.rating_price,
        comment=f.comment,
        image_url=f.image_url,
        status=f.status,
        vendor_response=f.vendor_response,
        admin_note=f.admin_note,
        created_at=ensure_utc(f.created_at),
        vendor_name=vendor_name,
        student_name=student_name,
        pickup_experience=resp.pickup_experience if resp else None,
        order_accuracy=resp.order_accuracy if resp else None,
        would_recommend=resp.would_recommend if resp else None,
        form_answers=form_answers,
        items=[
            FeedbackItemOut(
                id=fi.id,
                order_item_id=fi.order_item_id,
                menu_item_id=fi.menu_item_id,
                item_name=fi.item_name,
                quantity=fi.quantity,
                rating=fi.rating,
                tags=_split_tags(fi.tags),
                would_reorder=reorder_map.get(fi.order_item_id or "") or reorder_map.get(fi.menu_item_id or ""),
                comment=fi.comment,
                image_url=img_map.get(fi.menu_item_id) if fi.menu_item_id else None,
            )
            for fi in fb_items
        ],
    )


@router.get("/feedback/pending-orders")
def pending_feedback_orders(current_user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    """Return the student's completed/ready orders that have not been reviewed yet, with ordered items."""
    from app.api.v1.orders import slot_to_dict
    reviewed_ids = {
        row[0]
        for row in db.query(Feedback.order_id).filter(Feedback.order_id.isnot(None)).all()
    }
    orders = (
        db.query(CampusOrder)
        .options(joinedload(CampusOrder.items), joinedload(CampusOrder.vendor), joinedload(CampusOrder.pickup_slot))
        .filter(
            CampusOrder.student_id == current_user.id,
            CampusOrder.status.in_(list(ELIGIBLE_ORDER_STATUSES)),
        )
        .order_by(CampusOrder.created_at.desc())
        .limit(50)
        .all()
    )
    unreviewed = [o for o in orders if o.id not in reviewed_ids]
    all_menu_ids = list({it.menu_item_id for o in unreviewed for it in o.items})
    menu_map = (
        {m.id: m for m in db.query(MenuItem).filter(MenuItem.id.in_(all_menu_ids)).all()}
        if all_menu_ids else {}
    )
    return [
        {
            "id": o.id,
            "order_number": o.order_number,
            "pickup_token": o.pickup_token,
            "vendor_id": o.vendor_id,
            "vendor_name": o.vendor.name if o.vendor else "Campus vendor",
            "status": o.status,
            "total_paise": o.total_paise,
            "pickup_slot": slot_to_dict(o.pickup_slot),
            "notes": o.notes,
            "created_at": iso_utc(o.created_at),
            "completed_at": iso_utc(o.completed_at),
            "items": [
                {
                    "id": it.id,
                    "menu_item_id": it.menu_item_id,
                    "item_name": it.item_name,
                    "quantity": it.quantity,
                    "unit_price_paise": it.unit_price_paise,
                    "line_total_paise": it.line_total_paise,
                    "image_url": menu_map[it.menu_item_id].image_url if it.menu_item_id in menu_map else None,
                    "category": menu_map[it.menu_item_id].category if it.menu_item_id in menu_map else "snacks",
                    "is_veg": menu_map[it.menu_item_id].is_veg if it.menu_item_id in menu_map else True,
                }
                for it in o.items
            ],
        }
        for o in unreviewed
    ]


@router.get("/feedback/dish-summary")
def dish_feedback_summary(current_user: User = Depends(require_roles("vendor", "admin")), db: Session = Depends(get_db)):
    """Aggregate personalized per-dish ratings & top tags for vendor/admin dashboards."""
    q = db.query(FeedbackItem).join(Feedback, Feedback.id == FeedbackItem.feedback_id).filter(Feedback.campus_id == current_user.campus_id)
    if current_user.role == "vendor":
        vid = get_vendor_for_user(current_user, db)
        q = q.filter(Feedback.vendor_id == vid)
    rows = q.all()
    grouped: dict[str, dict] = {}
    for r in rows:
        key = r.menu_item_id or r.item_name
        entry = grouped.setdefault(key, {
            "menu_item_id": r.menu_item_id,
            "item_name": r.item_name,
            "ratings": [],
            "tags": Counter(),
        })
        entry["ratings"].append(r.rating)
        for t in _split_tags(r.tags):
            entry["tags"][t] += 1

    menu_ids = [v["menu_item_id"] for v in grouped.values() if v["menu_item_id"]]
    img_map = (
        {m.id: m.image_url for m in db.query(MenuItem).filter(MenuItem.id.in_(menu_ids)).all()}
        if menu_ids else {}
    )
    summary = []
    for v in grouped.values():
        ratings = v["ratings"]
        summary.append({
            "menu_item_id": v["menu_item_id"],
            "item_name": v["item_name"],
            "image_url": img_map.get(v["menu_item_id"]) if v["menu_item_id"] else None,
            "avg_rating": round(sum(ratings) / len(ratings), 2),
            "review_count": len(ratings),
            "top_tags": [tag for tag, _ in v["tags"].most_common(4)],
        })
    summary.sort(key=lambda x: (-x["review_count"], -x["avg_rating"]))
    return summary


@router.get("/feedback/order/{order_id}", response_model=FeedbackOut)
def get_order_feedback(order_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    order = db.get(CampusOrder, order_id)
    if not order or order.campus_id != current_user.campus_id:
        raise HTTPException(status_code=404, detail="Order not found")
    if current_user.role == "student" and order.student_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not allowed")
    if current_user.role == "vendor":
        vid = get_vendor_for_user(current_user, db)
        if order.vendor_id != vid:
            raise HTTPException(status_code=403, detail="Not allowed")
    f = db.query(Feedback).filter(Feedback.order_id == order_id).first()
    if not f:
        raise HTTPException(status_code=404, detail="Feedback not found for this order")
    return feedback_to_out(f, db)


@router.post("/feedback", response_model=FeedbackOut)
def create_feedback(payload: FeedbackCreate, current_user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    if not current_user.campus_id:
        raise HTTPException(status_code=400, detail="User has no campus")

    vendor_id = payload.vendor_id
    order: CampusOrder | None = None
    if payload.order_id:
        order = db.query(CampusOrder).options(joinedload(CampusOrder.items)).filter(CampusOrder.id == payload.order_id).first()
        if not order or order.campus_id != current_user.campus_id:
            raise HTTPException(status_code=404, detail="Order not found")
        if order.student_id != current_user.id:
            raise HTTPException(status_code=403, detail="You can only review your own orders")
        if order.status not in ELIGIBLE_ORDER_STATUSES:
            raise HTTPException(status_code=400, detail="You can submit order feedback once your order is ready or completed")
        if db.query(Feedback.id).filter(Feedback.order_id == order.id).first():
            raise HTTPException(status_code=400, detail="Feedback has already been submitted for this order")
        vendor_id = order.vendor_id
    elif vendor_id:
        v = db.get(Vendor, vendor_id)
        if not v or v.campus_id != current_user.campus_id:
            raise HTTPException(status_code=400, detail="Invalid vendor")

    fb = Feedback(
        campus_id=current_user.campus_id,
        vendor_id=vendor_id,
        user_id=None if payload.is_anonymous else current_user.id,
        order_id=order.id if order else None,
        is_anonymous=payload.is_anonymous,
        category=payload.category,
        rating_overall=payload.rating_overall,
        rating_taste=payload.rating_taste,
        rating_freshness=payload.rating_freshness,
        rating_hygiene=payload.rating_hygiene,
        rating_quantity=payload.rating_quantity,
        rating_price=payload.rating_price,
        comment=payload.comment,
        image_url=payload.image_url,
        is_private_followup=payload.is_private_followup,
        status="pending",
    )
    db.add(fb)
    db.flush()

    item_summary_parts: list[str] = []
    item_reorder_map: dict[str, str] = {}
    if order and payload.items:
        by_order_item_id = {it.id: it for it in order.items}
        by_menu_item_id = {it.menu_item_id: it for it in order.items}
        for req_it in payload.items:
            oi = (
                by_order_item_id.get(req_it.order_item_id)
                if req_it.order_item_id
                else by_menu_item_id.get(req_it.menu_item_id) if req_it.menu_item_id else None
            )
            if not oi:
                raise HTTPException(status_code=400, detail="Feedback item does not belong to this order")
            clean_tags = ", ".join(dict.fromkeys(t.strip() for t in req_it.tags if t.strip()))[:300]
            db.add(FeedbackItem(
                feedback_id=fb.id,
                order_item_id=oi.id,
                menu_item_id=oi.menu_item_id,
                item_name=oi.item_name,
                quantity=oi.quantity,
                rating=req_it.rating,
                tags=clean_tags or None,
                comment=(req_it.comment or "").strip() or None,
            ))
            if req_it.would_reorder:
                item_reorder_map[oi.id] = req_it.would_reorder.strip()
            item_summary_parts.append(f"{oi.item_name} ({req_it.rating}★)")

    if any([payload.pickup_experience, payload.order_accuracy, payload.would_recommend, payload.form_answers, item_reorder_map]):
        db.add(FeedbackResponse(
            feedback_id=fb.id,
            pickup_experience=(payload.pickup_experience or "").strip() or None,
            order_accuracy=(payload.order_accuracy or "").strip() or None,
            would_recommend=(payload.would_recommend or "").strip() or None,
            extra_json=json.dumps({
                "item_reorder": item_reorder_map,
                "form_answers": payload.form_answers[:30],
            }),
        ))

    db.add(AuditLog(
        campus_id=current_user.campus_id,
        actor_user_id=current_user.id,
        action="feedback.create",
        entity_type="feedback",
        entity_id=fb.id,
        details=f"anonymous={payload.is_anonymous} order_id={order.id if order else None} items={len(item_summary_parts)}",
    ))

    if vendor_id:
        if order:
            order_ref = order.order_number or order.pickup_token
            items_txt = ", ".join(item_summary_parts[:3]) if item_summary_parts else ", ".join(f"{it.quantity}x {it.item_name}" for it in order.items[:3])
            notif_msg = f"{payload.rating_overall}★ review on order {order_ref} ({items_txt})."
        else:
            notif_msg = f"A student submitted {payload.rating_overall}★ {payload.category} feedback."
        for mem in db.query(VendorMember).filter(VendorMember.vendor_id == vendor_id).all():
            db.add(Notification(
                campus_id=current_user.campus_id,
                user_id=mem.user_id,
                title="New feedback received",
                message=notif_msg,
                type="feedback",
                link="/vendor/feedback",
            ))

    db.commit()
    db.refresh(fb)
    return feedback_to_out(fb, db)


@router.get("/feedback/mine", response_model=list[FeedbackOut])
def my_feedback(current_user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    my_order_ids = [
        row[0]
        for row in db.query(CampusOrder.id).filter(CampusOrder.student_id == current_user.id).all()
    ]
    cond = Feedback.user_id == current_user.id
    if my_order_ids:
        cond = or_(cond, Feedback.order_id.in_(my_order_ids))
    rows = db.query(Feedback).filter(cond).order_by(Feedback.created_at.desc()).all()
    return [feedback_to_out(f, db) for f in rows]


@router.get("/feedback/{feedback_id}", response_model=FeedbackOut)
def get_feedback(feedback_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    f = db.get(Feedback, feedback_id)
    if not f or f.campus_id != current_user.campus_id:
        raise HTTPException(status_code=404, detail="Feedback not found")
    if current_user.role == "student":
        owns_order = False
        if f.order_id:
            o = db.get(CampusOrder, f.order_id)
            owns_order = bool(o and o.student_id == current_user.id)
        if f.user_id != current_user.id and not owns_order:
            raise HTTPException(status_code=403, detail="Not allowed")
    if current_user.role == "vendor":
        vid = get_vendor_for_user(current_user, db)
        if f.vendor_id != vid:
            raise HTTPException(status_code=403, detail="Not allowed")
    return feedback_to_out(f, db)


@router.get("/feedback", response_model=list[FeedbackOut])
def list_feedback(status_filter: str | None = None, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    q = db.query(Feedback).filter(Feedback.campus_id == current_user.campus_id)
    if current_user.role == "vendor":
        vid = get_vendor_for_user(current_user, db)
        q = q.filter(Feedback.vendor_id == vid)
    elif current_user.role == "student":
        my_order_ids = [r[0] for r in db.query(CampusOrder.id).filter(CampusOrder.student_id == current_user.id).all()]
        q = q.filter(or_(Feedback.user_id == current_user.id, Feedback.order_id.in_(my_order_ids)) if my_order_ids else Feedback.user_id == current_user.id)
    if status_filter:
        q = q.filter(Feedback.status == status_filter)
    rows = q.order_by(Feedback.created_at.desc()).limit(200).all()
    return [feedback_to_out(f, db) for f in rows]


@router.patch("/feedback/{feedback_id}/status", response_model=FeedbackOut)
def update_feedback_status(feedback_id: str, payload: FeedbackStatusUpdate, current_user: User = Depends(require_roles("vendor", "admin")), db: Session = Depends(get_db)):
    f = db.get(Feedback, feedback_id)
    if not f or f.campus_id != current_user.campus_id:
        raise HTTPException(status_code=404, detail="Feedback not found")
    if current_user.role == "vendor":
        vid = get_vendor_for_user(current_user, db)
        if f.vendor_id != vid:
            raise HTTPException(status_code=403, detail="Not allowed")
        f.vendor_response = payload.vendor_response if payload.vendor_response is not None else f.vendor_response
        if payload.status in {"reviewed", "resolved"}:
            f.status = payload.status
    else:
        f.status = payload.status
        if payload.vendor_response is not None:
            f.vendor_response = payload.vendor_response
        if payload.admin_note is not None:
            f.admin_note = payload.admin_note
    db.add(AuditLog(campus_id=current_user.campus_id, actor_user_id=current_user.id, action="feedback.update", entity_type="feedback", entity_id=f.id, details=f"status={f.status}"))

    recipient_id = f.user_id
    if not recipient_id and f.order_id:
        order = db.get(CampusOrder, f.order_id)
        if order:
            recipient_id = order.student_id
    if recipient_id:
        db.add(Notification(
            campus_id=f.campus_id,
            user_id=recipient_id,
            title="Feedback updated",
            message=f"Your feedback status is now {f.status}.",
            type="feedback",
            link=f"/orders/{f.order_id}" if f.order_id else "/feedback",
        ))
    db.commit()
    db.refresh(f)
    return feedback_to_out(f, db)
