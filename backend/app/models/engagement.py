from sqlalchemy import String, Boolean, ForeignKey, Integer, Text, DateTime, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.session import Base
from app.models.base import TimestampMixin, uuid_str


class Poll(Base, TimestampMixin):
    __tablename__ = "polls"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    campus_id: Mapped[str] = mapped_column(String(36), ForeignKey("campuses.id"), nullable=False, index=True)
    created_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="draft")  # draft,open,closed,approved
    is_multiple_choice: Mapped[bool] = mapped_column(Boolean, default=False)
    max_choices: Mapped[int] = mapped_column(Integer, default=1)
    closes_at: Mapped[DateTime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    approved_menu_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    options = relationship("PollOption", back_populates="poll", cascade="all, delete-orphan")


class PollOption(Base, TimestampMixin):
    __tablename__ = "poll_options"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    poll_id: Mapped[str] = mapped_column(String(36), ForeignKey("polls.id"), nullable=False, index=True)
    label: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)

    poll = relationship("Poll", back_populates="options")
    votes = relationship("Vote", back_populates="option", cascade="all, delete-orphan")


class Vote(Base, TimestampMixin):
    __tablename__ = "votes"
    __table_args__ = (UniqueConstraint("poll_id", "user_id", "option_id", name="uq_vote_once_per_option"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    poll_id: Mapped[str] = mapped_column(String(36), ForeignKey("polls.id"), nullable=False, index=True)
    option_id: Mapped[str] = mapped_column(String(36), ForeignKey("poll_options.id"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)

    option = relationship("PollOption", back_populates="votes")


class Feedback(Base, TimestampMixin):
    __tablename__ = "feedback"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    campus_id: Mapped[str] = mapped_column(String(36), ForeignKey("campuses.id"), nullable=False, index=True)
    vendor_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("vendors.id"), nullable=True, index=True)
    user_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("users.id"), nullable=True, index=True)  # null when anonymous
    order_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("campus_orders.id"), nullable=True)
    is_anonymous: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    category: Mapped[str] = mapped_column(String(50), default="general")  # taste,freshness,hygiene,quantity,price,general
    rating_overall: Mapped[int] = mapped_column(Integer, nullable=False)
    rating_taste: Mapped[int | None] = mapped_column(Integer, nullable=True)
    rating_freshness: Mapped[int | None] = mapped_column(Integer, nullable=True)
    rating_hygiene: Mapped[int | None] = mapped_column(Integer, nullable=True)
    rating_quantity: Mapped[int | None] = mapped_column(Integer, nullable=True)
    rating_price: Mapped[int | None] = mapped_column(Integer, nullable=True)
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="pending")  # pending,reviewed,resolved,escalated
    vendor_response: Mapped[str | None] = mapped_column(Text, nullable=True)
    admin_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_private_followup: Mapped[bool] = mapped_column(Boolean, default=False)

    vendor = relationship("Vendor")
    user = relationship("User")
    order = relationship("CampusOrder")
    items = relationship("FeedbackItem", back_populates="feedback", cascade="all, delete-orphan")
    response = relationship("FeedbackResponse", back_populates="feedback", uselist=False, cascade="all, delete-orphan")


class FeedbackItem(Base, TimestampMixin):
    __tablename__ = "feedback_items"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    feedback_id: Mapped[str] = mapped_column(String(36), ForeignKey("feedback.id"), nullable=False, index=True)
    order_item_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("campus_order_items.id"), nullable=True, index=True)
    menu_item_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("menu_items.id"), nullable=True, index=True)
    item_name: Mapped[str] = mapped_column(String(200), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    rating: Mapped[int] = mapped_column(Integer, nullable=False)
    tags: Mapped[str | None] = mapped_column(String(300), nullable=True)
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)

    feedback = relationship("Feedback", back_populates="items")
    menu_item = relationship("MenuItem")


class FeedbackResponse(Base, TimestampMixin):
    __tablename__ = "feedback_responses"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    feedback_id: Mapped[str] = mapped_column(String(36), ForeignKey("feedback.id"), nullable=False, unique=True, index=True)
    pickup_experience: Mapped[str | None] = mapped_column(String(120), nullable=True)
    order_accuracy: Mapped[str | None] = mapped_column(String(120), nullable=True)
    would_recommend: Mapped[str | None] = mapped_column(String(50), nullable=True)
    extra_json: Mapped[str | None] = mapped_column(Text, nullable=True)

    feedback = relationship("Feedback", back_populates="response")


class DishSuggestion(Base, TimestampMixin):
    __tablename__ = "dish_suggestions"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_str)
    campus_id: Mapped[str] = mapped_column(String(36), ForeignKey("campuses.id"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    dish_name: Mapped[str] = mapped_column(String(160), nullable=False)
    meal_category: Mapped[str] = mapped_column(String(40), default="lunch", nullable=False)
    is_veg: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="pending", nullable=False)  # pending, approved, rejected
    admin_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    user = relationship("User")
