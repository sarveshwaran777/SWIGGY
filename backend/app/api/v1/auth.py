import json
import secrets
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.utils import ensure_utc
from app.db.session import get_db
from app.models.core import User, Vendor, VendorMember, Campus, StudentProfile, LoginOTP
from app.models.extra import AuditLog
from app.schemas.schemas import (
    UserCreate, UserLogin, UserOut, TokenPair, TokenRefreshRequest,
    OTPRequest, OTPVerifyRequest, ProfileUpdate,
)
from app.core.security import get_password_hash, verify_password, create_access_token, create_refresh_token, decode_token
from app.api.deps import get_current_user

router = APIRouter()

DEFAULT_NOTIF_PREFS = {
    "order_alerts": True,
    "menu_updates": True,
    "poll_reminders": True,
    "feedback_updates": True,
}


def _find_user_by_identifier(db: Session, identifier: str, campus_id: str | None = None) -> User | None:
    ident = (identifier or "").strip()
    if not ident:
        return None
    u = db.query(User).filter(User.email == ident.lower()).first()
    if u:
        if campus_id and u.campus_id and u.campus_id != campus_id:
            return None
        return u
    # Lookup by student_id_code
    q = db.query(StudentProfile).join(User, User.id == StudentProfile.user_id).filter(
        StudentProfile.student_id_code.ilike(ident)
    )
    if campus_id:
        q = q.filter(User.campus_id == campus_id)
    prof = q.first()
    return db.get(User, prof.user_id) if prof else None


def user_to_out(user: User, db: Session) -> UserOut:
    vendor_id = None
    if user.role == "vendor":
        m = db.query(VendorMember).filter(VendorMember.user_id == user.id).first()
        vendor_id = m.vendor_id if m else None
    prof = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
    notif_prefs = dict(DEFAULT_NOTIF_PREFS)
    if prof and prof.notif_prefs_json:
        try:
            notif_prefs.update(json.loads(prof.notif_prefs_json))
        except Exception:
            pass
    return UserOut(
        id=user.id, email=user.email, full_name=user.full_name, role=user.role,
        campus_id=user.campus_id, phone=user.phone, institute_name=user.institute_name,
        is_active=user.is_active, vendor_id=vendor_id,
        student_id_code=prof.student_id_code if prof else None,
        department=prof.department if prof else None,
        year_of_study=prof.year_of_study if prof else None,
        dietary_pref=prof.dietary_pref if prof else "all",
        allergies=prof.allergies if prof else None,
        preferred_cuisines=prof.preferred_cuisines if prof else None,
        notif_prefs=notif_prefs,
    )


@router.post("/register", response_model=UserOut)
def register(payload: UserCreate, db: Session = Depends(get_db)):
    if db.query(User).filter(User.email == payload.email.lower()).first():
        raise HTTPException(status_code=400, detail="Email already registered")
    if payload.role in ("student", "admin") and not payload.campus_id:
        raise HTTPException(status_code=400, detail="campus_id is required for students and admins")
    if payload.role == "student":
        if not (payload.phone or "").strip():
            raise HTTPException(status_code=400, detail="Phone number is required for student accounts")
        if not (payload.institute_name or "").strip():
            raise HTTPException(status_code=400, detail="Institute name is required for student accounts")
    if payload.campus_id:
        campus = db.get(Campus, payload.campus_id)
        if not campus:
            raise HTTPException(status_code=400, detail="Invalid campus_id")

    sid_clean = (payload.student_id_code or "").strip().upper() or None
    if sid_clean and payload.campus_id:
        dup_sid = (
            db.query(StudentProfile)
            .join(User, User.id == StudentProfile.user_id)
            .filter(User.campus_id == payload.campus_id, StudentProfile.student_id_code == sid_clean)
            .first()
        )
        if dup_sid:
            raise HTTPException(status_code=400, detail="Student ID is already registered on this campus")

    user = User(
        email=payload.email.lower().strip(),
        full_name=payload.full_name.strip(),
        hashed_password=get_password_hash(payload.password),
        role=payload.role,
        campus_id=payload.campus_id,
        phone=payload.phone,
        institute_name=(payload.institute_name or "").strip() or None,
    )
    db.add(user)
    db.flush()

    if payload.role == "student":
        db.add(StudentProfile(
            user_id=user.id,
            student_id_code=sid_clean,
            department=(payload.department or "").strip() or None,
            year_of_study=(payload.year_of_study or "").strip() or None,
            dietary_pref="all",
            notif_prefs_json=json.dumps(DEFAULT_NOTIF_PREFS),
        ))

    if payload.role == "vendor":
        if not payload.campus_id:
            db.rollback()
            raise HTTPException(status_code=400, detail="campus_id is required for vendors")
        if not payload.vendor_name:
            db.rollback()
            raise HTTPException(status_code=400, detail="vendor_name is required for vendor registration")
        vendor = Vendor(campus_id=payload.campus_id, name=payload.vendor_name.strip(), is_approved=False, is_active=True)
        db.add(vendor)
        db.flush()
        db.add(VendorMember(vendor_id=vendor.id, user_id=user.id, role="owner"))

    db.add(AuditLog(campus_id=user.campus_id, actor_user_id=user.id, action="user.register", entity_type="user", entity_id=user.id, details=f"role={user.role}"))
    db.commit()
    db.refresh(user)
    return user_to_out(user, db)


@router.post("/login", response_model=TokenPair)
def login(payload: UserLogin, db: Session = Depends(get_db)):
    ident = payload.identifier or payload.email or ""
    user = _find_user_by_identifier(db, ident, payload.campus_id)
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect credentials or campus")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is inactive")
    extra = {"role": user.role, "campus_id": user.campus_id}
    return TokenPair(access_token=create_access_token(user.id, extra), refresh_token=create_refresh_token(user.id, extra))


@router.post("/otp/request")
def request_otp(payload: OTPRequest, db: Session = Depends(get_db)):
    user = _find_user_by_identifier(db, payload.identifier, payload.campus_id)
    if not user or not user.is_active:
        raise HTTPException(status_code=404, detail="No active CampusPass account found for that email or Student ID")
    code = f"{secrets.randbelow(900000) + 100000}"
    db.add(LoginOTP(
        user_id=user.id,
        identifier=payload.identifier.strip(),
        otp_code=code,
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
        used=False,
    ))
    db.add(AuditLog(campus_id=user.campus_id, actor_user_id=user.id, action="auth.otp_request", entity_type="user", entity_id=user.id))
    db.commit()
    return {
        "ok": True,
        "message": f"One-time code generated for {user.email}. Valid for 10 minutes.",
        "dev_otp": code if settings.debug else None,
    }


@router.post("/otp/verify", response_model=TokenPair)
def verify_otp(payload: OTPVerifyRequest, db: Session = Depends(get_db)):
    user = _find_user_by_identifier(db, payload.identifier, payload.campus_id)
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="Invalid account")
    rec = (
        db.query(LoginOTP)
        .filter(LoginOTP.user_id == user.id, LoginOTP.used == False)  # noqa: E712
        .order_by(LoginOTP.created_at.desc())
        .first()
    )
    now = datetime.now(timezone.utc)
    if not rec or rec.otp_code != payload.otp.strip() or (ensure_utc(rec.expires_at) or now) < now:
        raise HTTPException(status_code=401, detail="Invalid or expired OTP")
    rec.used = True
    db.add(AuditLog(campus_id=user.campus_id, actor_user_id=user.id, action="auth.otp_verify", entity_type="user", entity_id=user.id))
    db.commit()
    extra = {"role": user.role, "campus_id": user.campus_id}
    return TokenPair(access_token=create_access_token(user.id, extra), refresh_token=create_refresh_token(user.id, extra))


@router.post("/refresh", response_model=TokenPair)
def refresh(payload: TokenRefreshRequest, db: Session = Depends(get_db)):
    try:
        data = decode_token(payload.refresh_token)
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid refresh token")
    if data.get("type") != "refresh":
        raise HTTPException(status_code=401, detail="Invalid token type")
    user = db.get(User, data.get("sub"))
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User not found or inactive")
    extra = {"role": user.role, "campus_id": user.campus_id}
    return TokenPair(access_token=create_access_token(user.id, extra), refresh_token=create_refresh_token(user.id, extra))


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return user_to_out(current_user, db)


@router.patch("/profile", response_model=UserOut)
def update_profile(payload: ProfileUpdate, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        current_user.phone = payload.phone.strip() or None
    if payload.institute_name is not None:
        current_user.institute_name = payload.institute_name.strip() or None

    prof = db.query(StudentProfile).filter(StudentProfile.user_id == current_user.id).first()
    if not prof:
        prof = StudentProfile(user_id=current_user.id, dietary_pref="all", notif_prefs_json=json.dumps(DEFAULT_NOTIF_PREFS))
        db.add(prof)
        db.flush()

    if payload.student_id_code is not None:
        sid = payload.student_id_code.strip().upper() or None
        if sid and current_user.campus_id:
            dup = (
                db.query(StudentProfile)
                .join(User, User.id == StudentProfile.user_id)
                .filter(User.campus_id == current_user.campus_id, StudentProfile.student_id_code == sid, StudentProfile.user_id != current_user.id)
                .first()
            )
            if dup:
                raise HTTPException(status_code=400, detail="Student ID already claimed by another account")
        prof.student_id_code = sid
    if payload.department is not None:
        prof.department = payload.department.strip() or None
    if payload.year_of_study is not None:
        prof.year_of_study = payload.year_of_study.strip() or None
    if payload.dietary_pref is not None:
        prof.dietary_pref = payload.dietary_pref
    if payload.allergies is not None:
        prof.allergies = payload.allergies.strip() or None
    if payload.preferred_cuisines is not None:
        prof.preferred_cuisines = payload.preferred_cuisines.strip() or None
    if payload.notif_prefs is not None:
        cur = dict(DEFAULT_NOTIF_PREFS)
        if prof.notif_prefs_json:
            try:
                cur.update(json.loads(prof.notif_prefs_json))
            except Exception:
                pass
        for k, v in payload.notif_prefs.items():
            if k in DEFAULT_NOTIF_PREFS:
                cur[k] = bool(v)
        prof.notif_prefs_json = json.dumps(cur)

    db.add(AuditLog(campus_id=current_user.campus_id, actor_user_id=current_user.id, action="profile.update", entity_type="user", entity_id=current_user.id))
    db.commit()
    db.refresh(current_user)
    return user_to_out(current_user, db)


@router.post("/logout")
def logout():
    return {"ok": True}
