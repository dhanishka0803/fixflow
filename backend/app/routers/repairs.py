import json
import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import BACKEND_DIR, get_db
from ..dependencies import get_current_user, require_roles
from ..models import (
    Appointment,
    Conversation,
    Feedback,
    Message,
    RepairRecord,
    RepairRecordPart,
    RepairRequest,
    SparePart,
    StatusHistory,
    User,
)
from ..parts import compatibility_for
from ..schemas import FeedbackCreate, FeedbackOut, RepairOut, RepairRecordInput, SparePartSelection

router = APIRouter(prefix="/repairs", tags=["repairs"])
requests_router = APIRouter(tags=["repairs"])
UPLOAD_DIR = BACKEND_DIR / "uploads"

APPLIANCE_SYMPTOMS: dict[str, set[str]] = {
    "washing_machine": {"not_draining", "not_spinning", "not_starting", "leaking", "noisy", "not_cleaning", "other"},
    "television": {"no_picture", "no_sound", "flickering", "not_turning_on", "remote_not_working", "lines_on_screen", "other"},
    "refrigerator": {"not_cooling", "leaking", "noisy", "not_starting", "freezing_food", "ice_maker_issue", "other"},
    "fan": {"not_spinning", "noisy", "not_starting", "speed_issue", "wobbling", "other"},
    "air_conditioner": {"not_cooling", "not_starting", "leaking", "noisy", "bad_smell", "remote_not_working", "other"},
    "microwave_oven": {"not_heating", "not_starting", "sparking", "turntable_not_spinning", "door_issue", "noisy", "other"},
}
ALLOWED_APPLIANCES = set(APPLIANCE_SYMPTOMS.keys())
VALID_STATUSES = {"accepted", "scheduled", "in_progress", "technician_on_the_way", "arrived", "completed"}
MAX_PHOTO_BYTES = 8 * 1024 * 1024


def _serialize(repair: RepairRequest, viewer: User | None = None) -> dict:
    record = repair.record
    contact_available = (
        viewer is None
        or viewer.role == "customer"
        or (
            viewer.role == "technician"
            and repair.assigned_technician_id == viewer.id
            and repair.status in {"accepted", "scheduled", "in_progress", "completed"}
        )
    )
    return {
        "id": repair.id,
        "customer_id": repair.customer_id,
        "assigned_technician_id": repair.assigned_technician_id,
        "appliance_category": repair.appliance_category,
        "brand": repair.brand,
        "model": repair.model,
        "age_years": repair.age_years,
        "symptom": repair.symptom,
        "description": repair.description,
        "photos": [
            f"/repairs/{repair.id}/photos/{Path(photo).name}"
            for photo in json.loads(repair.photo_paths or "[]")
        ],
        "address": repair.address if contact_available else None,
        "area": repair.area,
        "district": repair.district,
        "town": repair.town,
        "latitude": repair.latitude,
        "longitude": repair.longitude,
        "customer_phone": repair.customer.phone if contact_available and repair.customer else None,
        "contact_details_available": contact_available,
        "preferred_time": repair.preferred_time,
        "appointment_time": repair.appointment_time,
        "status": repair.status,
        "created_at": repair.created_at,
        "history": [
            {
                "id": event.id,
                "status": event.status,
                "note": event.note,
                "actor_id": event.actor_id,
                "created_at": event.created_at,
            }
            for event in repair.history
        ],
        "customer_name": repair.customer.name if repair.customer else None,
        "technician_name": repair.technician.name if repair.technician else None,
        "record": (
            {
                "diagnosis": record.diagnosis,
                "work_performed": record.work_performed,
                "parts_used": record.parts_used,
                "labor_cost": record.labor_cost,
                "parts_cost": record.parts_cost,
                "customer_notes": record.customer_notes,
                "warranty_days": record.warranty_days,
                "parts": [
                    {
                        "part_id": line.spare_part.id,
                        "name": line.spare_part.name,
                        "part_number": line.spare_part.part_number,
                        "brand": line.spare_part.brand,
                        "model": line.spare_part.model,
                        "quantity": line.quantity,
                        "compatibility": line.compatibility,
                    }
                    for line in record.parts
                ],
            }
            if record
            else None
        ),
    }


def _add_history(db: Session, repair: RepairRequest, actor: User, value: str, note: str | None = None):
    db.add(
        StatusHistory(
            repair_id=repair.id,
            actor_id=actor.id,
            status=value,
            note=note.strip() if note and note.strip() else None,
        )
    )


def _distance_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    from math import asin, cos, radians, sin, sqrt

    lat1, lng1, lat2, lng2 = map(radians, (lat1, lng1, lat2, lng2))
    dlat, dlng = lat2 - lat1, lng2 - lng1
    value = sin(dlat / 2) ** 2 + cos(lat1) * cos(lat2) * sin(dlng / 2) ** 2
    return 6371.0 * 2 * asin(sqrt(value))


def _technician_can_serve(technician: User, repair: RepairRequest) -> bool:
    if (
        technician.latitude is not None
        and technician.longitude is not None
        and repair.latitude is not None
        and repair.longitude is not None
        and technician.service_radius_km is not None
    ):
        return _distance_km(
            technician.latitude, technician.longitude, repair.latitude, repair.longitude
        ) <= technician.service_radius_km
    if technician.district and repair.district:
        return technician.district.casefold() == repair.district.casefold()
    return bool(technician.area and technician.area.casefold() == repair.area.casefold())


def _ensure_conversation(db: Session, repair: RepairRequest, technician: User) -> Conversation:
    conversation = db.scalar(
        select(Conversation).where(
            Conversation.customer_id == repair.customer_id,
            Conversation.technician_id == technician.id,
        ).order_by(Conversation.created_at.asc(), Conversation.id.asc())
    )
    if conversation:
        if conversation.request_id is None:
            conversation.request_id = repair.id
        duplicates = db.scalars(
            select(Conversation).where(
                Conversation.customer_id == repair.customer_id,
                Conversation.technician_id == technician.id,
                Conversation.id != conversation.id,
            )
        ).all()
        for duplicate in duplicates:
            db.execute(
                Message.__table__.update()
                .where(Message.conversation_id == duplicate.id)
                .values(conversation_id=conversation.id)
            )
            db.delete(duplicate)
        return conversation
    conversation = Conversation(
        request_id=repair.id,
        customer_id=repair.customer_id,
        technician_id=technician.id,
    )
    db.add(conversation)
    db.flush()
    age = f"{repair.age_years} years old" if repair.age_years is not None else "age not provided"
    brand = repair.brand or "brand not provided"
    db.add(
        Message(
            conversation_id=conversation.id,
            sender_id=repair.customer_id,
            kind="request_summary",
            body=(
                f"Repair request summary - symptom: {repair.symptom}; "
                f"description: {repair.description}; brand: {brand}; age: {age}."
            ),
        )
    )
    return conversation


async def _store_photos(files: list[UploadFile]) -> list[str]:
    if len(files) > 3:
        raise HTTPException(status_code=400, detail="Upload no more than 3 photos.")
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    stored: list[Path] = []
    urls: list[str] = []
    try:
        from PIL import Image, UnidentifiedImageError

        for upload in files:
            data = await upload.read(MAX_PHOTO_BYTES + 1)
            if len(data) > MAX_PHOTO_BYTES:
                raise HTTPException(status_code=413, detail="Each photo must be 8 MB or smaller.")
            if not data:
                raise HTTPException(status_code=400, detail="Uploaded photos cannot be empty.")
            try:
                image = Image.open(__import__("io").BytesIO(data))
                image.verify()
                image_format = image.format
            except (UnidentifiedImageError, OSError) as exc:
                raise HTTPException(status_code=400, detail="Each upload must be a valid image.") from exc
            extension = {"JPEG": ".jpg", "PNG": ".png", "WEBP": ".webp"}.get(image_format)
            if not extension:
                raise HTTPException(status_code=400, detail="Use JPEG, PNG, or WebP images.")
            filename = f"{uuid.uuid4().hex}{extension}"
            path = UPLOAD_DIR / filename
            path.write_bytes(data)
            stored.append(path)
            urls.append(f"/uploads/{filename}")
    except Exception:
        for path in stored:
            path.unlink(missing_ok=True)
        raise
    return urls


def _repair_for_customer(db: Session, repair_id: int, customer: User) -> RepairRequest:
    repair = db.get(RepairRequest, repair_id)
    if not repair or repair.customer_id != customer.id:
        raise HTTPException(status_code=404, detail="Repair request not found.")
    return repair


def _repair_for_technician(db: Session, repair_id: int, technician: User, allow_unassigned: bool = False):
    repair = db.get(RepairRequest, repair_id)
    if not repair:
        raise HTTPException(status_code=404, detail="Repair request not found.")
    is_assigned = repair.assigned_technician_id == technician.id
    is_matching_unassigned = (
        allow_unassigned
        and repair.assigned_technician_id is None
        and _technician_can_serve(technician, repair)
    )
    if not is_assigned and not is_matching_unassigned:
        raise HTTPException(status_code=404, detail="Repair request not found.")
    return repair


@router.post("", response_model=RepairOut, status_code=status.HTTP_201_CREATED)
@requests_router.post("/requests", response_model=RepairOut, status_code=status.HTTP_201_CREATED)
async def create_repair(
    appliance_category: str = Form(...),
    symptom: str = Form(...),
    description: str = Form(...),
    address: str = Form(...),
    area: str = Form(...),
    brand: str | None = Form(None),
    model: str | None = Form(None),
    age_years: int | None = Form(None, ge=0, le=100),
    preferred_time: datetime | None = Form(None),
    assigned_technician_id: int | None = Form(None),
    technician_id: int | None = Form(None),
    district: str | None = Form(None),
    town: str | None = Form(None),
    latitude: float | None = Form(None, ge=-90, le=90),
    longitude: float | None = Form(None, ge=-180, le=180),
    photos: list[UploadFile] = File(default=[]),
    db: Session = Depends(get_db),
    customer: User = Depends(require_roles("customer")),
):
    if appliance_category not in ALLOWED_APPLIANCES:
        raise HTTPException(status_code=400, detail=f"Choose a valid appliance category. Supported: {', '.join(sorted(ALLOWED_APPLIANCES))}")
    allowed_symptoms = APPLIANCE_SYMPTOMS[appliance_category]
    if symptom not in allowed_symptoms:
        raise HTTPException(status_code=400, detail=f"Choose a valid symptom for {appliance_category}.")
    if len(description.strip()) < 10:
        raise HTTPException(status_code=422, detail="Describe the problem in at least 10 characters.")
    if not address.strip() or not area.strip():
        raise HTTPException(status_code=422, detail="Address and area are required.")

    if (latitude is None) != (longitude is None):
        raise HTTPException(status_code=422, detail="Latitude and longitude must be provided together.")

    selected_technician_id = technician_id if technician_id is not None else assigned_technician_id
    technician = None
    if selected_technician_id is not None:
        technician = db.get(User, selected_technician_id)
        if (
            not technician
            or technician.role != "technician"
            or not technician.is_active
        ):
            raise HTTPException(status_code=400, detail="Choose a valid technician.")
        if technician.latitude is not None and technician.longitude is not None and latitude is not None:
            if technician.service_radius_km is not None and _distance_km(
                technician.latitude, technician.longitude, latitude, longitude
            ) > technician.service_radius_km:
                raise HTTPException(status_code=400, detail="Choose a technician who serves this location.")
        elif not (
            (technician.area or "").casefold() == area.strip().casefold()
            or (
                technician.district
                and district
                and technician.district.casefold() == district.strip().casefold()
            )
        ):
            raise HTTPException(status_code=400, detail="Choose a technician who serves this area.")

    photo_urls = await _store_photos(photos)
    try:
        repair = RepairRequest(
            customer_id=customer.id,
            assigned_technician_id=technician.id if technician else None,
            appliance_category=appliance_category,
            brand=brand.strip() if brand and brand.strip() else None,
            model=model.strip() if model and model.strip() else None,
            age_years=age_years,
            symptom=symptom,
            description=description.strip(),
            photo_paths=json.dumps(photo_urls),
            address=address.strip(),
            area=area.strip(),
            district=(district or customer.district or "").strip() or None,
            town=(town or customer.town or "").strip() or None,
            latitude=latitude if latitude is not None else customer.latitude,
            longitude=longitude if longitude is not None else customer.longitude,
            preferred_time=preferred_time,
            status="submitted",
        )
        db.add(repair)
        db.flush()
        _add_history(db, repair, customer, "submitted", "Repair request submitted.")
        if district or town or latitude is not None:
            customer.district = (district or customer.district or "").strip() or None
            customer.town = (town or customer.town or "").strip() or None
            if latitude is not None:
                customer.latitude = latitude
                customer.longitude = longitude
        if technician:
            _ensure_conversation(db, repair, technician)
        db.commit()
        db.refresh(repair)
    except Exception:
        db.rollback()
        for url in photo_urls:
            (UPLOAD_DIR / Path(url).name).unlink(missing_ok=True)
        raise
    return _serialize(repair, customer)


@router.get("/my-requests", response_model=list[RepairOut])
def my_requests(
    db: Session = Depends(get_db),
    customer: User = Depends(require_roles("customer")),
):
    repairs = db.scalars(
        select(RepairRequest)
        .where(RepairRequest.customer_id == customer.id)
        .order_by(RepairRequest.created_at.desc())
    )
    return [_serialize(repair, customer) for repair in repairs]


@router.get("/technician", response_model=list[RepairOut])
def technician_requests(
    status_filter: str | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    technician: User = Depends(require_roles("technician")),
):
    query = select(RepairRequest).where(
        or_(
            RepairRequest.assigned_technician_id == technician.id,
            RepairRequest.assigned_technician_id.is_(None),
        )
    )
    status_map = {
        "new": ["submitted"],
        "accepted": ["accepted"],
        "active": ["scheduled", "in_progress"],
        "completed": ["completed"],
    }
    if status_filter:
        if status_filter not in status_map:
            raise HTTPException(status_code=400, detail="Choose a valid request status.")
        query = query.where(RepairRequest.status.in_(status_map[status_filter]))
    declined_by_me = select(StatusHistory.repair_id).where(
        StatusHistory.actor_id == technician.id,
        StatusHistory.status == "declined",
    )
    query = query.where(~RepairRequest.id.in_(declined_by_me)).order_by(RepairRequest.created_at)
    return [
        _serialize(repair, technician)
        for repair in db.scalars(query)
        if repair.assigned_technician_id == technician.id or _technician_can_serve(technician, repair)
    ]


@router.get("/{repair_id}", response_model=RepairOut)
def repair_detail(
    repair_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if user.role == "customer":
        repair = _repair_for_customer(db, repair_id, user)
    elif user.role == "technician":
        repair = _repair_for_technician(db, repair_id, user, allow_unassigned=True)
    else:
        raise HTTPException(status_code=403, detail="You are not allowed to view repair requests.")
    return _serialize(repair, user)


@router.get("/{repair_id}/history-matches")
def repair_history_matches(
    repair_id: int,
    db: Session = Depends(get_db),
    customer: User = Depends(require_roles("customer")),
):
    repair = _repair_for_customer(db, repair_id, customer)
    if not repair.brand or not repair.model:
        return {
            "matches": [],
            "message": "Brand and model are needed to compare earlier reports safely.",
        }
    previous = db.scalars(
        select(RepairRequest)
        .where(
            RepairRequest.customer_id == customer.id,
            RepairRequest.id != repair.id,
            RepairRequest.appliance_category == repair.appliance_category,
            func.lower(RepairRequest.brand) == repair.brand.strip().lower(),
            func.lower(RepairRequest.model) == repair.model.strip().lower(),
            RepairRequest.id < repair.id,
        )
        .order_by(RepairRequest.created_at.desc())
        .limit(50)
    ).all()
    if not previous:
        return {
            "matches": [],
            "message": "No earlier reports for this customer with the same appliance category, brand, and model.",
        }

    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.metrics.pairwise import cosine_similarity

    def report_text(item: RepairRequest) -> str:
        return " ".join((item.symptom or "", item.description or ""))

    texts = [report_text(repair), *(report_text(item) for item in previous)]
    matrix = TfidfVectorizer(ngram_range=(1, 2)).fit_transform(texts)
    scores = cosine_similarity(matrix[0:1], matrix[1:]).ravel()
    ranked = sorted(
        zip(previous, scores, strict=True),
        key=lambda item: (-float(item[1]), item[0].created_at),
    )[:3]
    return {
        "matches": [
            {
                "date": item.created_at,
                "appliance_category": item.appliance_category,
                "symptom": item.symptom,
                "status": item.status,
                "similarity": round(float(score), 4),
                "confirmed_fault": item.record.diagnosis if item.record else None,
            }
            for item, score in ranked
        ],
        "message": "These are possible similar reports, not confirmation that the same appliance has the same fault.",
    }


@router.get("/{repair_id}/photos/{filename}")
def repair_photo(
    repair_id: int,
    filename: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    repair = db.get(RepairRequest, repair_id)
    if not repair:
        raise HTTPException(status_code=404, detail="Repair request not found.")
    if user.role == "customer":
        if repair.customer_id != user.id:
            raise HTTPException(status_code=404, detail="Repair request not found.")
    elif user.role == "technician":
        _repair_for_technician(db, repair_id, user, allow_unassigned=True)
    else:
        raise HTTPException(status_code=403, detail="You are not allowed to view repair photos.")
    photo_paths = json.loads(repair.photo_paths or "[]")
    if Path(filename).name != filename or not any(Path(path).name == filename for path in photo_paths):
        raise HTTPException(status_code=404, detail="Photo not found.")
    photo = UPLOAD_DIR / filename
    if not photo.is_file():
        raise HTTPException(status_code=404, detail="Photo is no longer available.")
    return FileResponse(photo)


@router.post("/{repair_id}/accept", response_model=RepairOut)
def accept_repair(
    repair_id: int,
    db: Session = Depends(get_db),
    technician: User = Depends(require_roles("technician")),
):
    repair = db.get(RepairRequest, repair_id)
    if not repair:
        raise HTTPException(status_code=404, detail="Repair request not found.")
    if not _technician_can_serve(technician, repair):
        raise HTTPException(status_code=403, detail="This request is outside your service area.")
    result = db.execute(
        update(RepairRequest)
        .where(
            RepairRequest.id == repair_id,
            RepairRequest.status == "submitted",
            or_(
                RepairRequest.assigned_technician_id.is_(None),
                RepairRequest.assigned_technician_id == technician.id,
            ),
        )
        .values(assigned_technician_id=technician.id, status="accepted")
    )
    if result.rowcount != 1:
        db.rollback()
        raise HTTPException(status_code=409, detail="This request was already assigned or is no longer available.")
    repair = db.get(RepairRequest, repair_id)
    _add_history(db, repair, technician, "accepted", f"Accepted by {technician.name}.")
    _ensure_conversation(db, repair, technician)
    db.commit()
    db.refresh(repair)
    return _serialize(repair, technician)


@router.post("/{repair_id}/decline")
def decline_repair(
    repair_id: int,
    note: str | None = Form(default=None),
    db: Session = Depends(get_db),
    technician: User = Depends(require_roles("technician")),
):
    repair = _repair_for_technician(db, repair_id, technician)
    if repair.status != "accepted":
        raise HTTPException(status_code=409, detail="Only an accepted request can be declined.")
    _add_history(db, repair, technician, "declined", note or "Technician declined this request.")
    conversation = db.scalar(
        select(Conversation).where(
            Conversation.request_id == repair.id,
            Conversation.technician_id == technician.id,
        )
    )
    if conversation:
        db.add(
            Message(
                conversation_id=conversation.id,
                sender_id=technician.id,
                kind="status",
                body=note.strip() if note and note.strip() else "Technician declined this request.",
            )
        )
    repair.assigned_technician_id = None
    repair.status = "submitted"
    db.commit()
    return {"id": repair.id, "status": "declined"}


@router.patch("/{repair_id}/status", response_model=RepairOut)
def update_repair_status(
    repair_id: int,
    new_status: str = Form(..., alias="status"),
    appointment_time: datetime | None = Form(None),
    note: str | None = Form(None),
    diagnosis: str | None = Form(None),
    work_performed: str | None = Form(None),
    parts_used: str | None = Form(None),
    labor_cost: float | None = Form(None, ge=0, le=1_000_000),
    parts_cost: float | None = Form(None, ge=0, le=1_000_000),
    customer_notes: str | None = Form(None),
    warranty_days: int | None = Form(None, ge=0, le=3650),
    part_selections: str = Form("[]"),
    db: Session = Depends(get_db),
    technician: User = Depends(require_roles("technician")),
):
    repair = _repair_for_technician(db, repair_id, technician)
    if new_status not in VALID_STATUSES:
        raise HTTPException(status_code=400, detail="Choose a valid repair status.")
    allowed = {
        "accepted": {"scheduled", "in_progress", "technician_on_the_way"},
        "scheduled": {"in_progress", "technician_on_the_way"},
        "technician_on_the_way": {"arrived"},
        "arrived": {"in_progress"},
        "in_progress": {"scheduled", "completed"},
    }
    if new_status not in allowed.get(repair.status, set()):
        raise HTTPException(status_code=409, detail=f"Cannot move a {repair.status} request to {new_status}.")
    if new_status == "scheduled":
        if not appointment_time:
            raise HTTPException(status_code=422, detail="Choose a proposed appointment time.")
        if appointment_time <= datetime.now(timezone.utc):
            raise HTTPException(status_code=422, detail="Appointment time must be in the future.")
        repair.appointment_time = appointment_time
        conversation = db.scalar(
            select(Conversation).where(
                Conversation.request_id == repair.id,
                Conversation.technician_id == technician.id,
            )
        )
        if conversation:
            db.add(
                Message(
                    conversation_id=conversation.id,
                    sender_id=technician.id,
                    kind="appointment",
                    body=f"Appointment proposed for {appointment_time.isoformat()}.",
                )
            )
    if new_status == "completed":
        record_data = {
            "diagnosis": diagnosis,
            "work_performed": work_performed,
            "parts_used": parts_used,
            "labor_cost": labor_cost,
            "parts_cost": parts_cost,
            "customer_notes": customer_notes,
            "warranty_days": warranty_days,
        }
        try:
            record = RepairRecordInput.model_validate(record_data)
        except Exception as exc:
            raise HTTPException(
                status_code=422,
                detail="A complete repair record is required before marking this repair completed.",
            ) from exc
        db.add(
            (repair_record := RepairRecord(
                repair_id=repair.id,
                technician_id=technician.id,
                **record.model_dump(),
            ))
        )
        try:
            selections = [SparePartSelection.model_validate(item) for item in json.loads(part_selections)]
        except (json.JSONDecodeError, TypeError, ValueError) as exc:
            raise HTTPException(status_code=422, detail="Selected parts must be a valid list of part IDs and quantities.") from exc
        if len({selection.part_id for selection in selections}) != len(selections):
            raise HTTPException(status_code=422, detail="A part may only appear once in the repair record.")
        for selection in selections:
            part = db.get(SparePart, selection.part_id)
            if not part:
                raise HTTPException(status_code=422, detail="A selected spare part is no longer available.")
            if part.appliance_category != repair.appliance_category:
                raise HTTPException(status_code=422, detail="A selected part is for a different appliance category.")
            db.add(
                RepairRecordPart(
                    repair_record=repair_record,
                    spare_part=part,
                    quantity=selection.quantity,
                    compatibility=compatibility_for(part, repair),
                )
            )
    repair.status = new_status
    _add_history(db, repair, technician, new_status, note)
    db.commit()
    db.refresh(repair)
    return _serialize(repair, technician)


@router.get("/appliances")
def list_appliances():
    return [
        {"key": key, "symptoms": sorted(symptoms)}
        for key, symptoms in APPLIANCE_SYMPTOMS.items()
    ]


@router.post("/{repair_id}/cancel", response_model=RepairOut)
def cancel_repair(
    repair_id: int,
    db: Session = Depends(get_db),
    customer: User = Depends(require_roles("customer")),
):
    repair = _repair_for_customer(db, repair_id, customer)
    if repair.status not in {"submitted", "accepted"}:
        raise HTTPException(status_code=409, detail="This repair can no longer be cancelled.")
    repair.status = "cancelled"
    _add_history(db, repair, customer, "cancelled", "Cancelled by customer.")
    db.commit()
    db.refresh(repair)
    return _serialize(repair, customer)


@router.post("/{repair_id}/feedback", response_model=FeedbackOut, status_code=status.HTTP_201_CREATED)
def submit_feedback(
    repair_id: int,
    payload: FeedbackCreate,
    db: Session = Depends(get_db),
    customer: User = Depends(require_roles("customer")),
):
    repair = _repair_for_customer(db, repair_id, customer)
    if repair.status != "completed":
        raise HTTPException(status_code=409, detail="Feedback can only be submitted after the repair is completed.")
    if not repair.assigned_technician_id or repair.assigned_technician_id == customer.id:
        raise HTTPException(status_code=409, detail="This completed repair has no reviewable technician.")
    technician = db.get(User, repair.assigned_technician_id)
    if not technician or technician.role != "technician":
        raise HTTPException(status_code=409, detail="The technician for this repair is unavailable.")
    if payload.experience_category and payload.experience_category != repair.appliance_category:
        raise HTTPException(status_code=422, detail="Experience category must match the completed repair.")
    existing = db.scalar(
        select(Feedback).where(Feedback.repair_id == repair_id)
    )
    if existing:
        raise HTTPException(status_code=409, detail="You have already submitted feedback for this repair.")
    feedback = Feedback(
        repair_id=repair_id,
        customer_id=customer.id,
        technician_id=technician.id,
        rating=payload.rating,
        title=payload.title,
        comment=payload.comment,
        experience_category=payload.experience_category or repair.appliance_category,
    )
    db.add(feedback)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="A review already exists for this repair.") from exc
    db.refresh(feedback)
    return feedback


@router.get("/{repair_id}/feedback", response_model=FeedbackOut | None)
def get_feedback(
    repair_id: int,
    db: Session = Depends(get_db),
    customer: User = Depends(require_roles("customer")),
):
    _repair_for_customer(db, repair_id, customer)
    return db.scalar(
        select(Feedback).where(Feedback.repair_id == repair_id, Feedback.customer_id == customer.id)
    )
