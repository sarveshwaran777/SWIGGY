from sqlalchemy import String, Boolean, ForeignKey, Integer, Text, DateTime
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.session import Base
from app.models.base import TimestampMixin, uuid_str


class GroupOrder(Base, TimestampMixin):
    __tablename__ = "group_orders"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    campus_id: Mapped[str] = mapped_column(String(36), ForeignKey("campuses.id"), nullable=False, index=True)
    vendor_id: Mapped[str] = mapped_column(String(36), ForeignKey("vendors.id"), nullable=False, index=True)
    leader_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    invite_code: Mapped[str] = mapped_column(String(12), unique=True, index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="open")  # open,closed,checked_out,cancelled
    closes_at: Mapped[DateTime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    vendor = relationship("Vendor")
    leader = relationship("User")
    members = relationship("GroupMember", back_populates="group_order", cascade="all, delete-orphan")
    items = relationship("GroupOrderItem", back_populates="group_order", cascade="all, delete-orphan")


class GroupMember(Base, TimestampMixin):
    __tablename__ = "group_members"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    group_order_id: Mapped[str] = mapped_column(String(36), ForeignKey("group_orders.id"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    role: Mapped[str] = mapped_column(String(20), default="member")  # leader,member

    group_order = relationship("GroupOrder", back_populates="members")
    user = relationship("User")


class GroupOrderItem(Base, TimestampMixin):
    __tablename__ = "group_order_items"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    group_order_id: Mapped[str] = mapped_column(String(36), ForeignKey("group_orders.id"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    menu_item_id: Mapped[str] = mapped_column(String(36), ForeignKey("menu_items.id"), nullable=False)
    item_name: Mapped[str] = mapped_column(String(200), nullable=False)
    unit_price_paise: Mapped[int] = mapped_column(Integer, nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)

    group_order = relationship("GroupOrder", back_populates="items")
    user = relationship("User")
    menu_item = relationship("MenuItem")


class GroupMeta(Base, TimestampMixin):
    __tablename__ = "group_meta"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    group_order_id: Mapped[str] = mapped_column(String(36), ForeignKey("group_orders.id"), nullable=False, unique=True, index=True)
    group_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    pickup_slot_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("pickup_slots.id"), nullable=True)


class Notification(Base, TimestampMixin):
    __tablename__ = "notifications"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    campus_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("campuses.id"), nullable=True, index=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    type: Mapped[str] = mapped_column(String(50), default="info")
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    link: Mapped[str | None] = mapped_column(String(500), nullable=True)


class AuditLog(Base, TimestampMixin):
    __tablename__ = "audit_logs"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    campus_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("campuses.id"), nullable=True, index=True)
    actor_user_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("users.id"), nullable=True, index=True)
    action: Mapped[str] = mapped_column(String(100), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(100), nullable=False)
    entity_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    details: Mapped[str | None] = mapped_column(Text, nullable=True)


class SwiggyConnection(Base, TimestampMixin):
    __tablename__ = "swiggy_connections"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, unique=True, index=True)
    provider: Mapped[str] = mapped_column(String(30), default="swiggy")
    status: Mapped[str] = mapped_column(String(30), default="disconnected")  # disconnected,connected,expired
    access_token_encrypted: Mapped[str | None] = mapped_column(Text, nullable=True)
    refresh_token_encrypted: Mapped[str | None] = mapped_column(Text, nullable=True)
    expires_at: Mapped[DateTime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    scopes: Mapped[str | None] = mapped_column(String(500), nullable=True)


class SwiggyOrderRecord(Base, TimestampMixin):
    __tablename__ = "swiggy_orders"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    external_order_id: Mapped[str | None] = mapped_column(String(100), nullable=True, index=True)
    restaurant_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    status: Mapped[str] = mapped_column(String(50), default="unknown")
    total_paise: Mapped[int | None] = mapped_column(Integer, nullable=True)
    raw_payload: Mapped[str | None] = mapped_column(Text, nullable=True)
