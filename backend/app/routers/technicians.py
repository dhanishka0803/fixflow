import json
from math import asin, cos, radians, sin, sqrt
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import BACKEND_DIR, get_db
from ..dependencies import get_current_user, require_roles
from ..models import Feedback, RepairRequest, User
from ..schemas import UserOut

router = APIRouter(prefix="/technicians", tags=["technicians"])
locations_router = APIRouter(prefix="/locations", tags=["locations"])
DISTRICTS_PATH = BACKEND_DIR / "app" / "data" / "districts.json"


def _distance_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    lat1, lng1, lat2, lng2 = map(radians, (lat1, lng1, lat2, lng2))
    dlat, dlng = lat2 - lat1, lng2 - lng1
    value = sin(dlat / 2) ** 2 + cos(lat1) * cos(lat2) * sin(dlng / 2) ** 2
    return 6371.0 * 2 * asin(sqrt(value))


def _technician_card(technician: User, distance_km: float | None, jobs_completed: int, avg_rating: float | None) -> dict:
    return {
        "id": technician.id,
        "name": technician.name,
        "distance_km": round(distance_km, 2) if distance_km is not None else None,
        "district": technician.district,
        "town": technician.town,
        "experience_years": technician.experience_years,
        "bio": technician.bio,
        "jobs_completed": jobs_completed,
        "service_radius_km": technician.service_radius_km,
        "inside_service_radius": (
            distance_km <= technician.service_radius_km
            if distance_km is not None and technician.service_radius_km is not None
            else None
        ),
        "available_days": technician.available_days or [],
        "languages": technician.languages or [],
        "appliances": technician.appliances or [],
        "avg_rating": round(avg_rating, 1) if avg_rating is not None else None,
        "technician_status": technician.technician_status,
    }


def _feedback_summary(db: Session, technician_id: int) -> dict:
    aggregate = db.execute(
        select(func.count(Feedback.id), func.avg(Feedback.rating))
        .join(RepairRequest, RepairRequest.id == Feedback.repair_id)
        .where(
            Feedback.technician_id == technician_id,
            Feedback.rating.between(1, 5),
            Feedback.customer_id == RepairRequest.customer_id,
            Feedback.technician_id == RepairRequest.assigned_technician_id,
            RepairRequest.status == "completed",
        )
    ).one()
    rating_counts = dict(
        db.execute(
            select(Feedback.rating, func.count(Feedback.id))
            .join(RepairRequest, RepairRequest.id == Feedback.repair_id)
            .where(
                Feedback.technician_id == technician_id,
                Feedback.rating.between(1, 5),
                Feedback.customer_id == RepairRequest.customer_id,
                Feedback.technician_id == RepairRequest.assigned_technician_id,
                RepairRequest.status == "completed",
            )
            .group_by(Feedback.rating)
        ).all()
    )
    review_rows = db.execute(
        select(Feedback, User.name, RepairRequest.appliance_category)
        .join(User, User.id == Feedback.customer_id)
        .join(RepairRequest, RepairRequest.id == Feedback.repair_id)
        .where(
            Feedback.technician_id == technician_id,
            Feedback.rating.between(1, 5),
            Feedback.customer_id == RepairRequest.customer_id,
            Feedback.technician_id == RepairRequest.assigned_technician_id,
            RepairRequest.status == "completed",
        )
        .order_by(Feedback.created_at.desc(), Feedback.id.desc())
        .limit(20)
    ).all()
    return {
        "avg_rating": round(float(aggregate[1]), 1) if aggregate[1] is not None else None,
        "review_count": int(aggregate[0]),
        "rating_distribution": {str(star): int(rating_counts.get(star, 0)) for star in range(1, 6)},
        "reviews": [
            {
                "id": feedback.id,
                "rating": feedback.rating,
                "title": feedback.title,
                "comment": feedback.comment,
                "experience_category": feedback.experience_category or category,
                "created_at": feedback.created_at,
                "updated_at": feedback.updated_at,
                "customer_name": customer_name,
            }
            for feedback, customer_name, category in review_rows
        ],
    }


@router.get("/districts")
@locations_router.get("/districts")
def list_districts():
    return json.loads(DISTRICTS_PATH.read_text(encoding="utf-8"))


@router.get("/search")
def search_technicians(
    lat: float | None = Query(default=None, ge=-90, le=90),
    lng: float | None = Query(default=None, ge=-180, le=180),
    district: str | None = Query(default=None, max_length=160),
    town: str | None = Query(default=None, max_length=160),
    appliance: str | None = Query(default=None, max_length=80),
    max_km: float = Query(default=100, gt=0, le=500),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if user.role != "customer":
        raise HTTPException(status_code=403, detail="Only customers can search technicians.")
    if (lat is None) != (lng is None):
        raise HTTPException(status_code=422, detail="Latitude and longitude must be provided together.")

    # Fall back to saved customer location
    if lat is None and user.latitude is not None:
        lat, lng = user.latitude, user.longitude

    query = select(User).where(
        User.role == "technician",
        User.is_active.is_(True),
    )
    if district:
        query = query.where(func.lower(User.district) == district.strip().lower())
    if town:
        query = query.where(func.lower(User.town) == town.strip().lower())

    results = []
    for technician in db.scalars(query):
        if appliance and appliance not in (technician.appliances or []):
            continue

        # Calculate distance if coords available on both sides
        distance = None
        if lat is not None and technician.latitude is not None and technician.longitude is not None:
            distance = _distance_km(lat, lng, technician.latitude, technician.longitude)
            if distance > max_km:
                continue
        elif lat is not None and technician.latitude is None:
            # technician has no coords — include only if district matches
            if not district and not (technician.district and technician.district.casefold() == (district or "").casefold()):
                pass  # still include, just no distance

        jobs_completed = db.scalar(
            select(func.count(RepairRequest.id)).where(
                RepairRequest.assigned_technician_id == technician.id,
                RepairRequest.status == "completed",
            )
        ) or 0

        ratings = db.scalars(
            select(Feedback.rating)
            .join(RepairRequest, RepairRequest.id == Feedback.repair_id)
            .where(
                Feedback.technician_id == technician.id,
                Feedback.rating.between(1, 5),
                Feedback.customer_id == RepairRequest.customer_id,
                Feedback.technician_id == RepairRequest.assigned_technician_id,
                RepairRequest.status == "completed",
            )
        ).all()
        avg_rating = sum(ratings) / len(ratings) if ratings else None

        results.append(_technician_card(technician, distance, int(jobs_completed), avg_rating))
        category_jobs = 0
        category_rating = None
        reasons = []
        if appliance:
            category_jobs = db.scalar(
                select(func.count(RepairRequest.id)).where(
                    RepairRequest.assigned_technician_id == technician.id,
                    RepairRequest.appliance_category == appliance,
                    RepairRequest.status == "completed",
                )
            ) or 0
            category_ratings = db.scalars(
                select(Feedback.rating)
                .join(RepairRequest, RepairRequest.id == Feedback.repair_id)
                .where(
                    Feedback.technician_id == technician.id,
                    RepairRequest.appliance_category == appliance,
                    Feedback.rating.between(1, 5),
                    Feedback.customer_id == RepairRequest.customer_id,
                    Feedback.technician_id == RepairRequest.assigned_technician_id,
                    RepairRequest.status == "completed",
                )
            ).all()
            category_rating = (
                round(sum(category_ratings) / len(category_ratings), 1)
                if category_ratings
                else None
            )
            reasons.append("Technician profile lists this appliance category.")
            if category_jobs:
                reasons.append(f"{category_jobs} completed repair(s) recorded in this category.")
            else:
                reasons.append("No completed platform repairs are recorded in this category yet.")
            if district and technician.district and technician.district.casefold() == district.strip().casefold():
                reasons.append("Technician serves the selected district.")
        results[-1].update(
            relevant_completed_repairs=int(category_jobs),
            relevant_avg_rating=category_rating,
            match_reasons=reasons,
            evidence_level="limited" if appliance and category_jobs < 5 else "recorded",
        )

    # Sort: technicians with distance first (nearest), then those without
    results.sort(key=lambda r: (r["distance_km"] is None, r["distance_km"] or 0, r["name"].casefold()))
    return results


@router.get("/{technician_id}/profile")
def technician_profile(
    technician_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if user.role != "customer":
        raise HTTPException(status_code=403, detail="Only customers can view technician profiles.")
    technician = db.get(User, technician_id)
    if not technician or technician.role != "technician" or not technician.is_active:
        raise HTTPException(status_code=404, detail="Technician not found.")

    jobs_completed = db.scalar(
        select(func.count(RepairRequest.id)).where(
            RepairRequest.assigned_technician_id == technician_id,
            RepairRequest.status == "completed",
        )
    ) or 0

    feedback = _feedback_summary(db, technician_id)

    distance = None
    if user.latitude is not None and technician.latitude is not None:
        distance = round(_distance_km(user.latitude, user.longitude, technician.latitude, technician.longitude), 2)

    return {
        **_technician_card(technician, distance, int(jobs_completed), feedback["avg_rating"]),
        **feedback,
    }


@router.get("/me/feedback")
def my_customer_feedback(
    db: Session = Depends(get_db),
    technician: User = Depends(require_roles("technician")),
):
    return _feedback_summary(db, technician.id)


@router.get("/me/skill-intelligence")
def my_skill_intelligence(
    db: Session = Depends(get_db),
    technician: User = Depends(require_roles("technician")),
):
    categories = (
        "washing_machine",
        "television",
        "refrigerator",
        "fan",
        "air_conditioner",
        "microwave_oven",
    )
    completed = dict(
        db.execute(
            select(RepairRequest.appliance_category, func.count(RepairRequest.id))
            .where(
                RepairRequest.assigned_technician_id == technician.id,
                RepairRequest.status == "completed",
            )
            .group_by(RepairRequest.appliance_category)
        ).all()
    )
    rows = db.execute(
        select(RepairRequest.appliance_category, Feedback.rating)
        .join(Feedback, Feedback.repair_id == RepairRequest.id)
        .where(RepairRequest.assigned_technician_id == technician.id)
        .where(
            Feedback.technician_id == technician.id,
            Feedback.customer_id == RepairRequest.customer_id,
            Feedback.rating.between(1, 5),
            RepairRequest.status == "completed",
        )
    ).all()
    ratings: dict[str, list[int]] = {}
    for category, rating in rows:
        ratings.setdefault(category, []).append(rating)
    return {
        "technician_id": technician.id,
        "declared_experience_years": technician.experience_years,
        "declared_appliances": technician.appliances or [],
        "available_days": technician.available_days or [],
        "categories": [
            {
                "appliance_category": category,
                "completed_repairs": int(completed.get(category, 0)),
                "feedback_count": len(ratings.get(category, [])),
                "average_rating": (
                    round(sum(ratings[category]) / len(ratings[category]), 1)
                    if ratings.get(category)
                    else None
                ),
                "evidence_sufficient_for_trend": int(completed.get(category, 0)) >= 5,
            }
            for category in categories
        ],
        "message": "Counts and feedback reflect recorded platform data; declared experience is shown separately.",
    }


@router.get("/saved")
def get_saved_technicians(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if user.role != "customer":
        raise HTTPException(status_code=403, detail="Only customers can view saved technicians.")
    saved_ids = user.saved_technicians or []
    results = []
    for tid in saved_ids:
        tech = db.get(User, tid)
        if tech and tech.role == "technician" and tech.is_active:
            jobs = db.scalar(select(func.count(RepairRequest.id)).where(
                RepairRequest.assigned_technician_id == tid, RepairRequest.status == "completed"
            )) or 0
            results.append(_technician_card(tech, None, int(jobs), None))
    return results


@router.post("/{technician_id}/save")
def save_technician(
    technician_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if user.role != "customer":
        raise HTTPException(status_code=403, detail="Only customers can save technicians.")
    tech = db.get(User, technician_id)
    if not tech or tech.role != "technician":
        raise HTTPException(status_code=404, detail="Technician not found.")
    saved = list(user.saved_technicians or [])
    if technician_id not in saved:
        saved.append(technician_id)
        user.saved_technicians = saved
        db.commit()
    return {"saved": True}


@router.delete("/{technician_id}/save")
def unsave_technician(
    technician_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if user.role != "customer":
        raise HTTPException(status_code=403, detail="Only customers can unsave technicians.")
    saved = [t for t in (user.saved_technicians or []) if t != technician_id]
    user.saved_technicians = saved
    db.commit()
    return {"saved": False}


@router.get("")
def browse_technicians(
    area: str = Query(min_length=1, max_length=160),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if user.role != "customer":
        raise HTTPException(status_code=403, detail="Only customers can browse technicians.")
    return [
        {"id": t.id, "name": t.name, "area": t.area}
        for t in db.scalars(
            select(User).where(
                User.role == "technician",
                User.is_active.is_(True),
                func.lower(User.area) == area.strip().lower(),
            ).order_by(User.name)
        )
    ]
