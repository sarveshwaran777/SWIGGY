from datetime import datetime
from sqlalchemy import String, Boolean, ForeignKey, Text, Integer, DateTime
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.session import Base
from app.models.base import TimestampMixin, uuid_str


class College(Base, TimestampMixin):
    __tablename__ = "colleges"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    name: Mapped[str] = mapped_column(String(200), unique=True, nullable=False)
    code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    city: Mapped[str] = mapped_column(String(100), nullable=True)

    campuses = relationship("Campus", back_populates="college", cascade="all, delete-orphan")


class Campus(Base, TimestampMixin):
    __tablename__ = "campuses"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    college_id: Mapped[str] = mapped_column(String(36), ForeignKey("colleges.id"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    address: Mapped[str] = mapped_column(Text, nullable=True)
    timezone: Mapped[str] = mapped_column(String(64), default="Asia/Kolkata")

    college = relationship("College", back_populates="campuses")
    users = relationship("User", back_populates="campus")
    vendors = relationship("Vendor", back_populates="campus")


class User(Base, TimestampMixin):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    campus_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("campuses.id"), nullable=True, index=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False, index=True)  # student, vendor, admin
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    institute_name: Mapped[str | None] = mapped_column(String(200), nullable=True)

    campus = relationship("Campus", back_populates="users")
    vendor_profile = relationship("VendorMember", back_populates="user", uselist=False)


class Vendor(Base, TimestampMixin):
    __tablename__ = "vendors"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    campus_id: Mapped[str] = mapped_column(String(36), ForeignKey("campuses.id"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    cuisine_type: Mapped[str | None] = mapped_column(String(100), nullable=True)
    is_approved: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    opening_time: Mapped[str | None] = mapped_column(String(10), nullable=True)  # HH:MM
    closing_time: Mapped[str | None] = mapped_column(String(10), nullable=True)
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)

    campus = relationship("Campus", back_populates="vendors")
    members = relationship("VendorMember", back_populates="vendor", cascade="all, delete-orphan")
    menu_items = relationship("MenuItem", back_populates="vendor", cascade="all, delete-orphan")


class VendorMember(Base, TimestampMixin):
    __tablename__ = "vendor_members"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    vendor_id: Mapped[str] = mapped_column(String(36), ForeignKey("vendors.id"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, unique=True, index=True)
    role: Mapped[str] = mapped_column(String(30), default="owner")  # owner, staff

    vendor = relationship("Vendor", back_populates="members")
    user = relationship("User", back_populates="vendor_profile")


class StudentProfile(Base, TimestampMixin):
    __tablename__ = "student_profiles"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, unique=True, index=True)
    student_id_code: Mapped[str | None] = mapped_column(String(60), nullable=True, index=True)
    department: Mapped[str | None] = mapped_column(String(120), nullable=True)
    year_of_study: Mapped[str | None] = mapped_column(String(40), nullable=True)
    dietary_pref: Mapped[str] = mapped_column(String(30), default="all", nullable=False)  # all, veg, non_veg
    allergies: Mapped[str | None] = mapped_column(String(255), nullable=True)
    preferred_cuisines: Mapped[str | None] = mapped_column(String(255), nullable=True)
    notif_prefs_json: Mapped[str | None] = mapped_column(Text, nullable=True)

    user = relationship("User")


class LoginOTP(Base, TimestampMixin):
    __tablename__ = "login_otps"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    identifier: Mapped[str] = mapped_column(String(255), nullable=False)
    otp_code: Mapped[str] = mapped_column(String(10), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
