from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..dependencies import get_current_user
from ..models import RepairRequest, SparePart, User
from ..parts import compatibility_for
from ..schemas import SparePartInput, SparePartOut
from .repairs import _repair_for_customer, _repair_for_technician

router = APIRouter(prefix="/parts", tags=["spare parts"])


@router.get("/search")
def search_parts(
    query: str = Query(default="", max_length=160),
    repair_id: int | None = Query(default=None, gt=0),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    repair = None
    if user.role not in {"customer", "technician"}:
        raise HTTPException(status_code=403, detail="You are not allowed to search the parts catalogue.")
    if repair_id is not None:
        if user.role == "customer":
            repair = _repair_for_customer(db, repair_id, user)
        elif user.role == "technician":
            repair = _repair_for_technician(db, repair_id, user, allow_unassigned=True)

    term = query.strip()
    if len(term) < 2:
        return []
    pattern = f"%{term}%"
    parts = db.scalars(
        select(SparePart)
        .where(
            or_(
                SparePart.name.ilike(pattern),
                SparePart.part_number.ilike(pattern),
                SparePart.brand.ilike(pattern),
                SparePart.model.ilike(pattern),
            )
        )
        .order_by(SparePart.name, SparePart.part_number)
        .limit(50)
    )
    return [
        {
            **SparePartOut.model_validate(part).model_dump(),
            "compatibility": compatibility_for(part, repair),
        }
        for part in parts
    ]
