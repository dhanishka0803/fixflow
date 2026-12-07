from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

Role = Literal["customer", "technician"]
RepairStatus = Literal[
    "submitted", "accepted", "scheduled", "in_progress",
    "technician_on_the_way", "arrived", "completed", "cancelled"
]


class UserCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)
    role: Literal["customer", "technician"] = "customer"
    phone: str | None = Field(default=None, max_length=40)
    area: str | None = Field(default=None, max_length=160)
    district: str | None = Field(default=None, max_length=160)
    town: str | None = Field(default=None, max_length=160)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    service_radius_km: float | None = Field(default=None, gt=0, le=500)
    bio: str | None = Field(default=None, max_length=2000)
    available_days: list[str] = Field(default_factory=list, max_length=7)
    languages: list[str] = Field(default_factory=list, max_length=20)
    experience_years: int | None = Field(default=None, ge=0, le=80)
    appliances: list[str] = Field(default_factory=list, max_length=10)

    @model_validator(mode="after")
    def validate_profile_location(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Latitude and longitude must be provided together.")
        return self

    @field_validator("password")
    @classmethod
    def bcrypt_password_limit(cls, password: str):
        if len(password.encode("utf-8")) > 72:
            raise ValueError("Password must be no more than 72 UTF-8 bytes.")
        return password


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: EmailStr
    role: Role
    phone: str | None = None
    area: str | None = None
    district: str | None = None
    town: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    service_radius_km: float | None = None
    bio: str | None = None
    available_days: list[str] = Field(default_factory=list)
    languages: list[str] = Field(default_factory=list)
    experience_years: int | None = None
    appliances: list[str] = Field(default_factory=list)
    technician_status: str | None = None
    is_active: bool
    created_at: datetime


class LoginInput(BaseModel):
    email: EmailStr
    password: str


class PasswordResetRequest(BaseModel):
    email: EmailStr


class PasswordResetInput(BaseModel):
    token: str = Field(min_length=32, max_length=128)
    password: str = Field(min_length=8, max_length=72)

    @field_validator("password")
    @classmethod
    def bcrypt_password_limit(cls, password: str):
        if len(password.encode("utf-8")) > 72:
            raise ValueError("Password must be no more than 72 UTF-8 bytes.")
        return password


class AuthOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class HistoryOut(BaseModel):
    id: int
    status: str
    note: str | None
    actor_id: int
    created_at: datetime


class RepairRecordInput(BaseModel):
    diagnosis: str = Field(min_length=3, max_length=5000)
    work_performed: str = Field(min_length=3, max_length=5000)
    parts_used: str | None = Field(default=None, max_length=3000)
    labor_cost: float = Field(ge=0, le=1_000_000)
    parts_cost: float = Field(ge=0, le=1_000_000)
    customer_notes: str | None = Field(default=None, max_length=3000)
    warranty_days: int = Field(ge=0, le=3650)


class RepairOut(BaseModel):
    id: int
    customer_id: int
    assigned_technician_id: int | None
    appliance_category: str
    brand: str | None
    model: str | None
    age_years: int | None
    symptom: str
    description: str
    photos: list[str]
    address: str | None
    area: str
    district: str | None = None
    town: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    customer_phone: str | None = None
    contact_details_available: bool = False
    preferred_time: datetime | None
    appointment_time: datetime | None
    status: str
    created_at: datetime
    history: list[HistoryOut]
    customer_name: str | None = None
    technician_name: str | None = None
    record: "RepairRecordOut | None" = None


class RepairRecordPartOut(BaseModel):
    part_id: int
    name: str
    part_number: str
    brand: str
    model: str
    quantity: int
    compatibility: str


class RepairRecordOut(RepairRecordInput):
    parts: list[RepairRecordPartOut] = Field(default_factory=list)


class AIAnalysisOut(BaseModel):
    id: int
    request_id: int
    available: bool
    created_at: datetime
    observed: dict[str, Any]
    symptom_analysis: dict[str, Any]
    image_analysis: list[dict[str, Any]]
    similar_cases: list[dict[str, Any]]
    safe_checks: list[str]
    disclaimer: str


class SparePartInput(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    part_number: str = Field(min_length=1, max_length=100)
    brand: str = Field(min_length=1, max_length=120)
    model: str = Field(min_length=1, max_length=120)
    appliance_category: str = Field(default="washing_machine", min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=2000)


class SparePartOut(SparePartInput):
    model_config = ConfigDict(from_attributes=True)

    id: int


class SparePartSelection(BaseModel):
    part_id: int = Field(gt=0)
    quantity: int = Field(default=1, gt=0, le=100)


class UserProfileUpdate(BaseModel):
    phone: str | None = Field(default=None, max_length=40)
    area: str | None = Field(default=None, max_length=160)
    district: str | None = Field(default=None, max_length=160)
    town: str | None = Field(default=None, max_length=160)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    service_radius_km: float | None = Field(default=None, gt=0, le=500)
    bio: str | None = Field(default=None, max_length=2000)
    available_days: list[str] | None = Field(default=None, max_length=7)
    languages: list[str] | None = Field(default=None, max_length=20)
    experience_years: int | None = Field(default=None, ge=0, le=80)
    appliances: list[str] | None = Field(default=None, max_length=10)

    @model_validator(mode="after")
    def validate_coordinate_pair(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Latitude and longitude must be updated together.")
        return self


class MessageCreate(BaseModel):
    body: str = Field(min_length=1, max_length=5000)
    reply_to_message_id: int | None = Field(default=None, gt=0)


class MessageEdit(BaseModel):
    body: str = Field(min_length=1, max_length=5000)


class MessageReactionInput(BaseModel):
    emoji: str = Field(min_length=1, max_length=8)


class MessageForwardInput(BaseModel):
    destination_conversation_id: int = Field(gt=0)


class ConversationPreferenceUpdate(BaseModel):
    muted: bool | None = None
    pinned: bool | None = None
    archived: bool | None = None
    read_receipts: bool | None = None


class TypingStatusInput(BaseModel):
    typing: bool


class AppointmentProposal(BaseModel):
    appointment_time: datetime


class AppointmentAction(BaseModel):
    action: Literal["confirm", "request_change", "decline", "cancel"]
    proposed_time: datetime | None = None
    note: str | None = Field(default=None, max_length=2000)


class SymptomSuggestionInput(BaseModel):
    request_id: int = Field(gt=0)


class FeedbackCreate(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: str = Field(min_length=3, max_length=2000)
    title: str | None = Field(default=None, min_length=2, max_length=160)
    experience_category: str | None = Field(default=None, max_length=80)

    @field_validator("comment")
    @classmethod
    def feedback_text_required(cls, value: str):
        value = value.strip()
        if len(value) < 3:
            raise ValueError("Written feedback must contain at least 3 characters.")
        return value

    @field_validator("title")
    @classmethod
    def normalize_title(cls, value: str | None):
        if value is None:
            return None
        value = value.strip()
        return value or None


class FeedbackOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    repair_id: int
    customer_id: int
    technician_id: int | None
    rating: int
    title: str | None
    comment: str | None
    experience_category: str | None
    created_at: datetime
    updated_at: datetime | None
