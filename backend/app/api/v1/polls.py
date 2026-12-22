import json
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func
from app.db.session import get_db
from app.api.deps import get_current_user, require_roles
from app.core.utils import ensure_utc
from app.models.core import User
from app.models.engagement import DishSuggestion, Poll, PollOption, Vote
from app.models.extra import AuditLog
from app.schemas.schemas import DishSuggestionCreate, DishSuggestionOut, PollCreate, PollOut, PollOptionOut, VoteRequest

router = APIRouter()


def parse_approval_meta(raw: str | None) -> tuple[str | None, list[str]]:
    if not raw:
        return None, []
    try:
        data = json.loads(raw)
        if isinstance(data, dict):
            return data.get("note"), list(data.get("approved_option_ids") or [])
    except Exception:
        pass
    return raw, []


def poll_to_out(poll: Poll, db: Session, current_user_id: str | None = None) -> PollOut:
    counts = dict(db.query(Vote.option_id, func.count(Vote.id)).filter(Vote.poll_id == poll.id).group_by(Vote.option_id).all())
    my_votes = []
    if current_user_id:
        my_votes = [v.option_id for v in db.query(Vote).filter(Vote.poll_id == poll.id, Vote.user_id == current_user_id).all()]
    options = [PollOptionOut(id=o.id, label=o.label, description=o.description, image_url=o.image_url, vote_count=int(counts.get(o.id, 0))) for o in poll.options]
    note, approved_ids = parse_approval_meta(poll.approved_menu_note)
    return PollOut(
        id=poll.id, campus_id=poll.campus_id, title=poll.title, description=poll.description, status=poll.status,
        is_multiple_choice=poll.is_multiple_choice, max_choices=poll.max_choices, closes_at=ensure_utc(poll.closes_at),
        created_at=ensure_utc(poll.created_at), options=options, my_votes=my_votes,
        approved_menu_note=note, approved_option_ids=approved_ids,
    )


@router.get("/polls/active", response_model=list[PollOut])
def active_polls(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    q = db.query(Poll).options(joinedload(Poll.options)).filter(Poll.campus_id == current_user.campus_id, Poll.status.in_(["open", "closed", "approved"]))
    polls = q.order_by(Poll.created_at.desc()).all()
    now = datetime.now(timezone.utc)
    changed = False
    for p in polls:
        if p.status == "open" and p.closes_at and p.closes_at.replace(tzinfo=timezone.utc) <= now:
            p.status = "closed"
            changed = True
    if changed:
        db.commit()
    return [poll_to_out(p, db, current_user.id) for p in polls]


@router.get("/polls/suggestions", response_model=list[DishSuggestionOut])
def list_suggestions(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(DishSuggestion)
        .filter(DishSuggestion.campus_id == current_user.campus_id)
        .order_by(DishSuggestion.created_at.desc())
        .limit(100)
        .all()
    )
    uid_list = list({r.user_id for r in rows})
    umap = {u.id: u.full_name for u in db.query(User).filter(User.id.in_(uid_list or ["none"])).all()}
    return [
        DishSuggestionOut(
            id=r.id,
            dish_name=r.dish_name,
            meal_category=r.meal_category,
            is_veg=r.is_veg,
            reason=r.reason,
            status=r.status,
            admin_note=r.admin_note,
            student_name=umap.get(r.user_id),
            created_at=ensure_utc(r.created_at),
        )
        for r in rows
    ]


@router.post("/polls/suggestions", response_model=DishSuggestionOut)
def suggest_dish(payload: DishSuggestionCreate, current_user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    if not current_user.campus_id:
        raise HTTPException(status_code=400, detail="User has no campus")
    s = DishSuggestion(
        campus_id=current_user.campus_id,
        user_id=current_user.id,
        dish_name=payload.dish_name.strip(),
        meal_category=payload.meal_category,
        is_veg=payload.is_veg,
        reason=(payload.reason or "").strip() or None,
        status="pending",
    )
    db.add(s)
    db.flush()
    db.add(AuditLog(campus_id=current_user.campus_id, actor_user_id=current_user.id, action="poll.suggest_dish", entity_type="dish_suggestion", entity_id=s.id))
    db.commit()
    db.refresh(s)
    return DishSuggestionOut(
        id=s.id, dish_name=s.dish_name, meal_category=s.meal_category, is_veg=s.is_veg,
        reason=s.reason, status=s.status, admin_note=s.admin_note,
        student_name=current_user.full_name, created_at=ensure_utc(s.created_at),
    )


@router.get("/polls/{poll_id}/results", response_model=PollOut)
def poll_results(poll_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    poll = db.query(Poll).options(joinedload(Poll.options)).filter(Poll.id == poll_id, Poll.campus_id == current_user.campus_id).first()
    if not poll:
        raise HTTPException(status_code=404, detail="Poll not found")
    return poll_to_out(poll, db, current_user.id)


@router.post("/polls/{poll_id}/vote", response_model=PollOut)
def vote(poll_id: str, payload: VoteRequest, current_user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    poll = db.query(Poll).options(joinedload(Poll.options)).filter(Poll.id == poll_id, Poll.campus_id == current_user.campus_id).first()
    if not poll:
        raise HTTPException(status_code=404, detail="Poll not found")
    if poll.status != "open":
        raise HTTPException(status_code=400, detail="Poll is not open")
    now = datetime.now(timezone.utc)
    if poll.closes_at and poll.closes_at.replace(tzinfo=timezone.utc) <= now:
        poll.status = "closed"
        db.commit()
        raise HTTPException(status_code=400, detail="Poll has closed")
    option_ids = list(dict.fromkeys(payload.option_ids))
    if not option_ids:
        raise HTTPException(status_code=400, detail="Select at least one option")
    valid_option_ids = {o.id for o in poll.options}
    if any(oid not in valid_option_ids for oid in option_ids):
        raise HTTPException(status_code=400, detail="Invalid option")
    if not poll.is_multiple_choice and len(option_ids) != 1:
        raise HTTPException(status_code=400, detail="This poll allows a single choice")
    if poll.is_multiple_choice and len(option_ids) > max(1, poll.max_choices):
        raise HTTPException(status_code=400, detail=f"Select up to {poll.max_choices} options")

    existing = db.query(Vote).filter(Vote.poll_id == poll.id, Vote.user_id == current_user.id).all()
    if existing and not poll.is_multiple_choice:
        raise HTTPException(status_code=400, detail="You have already voted")
    if existing and poll.is_multiple_choice:
        for v in existing:
            db.delete(v)
        db.flush()

    for oid in option_ids:
        db.add(Vote(poll_id=poll.id, option_id=oid, user_id=current_user.id))
    db.add(AuditLog(campus_id=current_user.campus_id, actor_user_id=current_user.id, action="poll.vote", entity_type="poll", entity_id=poll.id))
    db.commit()
    db.refresh(poll)
    return poll_to_out(poll, db, current_user.id)
