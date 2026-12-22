from datetime import datetime
from sqlalchemy import String, Boolean, ForeignKey, Integer, Text, Date, Time, DateTime, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.session import Base
from app.models.base import TimestampMixin, uuid_str


class MenuItem(Base, TimestampMixin):
    __tablename__ = "menu_items"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    vendor_id: Mapped[str] = mapped_column(String(36), ForeignKey("vendors.id"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    category: Mapped[str] = mapped_column(String(50), nullable=False, default="snacks")  # breakfast,lunch,snacks,dinner,beverage
    price_paise: Mapped[int] = mapped_column(Integer, nullable=False)
    is_veg: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_available: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    stock_qty: Mapped[int] = mapped_column(Integer, default=100, nullable=False)
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    allergens: Mapped[str | None] = mapped_column(String(255), nullable=True)

    vendor = relationship("Vendor", back_populates="menu_items")


class PickupSlot(Base, TimestampMixin):
    __tablename__ = "pickup_slots"
    __table_args__ = (UniqueConstraint("vendor_id", "slot_date", "start_time", name="uq_vendor_slot"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    vendor_id: Mapped[str] = mapped_column(String(36), ForeignKey("vendors.id"), nullable=False, index=True)
    slot_date: Mapped[Date] = mapped_column(Date, nullable=False, index=True)
    start_time: Mapped[Time] = mapped_column(Time, nullable=False)
    end_time: Mapped[Time] = mapped_column(Time, nullable=False)
    capacity: Mapped[int] = mapped_column(Integer, nullable=False, default=20)
    booked_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    vendor = relationship("Vendor")


class CampusOrder(Base, TimestampMixin):
    __tablename__ = "campus_orders"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    campus_id: Mapped[str] = mapped_column(String(36), ForeignKey("campuses.id"), nullable=False, index=True)
    vendor_id: Mapped[str] = mapped_column(String(36), ForeignKey("vendors.id"), nullable=False, index=True)
    student_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    pickup_slot_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("pickup_slots.id"), nullable=True)
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="placed", index=True)
    total_paise: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    pickup_token: Mapped[str] = mapped_column(String(12), nullable=False, unique=True, index=True)
    order_number: Mapped[str | None] = mapped_column(String(30), unique=True, index=True, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    group_order_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("group_orders.id"), nullable=True)
    payment_method: Mapped[str] = mapped_column(String(30), default="pay_at_pickup")
    payment_status: Mapped[str] = mapped_column(String(30), default="pending")
    cancellation_fee_paise: Mapped[int] = mapped_column(Integer, default=0)
    cancelled_by: Mapped[str | None] = mapped_column(String(30), nullable=True)
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    preparing_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ready_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    vendor = relationship("Vendor")
    student = relationship("User")
    pickup_slot = relationship("PickupSlot")
    items = relationship("CampusOrderItem", back_populates="order", cascade="all, delete-orphan")


class CampusOrderItem(Base, TimestampMixin):
    __tablename__ = "campus_order_items"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    order_id: Mapped[str] = mapped_column(String(36), ForeignKey("campus_orders.id"), nullable=False, index=True)
    menu_item_id: Mapped[str] = mapped_column(String(36), ForeignKey("menu_items.id"), nullable=False)
    item_name: Mapped[str] = mapped_column(String(200), nullable=False)
    unit_price_paise: Mapped[int] = mapped_column(Integer, nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    line_total_paise: Mapped[int] = mapped_column(Integer, nullable=False)

    order = relationship("CampusOrder", back_populates="items")
    menu_item = relationship("MenuItem")
