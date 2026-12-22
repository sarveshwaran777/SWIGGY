from datetime import datetime, date, time
from typing import Optional, List
from pydantic import BaseModel, EmailStr, Field


class TokenPair(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class TokenRefreshRequest(BaseModel):
    refresh_token: str


class UserBase(BaseModel):
    email: EmailStr
    full_name: str
    role: str
    campus_id: Optional[str] = None
    phone: Optional[str] = None


class UserCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=200)
    password: str = Field(min_length=6, max_length=128)
    role: str = Field(pattern="^(student|vendor|admin)$")
    campus_id: Optional[str] = None
    phone: Optional[str] = None
    institute_name: Optional[str] = None
    vendor_name: Optional[str] = None
    student_id_code: Optional[str] = None
    department: Optional[str] = None
    year_of_study: Optional[str] = None


class UserLogin(BaseModel):
    email: Optional[str] = None
    identifier: Optional[str] = None
    password: str
    campus_id: Optional[str] = None


class OTPRequest(BaseModel):
    identifier: str
    campus_id: Optional[str] = None


class OTPVerifyRequest(BaseModel):
    identifier: str
    otp: str
    campus_id: Optional[str] = None


class ProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    phone: Optional[str] = None
    institute_name: Optional[str] = None
    student_id_code: Optional[str] = None
    department: Optional[str] = None
    year_of_study: Optional[str] = None
    dietary_pref: Optional[str] = Field(default=None, pattern="^(all|veg|non_veg)$")
    allergies: Optional[str] = None
    preferred_cuisines: Optional[str] = None
    notif_prefs: Optional[dict] = None


class UserOut(BaseModel):
    id: str
    email: EmailStr
    full_name: str
    role: str
    campus_id: Optional[str] = None
    phone: Optional[str] = None
    institute_name: Optional[str] = None
    is_active: bool
    vendor_id: Optional[str] = None
    student_id_code: Optional[str] = None
    department: Optional[str] = None
    year_of_study: Optional[str] = None
    dietary_pref: Optional[str] = "all"
    allergies: Optional[str] = None
    preferred_cuisines: Optional[str] = None
    notif_prefs: Optional[dict] = None

    class Config:
        from_attributes = True


class CampusOut(BaseModel):
    id: str
    college_id: str
    name: str
    address: Optional[str] = None
    timezone: str

    class Config:
        from_attributes = True


class CollegeOut(BaseModel):
    id: str
    name: str
    code: str
    city: Optional[str] = None
    campuses: List[CampusOut] = []

    class Config:
        from_attributes = True


class VendorOut(BaseModel):
    id: str
    campus_id: str
    name: str
    description: Optional[str] = None
    cuisine_type: Optional[str] = None
    is_approved: bool
    is_active: bool
    opening_time: Optional[str] = None
    closing_time: Optional[str] = None
    image_url: Optional[str] = None
    avg_rating: Optional[float] = None
    review_count: int = 0
    min_price_paise: Optional[int] = None
    max_price_paise: Optional[int] = None
    active_queue: int = 0
    est_wait_mins: int = 5
    queue_status: str = "Fast"

    class Config:
        from_attributes = True


class VendorProfileUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    description: Optional[str] = None
    cuisine_type: Optional[str] = None
    opening_time: Optional[str] = None
    closing_time: Optional[str] = None
    is_active: Optional[bool] = None


class AdminVendorCreate(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    cuisine_type: Optional[str] = None
    description: Optional[str] = None
    opening_time: Optional[str] = "08:00"
    closing_time: Optional[str] = "20:00"
    is_approved: bool = True
    owner_name: str = Field(min_length=2, max_length=200)
    owner_email: EmailStr
    owner_password: str = Field(min_length=6, max_length=128)
    owner_phone: Optional[str] = None


class MenuItemBase(BaseModel):
    name: str
    description: Optional[str] = None
    category: str = "snacks"
    price_paise: int = Field(ge=0)
    is_veg: bool = True
    is_available: bool = True
    stock_qty: int = Field(ge=0, default=100)
    image_url: Optional[str] = None
    allergens: Optional[str] = None


class MenuItemCreate(MenuItemBase):
    pass


class MenuItemUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    category: Optional[str] = None
    price_paise: Optional[int] = Field(default=None, ge=0)
    is_veg: Optional[bool] = None
    is_available: Optional[bool] = None
    stock_qty: Optional[int] = Field(default=None, ge=0)
    image_url: Optional[str] = None
    allergens: Optional[str] = None


class MenuItemOut(MenuItemBase):
    id: str
    vendor_id: str

    class Config:
        from_attributes = True


class PickupSlotOut(BaseModel):
    id: str
    vendor_id: str
    slot_date: date
    start_time: time
    end_time: time
    capacity: int
    booked_count: int
    is_active: bool

    class Config:
        from_attributes = True


class OrderItemCreate(BaseModel):
    menu_item_id: str
    quantity: int = Field(ge=1, le=20)


class OrderCreate(BaseModel):
    vendor_id: str
    pickup_slot_id: Optional[str] = None
    items: List[OrderItemCreate]
    notes: Optional[str] = None
    group_order_id: Optional[str] = None


class OrderItemOut(BaseModel):
    id: str
    menu_item_id: str
    item_name: str
    unit_price_paise: int
    quantity: int
    line_total_paise: int
    image_url: Optional[str] = None

    class Config:
        from_attributes = True


class OrderOut(BaseModel):
    id: str
    campus_id: str
    vendor_id: str
    student_id: str
    pickup_slot_id: Optional[str] = None
    status: str
    total_paise: int
    pickup_token: str
    order_number: Optional[str] = None
    notes: Optional[str] = None
    payment_method: str = "pay_at_pickup"
    payment_status: str = "pending"
    cancellation_fee_paise: int = 0
    cancelled_by: Optional[str] = None
    created_at: datetime
    accepted_at: Optional[datetime] = None
    preparing_at: Optional[datetime] = None
    ready_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    cancelled_at: Optional[datetime] = None
    items: List[OrderItemOut] = []
    vendor_name: Optional[str] = None
    pickup_slot: Optional[dict] = None
    has_feedback: bool = False
    feedback_id: Optional[str] = None

    class Config:
        from_attributes = True


class OrderStatusUpdate(BaseModel):
    status: str = Field(pattern="^(accepted|preparing|ready|completed|cancelled|rejected)$")


class PickupVerifyRequest(BaseModel):
    token: str


class PickupScanVerifyRequest(BaseModel):
    qr_payload: str
    order_id: Optional[str] = None


class FeedbackItemCreate(BaseModel):
    order_item_id: Optional[str] = None
    menu_item_id: Optional[str] = None
    rating: int = Field(ge=1, le=5)
    tags: List[str] = []
    would_reorder: Optional[str] = None
    comment: Optional[str] = None


class FeedbackItemOut(BaseModel):
    id: str
    order_item_id: Optional[str] = None
    menu_item_id: Optional[str] = None
    item_name: str
    quantity: int
    rating: int
    tags: List[str] = []
    would_reorder: Optional[str] = None
    comment: Optional[str] = None
    image_url: Optional[str] = None

    class Config:
        from_attributes = True


class FeedbackCreate(BaseModel):
    vendor_id: Optional[str] = None
    order_id: Optional[str] = None
    is_anonymous: bool = False
    category: str = "general"
    rating_overall: int = Field(ge=1, le=5)
    rating_taste: Optional[int] = Field(default=None, ge=1, le=5)
    rating_freshness: Optional[int] = Field(default=None, ge=1, le=5)
    rating_hygiene: Optional[int] = Field(default=None, ge=1, le=5)
    rating_quantity: Optional[int] = Field(default=None, ge=1, le=5)
    rating_price: Optional[int] = Field(default=None, ge=1, le=5)
    comment: Optional[str] = None
    image_url: Optional[str] = None
    is_private_followup: bool = False
    pickup_experience: Optional[str] = None
    order_accuracy: Optional[str] = None
    would_recommend: Optional[str] = None
    form_answers: List[dict] = []
    items: List[FeedbackItemCreate] = []


class FeedbackOut(BaseModel):
    id: str
    campus_id: str
    vendor_id: Optional[str] = None
    user_id: Optional[str] = None
    order_id: Optional[str] = None
    order_number: Optional[str] = None
    order_status: Optional[str] = None
    order_total_paise: Optional[int] = None
    order_created_at: Optional[datetime] = None
    is_anonymous: bool
    category: str
    rating_overall: int
    rating_taste: Optional[int] = None
    rating_freshness: Optional[int] = None
    rating_hygiene: Optional[int] = None
    rating_quantity: Optional[int] = None
    rating_price: Optional[int] = None
    comment: Optional[str] = None
    image_url: Optional[str] = None
    status: str
    vendor_response: Optional[str] = None
    admin_note: Optional[str] = None
    created_at: datetime
    vendor_name: Optional[str] = None
    student_name: Optional[str] = None
    pickup_experience: Optional[str] = None
    order_accuracy: Optional[str] = None
    would_recommend: Optional[str] = None
    form_answers: List[dict] = []
    items: List[FeedbackItemOut] = []

    class Config:
        from_attributes = True


class FeedbackStatusUpdate(BaseModel):
    status: str = Field(pattern="^(pending|reviewed|resolved|escalated)$")
    vendor_response: Optional[str] = None
    admin_note: Optional[str] = None


class PollOptionCreate(BaseModel):
    label: str
    description: Optional[str] = None
    image_url: Optional[str] = None


class PollCreate(BaseModel):
    title: str
    description: Optional[str] = None
    is_multiple_choice: bool = False
    max_choices: int = 1
    closes_at: Optional[datetime] = None
    options: List[PollOptionCreate]


class PollOptionOut(BaseModel):
    id: str
    label: str
    description: Optional[str] = None
    image_url: Optional[str] = None
    vote_count: int = 0

    class Config:
        from_attributes = True


class PollOut(BaseModel):
    id: str
    campus_id: str
    title: str
    description: Optional[str] = None
    status: str
    is_multiple_choice: bool
    max_choices: int
    closes_at: Optional[datetime] = None
    created_at: datetime
    options: List[PollOptionOut] = []
    my_votes: List[str] = []
    approved_menu_note: Optional[str] = None
    approved_option_ids: List[str] = []

    class Config:
        from_attributes = True


class DishSuggestionCreate(BaseModel):
    dish_name: str = Field(min_length=2, max_length=160)
    meal_category: str = "lunch"
    is_veg: bool = True
    reason: Optional[str] = None


class DishSuggestionOut(BaseModel):
    id: str
    dish_name: str
    meal_category: str
    is_veg: bool
    reason: Optional[str] = None
    status: str
    admin_note: Optional[str] = None
    student_name: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


class VoteRequest(BaseModel):
    option_ids: List[str]


class GroupCreate(BaseModel):
    vendor_id: str
    group_name: Optional[str] = None
    pickup_slot_id: Optional[str] = None
    closes_at: Optional[datetime] = None
    notes: Optional[str] = None


class GroupOut(BaseModel):
    id: str
    campus_id: str
    vendor_id: str
    leader_id: str
    invite_code: str
    status: str
    closes_at: Optional[datetime] = None
    notes: Optional[str] = None
    created_at: datetime
    group_name: Optional[str] = None
    pickup_slot_id: Optional[str] = None
    vendor_name: Optional[str] = None
    member_count: int = 0

    class Config:
        from_attributes = True


class GroupItemCreate(BaseModel):
    menu_item_id: str
    quantity: int = Field(ge=1, le=20)


class GroupItemOut(BaseModel):
    id: str
    user_id: str
    menu_item_id: str
    item_name: str
    unit_price_paise: int
    quantity: int
    line_total_paise: int
    user_name: Optional[str] = None


class NotificationOut(BaseModel):
    id: str
    title: str
    message: str
    type: str
    is_read: bool
    link: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True
