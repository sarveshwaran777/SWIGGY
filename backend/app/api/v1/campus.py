from collections import Counter
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload
from app.api.deps import get_current_user
from app.core.utils import iso_utc
from app.db.session import get_db
from app.models.core import College, Campus, User, Vendor
from app.models.engagement import Feedback, Poll
from app.models.extra import GroupMember, GroupMeta, GroupOrder
from app.models.orders import CampusOrder, MenuItem
from app.schemas.schemas import CampusOut, CollegeOut, MenuItemOut, VendorOut

router = APIRouter()


def _vendor_metrics(db: Session, vendor_ids: list[str]) -> dict[str, dict]:
    if not vendor_ids:
        return {}
    queue_rows = (
        db.query(CampusOrder.vendor_id, func.count(CampusOrder.id))
        .filter(CampusOrder.vendor_id.in_(vendor_ids), CampusOrder.status.in_(["placed", "accepted", "preparing"]))
        .group_by(CampusOrder.vendor_id)
        .all()
    )
    queue_map = {vid: int(c) for vid, c in queue_rows}

    rating_rows = (
        db.query(Feedback.vendor_id, func.avg(Feedback.rating_overall), func.count(Feedback.id))
        .filter(Feedback.vendor_id.in_(vendor_ids))
        .group_by(Feedback.vendor_id)
        .all()
    )
    rating_map = {vid: (round(float(avg), 2) if avg else None, int(cnt)) for vid, avg, cnt in rating_rows}

    price_rows = (
        db.query(MenuItem.vendor_id, func.min(MenuItem.price_paise), func.max(MenuItem.price_paise))
        .filter(MenuItem.vendor_id.in_(vendor_ids), MenuItem.is_available == True)  # noqa: E712
        .group_by(MenuItem.vendor_id)
        .all()
    )
    price_map = {vid: (int(mn) if mn is not None else None, int(mx) if mx is not None else None) for vid, mn, mx in price_rows}

    out: dict[str, dict] = {}
    for vid in vendor_ids:
        q = queue_map.get(vid, 0)
        est = 5 if q == 0 else min(45, q * 4 + 4)
        q_status = "Fast" if est <= 10 else "Moderate" if est <= 20 else "Busy"
        avg_r, rev_c = rating_map.get(vid, (None, 0))
        mn_p, mx_p = price_map.get(vid, (None, None))
        out[vid] = {
            "active_queue": q,
            "est_wait_mins": est,
            "queue_status": q_status,
            "avg_rating": avg_r,
            "review_count": rev_c,
            "min_price_paise": mn_p,
            "max_price_paise": mx_p,
        }
    return out


def _vendor_to_out(v: Vendor, stats: dict) -> VendorOut:
    return VendorOut(
        id=v.id,
        campus_id=v.campus_id,
        name=v.name,
        description=v.description,
        cuisine_type=v.cuisine_type,
        is_approved=v.is_approved,
        is_active=v.is_active,
        opening_time=v.opening_time,
        closing_time=v.closing_time,
        image_url=v.image_url,
        avg_rating=stats.get("avg_rating"),
        review_count=stats.get("review_count", 0),
        min_price_paise=stats.get("min_price_paise"),
        max_price_paise=stats.get("max_price_paise"),
        active_queue=stats.get("active_queue", 0),
        est_wait_mins=stats.get("est_wait_mins", 5),
        queue_status=stats.get("queue_status", "Fast"),
    )


@router.get("/colleges", response_model=list[CollegeOut])
def list_colleges(db: Session = Depends(get_db)):
    return db.query(College).options(joinedload(College.campuses)).order_by(College.name).all()


@router.get("/campuses", response_model=list[CampusOut])
def list_campuses(college_id: str | None = None, db: Session = Depends(get_db)):
    q = db.query(Campus)
    if college_id:
        q = q.filter(Campus.college_id == college_id)
    return q.order_by(Campus.name).all()


@router.get("/campus/home")
def campus_home(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not current_user.campus_id:
        raise HTTPException(status_code=400, detail="User has no campus")
    campus = db.get(Campus, current_user.campus_id)
    college = db.get(College, campus.college_id) if campus else None
    vendors = db.query(Vendor).filter(
        Vendor.campus_id == current_user.campus_id,
        Vendor.is_approved == True,  # noqa: E712
        Vendor.is_active == True,  # noqa: E712
    ).order_by(Vendor.name).all()
    v_ids = [v.id for v in vendors]
    stats_map = _vendor_metrics(db, v_ids)
    vmap = {v.id: v for v in vendors}

    items = (
        db.query(MenuItem)
        .filter(MenuItem.vendor_id.in_(v_ids or ["none"]), MenuItem.is_available == True, MenuItem.stock_qty > 0)  # noqa: E712
        .order_by(MenuItem.price_paise.asc())
        .all()
    )

    todays_menu: dict[str, list[dict]] = {"breakfast": [], "lunch": [], "snacks": [], "dinner": [], "beverage": []}
    slot_alias = {
        "south_indian": "breakfast",
        "biryani": "lunch",
        "north_indian": "lunch",
        "healthy": "lunch",
        "combos": "lunch",
        "chinese": "dinner",
        "fast_food": "snacks",
        "desserts": "snacks",
        "bakery": "snacks",
        "juices": "beverage",
        "shakes": "beverage",
    }
    for it in items:
        raw_cat = (it.category or "snacks").lower()
        cat = raw_cat if raw_cat in todays_menu else slot_alias.get(raw_cat, "snacks")
        v = vmap.get(it.vendor_id)
        todays_menu[cat].append({
            "id": it.id,
            "name": it.name,
            "vendor_id": it.vendor_id,
            "vendor_name": v.name if v else "",
            "price_paise": it.price_paise,
            "is_veg": it.is_veg,
            "image_url": it.image_url,
            "stock_qty": it.stock_qty,
        })

    budget_deals = [
        {
            "id": it.id,
            "name": it.name,
            "vendor_id": it.vendor_id,
            "vendor_name": vmap[it.vendor_id].name if it.vendor_id in vmap else "",
            "category": it.category,
            "price_paise": it.price_paise,
            "is_veg": it.is_veg,
            "image_url": it.image_url,
        }
        for it in items if it.price_paise <= 6000
    ][:6]

    # Active poll preview
    from app.api.v1.polls import poll_to_out
    latest_poll = (
        db.query(Poll)
        .options(joinedload(Poll.options))
        .filter(Poll.campus_id == current_user.campus_id, Poll.status.in_(["open", "approved"]))
        .order_by(Poll.created_at.desc())
        .first()
    )
    active_poll = poll_to_out(latest_poll, db, current_user.id).model_dump() if latest_poll else None

    # Active GroupBite memberships for student
    memberships = db.query(GroupMember).filter(GroupMember.user_id == current_user.id).all()
    grp_ids = [m.group_order_id for m in memberships]
    active_groups = []
    if grp_ids:
        open_groups = (
            db.query(GroupOrder)
            .filter(GroupOrder.id.in_(grp_ids), GroupOrder.status == "open")
            .order_by(GroupOrder.created_at.desc())
            .limit(4)
            .all()
        )
        meta_map = {
            gm.group_order_id: gm
            for gm in db.query(GroupMeta).filter(GroupMeta.group_order_id.in_([g.id for g in open_groups] or ["none"])).all()
        }
        for g in open_groups:
            gm = meta_map.get(g.id)
            cnt = db.query(GroupMember).filter(GroupMember.group_order_id == g.id).count()
            active_groups.append({
                "id": g.id,
                "invite_code": g.invite_code,
                "group_name": gm.group_name if gm else None,
                "vendor_id": g.vendor_id,
                "vendor_name": vmap[g.vendor_id].name if g.vendor_id in vmap else "Campus vendor",
                "member_count": cnt,
                "closes_at": iso_utc(g.closes_at),
            })

    return {
        "campus": {"id": campus.id, "name": campus.name} if campus else None,
        "college": {"id": college.id, "name": college.name} if college else None,
        "vendor_count": len(vendors),
        "featured_vendors": [
            {
                "id": v.id,
                "name": v.name,
                "cuisine_type": v.cuisine_type,
                "image_url": v.image_url,
                "opening_time": v.opening_time,
                "closing_time": v.closing_time,
                **stats_map.get(v.id, {}),
            }
            for v in vendors[:6]
        ],
        "todays_menu": todays_menu,
        "budget_deals": budget_deals,
        "active_poll": active_poll,
        "active_groups": active_groups,
    }


@router.get("/vendors", response_model=list[VendorOut])
def list_vendors(
    search: str | None = None,
    cuisine: str | None = None,
    price_bucket: str | None = None,
    veg_only: bool = False,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not current_user.campus_id:
        return []
    q = db.query(Vendor).filter(Vendor.campus_id == current_user.campus_id, Vendor.is_approved == True, Vendor.is_active == True)  # noqa: E712
    vendors = q.order_by(Vendor.name).all()
    if search:
        term = search.strip().lower()
        matched_vids = {
            row[0]
            for row in db.query(MenuItem.vendor_id)
            .filter(MenuItem.is_available == True, (MenuItem.name.ilike(f"%{term}%") | MenuItem.category.ilike(f"%{term}%")))  # noqa: E712
            .all()
        }
        vendors = [
            v for v in vendors
            if term in (v.name or "").lower() or term in (v.cuisine_type or "").lower() or v.id in matched_vids
        ]
    if cuisine and cuisine.lower() != "all":
        c_term = cuisine.strip().lower()
        c_key = c_term.replace(" ", "_")
        cat_vids = {
            row[0]
            for row in db.query(MenuItem.vendor_id)
            .filter(MenuItem.is_available == True, (MenuItem.category.ilike(f"%{c_key}%") | MenuItem.category.ilike(f"%{c_term}%")))  # noqa: E712
            .all()
        }
        vendors = [v for v in vendors if c_term in (v.cuisine_type or "").lower() or v.id in cat_vids]
    stats_map = _vendor_metrics(db, [v.id for v in vendors])

    if price_bucket or veg_only:
        filtered = []
        for v in vendors:
            m_q = db.query(MenuItem).filter(MenuItem.vendor_id == v.id, MenuItem.is_available == True)  # noqa: E712
            if veg_only:
                m_q = m_q.filter(MenuItem.is_veg == True)  # noqa: E712
            if price_bucket == "under_30":
                m_q = m_q.filter(MenuItem.price_paise <= 3000)
            elif price_bucket == "30_50":
                m_q = m_q.filter(MenuItem.price_paise >= 3000, MenuItem.price_paise <= 5000)
            elif price_bucket == "50_100":
                m_q = m_q.filter(MenuItem.price_paise >= 5000, MenuItem.price_paise <= 10000)
            elif price_bucket == "above_100":
                m_q = m_q.filter(MenuItem.price_paise > 10000)
            if m_q.first():
                filtered.append(v)
        vendors = filtered

    return [_vendor_to_out(v, stats_map.get(v.id, {})) for v in vendors]


@router.get("/vendors/{vendor_id}", response_model=VendorOut)
def get_vendor(vendor_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    v = db.get(Vendor, vendor_id)
    if not v or v.campus_id != current_user.campus_id:
        raise HTTPException(status_code=404, detail="Vendor not found")
    stats_map = _vendor_metrics(db, [v.id])
    return _vendor_to_out(v, stats_map.get(v.id, {}))


@router.get("/vendors/{vendor_id}/reviews")
def get_vendor_reviews(vendor_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    v = db.get(Vendor, vendor_id)
    if not v or v.campus_id != current_user.campus_id:
        raise HTTPException(status_code=404, detail="Vendor not found")
    from app.api.v1.feedback import feedback_to_out
    rows = db.query(Feedback).filter(Feedback.vendor_id == vendor_id).order_by(Feedback.created_at.desc()).limit(25).all()
    out = []
    for f in rows:
        dto = feedback_to_out(f, db)
        out.append({
            "id": dto.id,
            "rating_overall": dto.rating_overall,
            "category": dto.category,
            "comment": dto.comment,
            "vendor_response": dto.vendor_response,
            "created_at": iso_utc(dto.created_at),
            "reviewer": "Anonymous student" if dto.is_anonymous else (dto.student_name or "Student"),
            "items": [{"item_name": i.item_name, "rating": i.rating, "tags": i.tags} for i in dto.items],
        })
    return out


@router.get("/vendors/{vendor_id}/menu", response_model=list[MenuItemOut])
def get_vendor_menu(vendor_id: str, category: str | None = None, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    v = db.get(Vendor, vendor_id)
    if not v or v.campus_id != current_user.campus_id:
        raise HTTPException(status_code=404, detail="Vendor not found")
    q = db.query(MenuItem).filter(MenuItem.vendor_id == vendor_id)
    if category:
        q = q.filter(MenuItem.category == category)
    return q.order_by(MenuItem.category, MenuItem.name).all()


@router.get("/menus/weekly")
def weekly_menu(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not current_user.campus_id:
        return {"days": [], "repetitions": [], "approved_specials": []}
    vendors = db.query(Vendor).filter(Vendor.campus_id == current_user.campus_id, Vendor.is_approved == True, Vendor.is_active == True).all()  # noqa: E712
    items = db.query(MenuItem).filter(MenuItem.vendor_id.in_([v.id for v in vendors] or ["none"]), MenuItem.is_available == True).all()  # noqa: E712
    days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    counts: Counter[str] = Counter()

    def pick(cat, offset):
        meal_map = {
            "breakfast": {"breakfast", "south_indian"},
            "lunch": {"lunch", "biryani", "north_indian", "healthy", "combos"},
            "snacks": {"snacks", "fast_food", "desserts", "bakery"},
            "dinner": {"dinner", "chinese", "biryani", "north_indian"},
        }
        allowed = meal_map.get(cat, {cat})
        cat_items = [i for i in items if (i.category or "").lower() in allowed]
        if not cat_items:
            return []
        cat_items = sorted(cat_items, key=lambda x: x.name)
        rotated = cat_items[offset % len(cat_items):] + cat_items[:offset % len(cat_items)]
        chosen = rotated[:3]
        for i in chosen:
            counts[i.name] += 1
        return [
            {
                "id": i.id,
                "vendor_id": i.vendor_id,
                "name": i.name,
                "vendor_name": next((v.name for v in vendors if v.id == i.vendor_id), ""),
                "price_paise": i.price_paise,
                "is_veg": i.is_veg,
                "allergens": i.allergens,
                "image_url": i.image_url,
            }
            for i in chosen
        ]

    plan = []
    for idx, day in enumerate(days):
        plan.append({
            "day": day,
            "breakfast": pick("breakfast", idx),
            "lunch": pick("lunch", idx),
            "snacks": pick("snacks", idx),
            "dinner": pick("dinner", idx),
        })

    # Pull MenuVote approved specials
    from app.api.v1.polls import parse_approval_meta
    approved_polls = (
        db.query(Poll)
        .options(joinedload(Poll.options))
        .filter(Poll.campus_id == current_user.campus_id, Poll.status == "approved")
        .order_by(Poll.updated_at.desc())
        .limit(5)
        .all()
    )
    specials = []
    for p in approved_polls:
        note, opt_ids = parse_approval_meta(p.approved_menu_note)
        winners = [o.label for o in p.options if o.id in opt_ids] if opt_ids else [o.label for o in p.options[:1]]
        specials.append({"poll_title": p.title, "approved_dishes": winners, "note": note})

    repetitions = [{"name": name, "count": cnt} for name, cnt in counts.most_common(8) if cnt >= 2]
    return {
        "days": plan,
        "repetitions": repetitions,
        "approved_specials": specials,
        "note": "Weekly plan combines current campus menus with MenuVote approved specials.",
    }


@router.get("/budget/recommendations")
def budget_recommendations(
    max_price_paise: int = 15000,
    veg_only: bool = False,
    category: str | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not current_user.campus_id:
        return {"items": [], "combos": [], "max_price_paise": max_price_paise}
    vendors = db.query(Vendor).filter(Vendor.campus_id == current_user.campus_id, Vendor.is_approved == True, Vendor.is_active == True).all()  # noqa: E712
    vendor_ids = [v.id for v in vendors]
    q = db.query(MenuItem).filter(
        MenuItem.vendor_id.in_(vendor_ids or ["none"]),
        MenuItem.is_available == True,  # noqa: E712
        MenuItem.stock_qty > 0,
        MenuItem.price_paise <= max_price_paise,
    )
    if veg_only:
        q = q.filter(MenuItem.is_veg == True)  # noqa: E712
    if category and category != "all":
        q = q.filter(MenuItem.category == category)
    items = q.order_by(MenuItem.price_paise.asc()).limit(40).all()
    vmap = {v.id: v.name for v in vendors}

    # Smart Budget Combo engine: pair a meal/snack with a drink or side from the same vendor within budget
    all_vendor_items = db.query(MenuItem).filter(
        MenuItem.vendor_id.in_(vendor_ids or ["none"]),
        MenuItem.is_available == True,  # noqa: E712
        MenuItem.stock_qty > 0,
    ).all()
    if veg_only:
        all_vendor_items = [x for x in all_vendor_items if x.is_veg]
    by_vendor: dict[str, list[MenuItem]] = {}
    for x in all_vendor_items:
        by_vendor.setdefault(x.vendor_id, []).append(x)

    combos = []
    for vid, v_items in by_vendor.items():
        v_sorted = sorted(v_items, key=lambda x: x.price_paise)
        for i in range(len(v_sorted)):
            for j in range(i + 1, len(v_sorted)):
                a, b = v_sorted[i], v_sorted[j]
                total = a.price_paise + b.price_paise
                if total <= max_price_paise and (a.category != b.category or len(combos) < 2):
                    combos.append({
                        "vendor_id": vid,
                        "vendor_name": vmap.get(vid, ""),
                        "items": [
                            {"id": a.id, "name": a.name, "price_paise": a.price_paise},
                            {"id": b.id, "name": b.name, "price_paise": b.price_paise},
                        ],
                        "total_paise": total,
                        "savings_note": "Base campus prices · Rs 0 platform fee",
                    })
                    if len(combos) >= 6:
                        break
            if len(combos) >= 6:
                break
    combos.sort(key=lambda c: c["total_paise"])

    return {
        "max_price_paise": max_price_paise,
        "items": [
            {
                "id": i.id,
                "vendor_id": i.vendor_id,
                "vendor_name": vmap.get(i.vendor_id),
                "name": i.name,
                "category": i.category,
                "price_paise": i.price_paise,
                "is_veg": i.is_veg,
                "stock_qty": i.stock_qty,
                "image_url": i.image_url,
            }
            for i in items
        ],
        "combos": combos[:6],
        "tip": "Prices shown are exact campus menu prices (Rs 1 = 100 paise) with Rs 0 campus platform fee.",
    }
