import json
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import BACKEND_DIR, get_db
from ..dependencies import get_current_user, require_roles
from ..ml.image_classifier import predict as predict_image
from ..ml.similar_cases import find_similar_cases
from ..ml.symptom_classifier import predict as predict_symptom
from ..models import AIAnalysis, RepairRecord, RepairRequest, User
from ..schemas import AIAnalysisOut, SymptomSuggestionInput
from .repairs import _repair_for_customer, _repair_for_technician

router = APIRouter(prefix="/ai", tags=["AI analysis"])
DISCLAIMER = "AI suggestions are preliminary. A qualified technician must verify the actual fault."

# Appliance-specific safe checks — keyed by appliance_category then symptom
SAFE_CHECKS: dict[str, dict[str, list[str]]] = {
    "washing_machine": {
        "not_draining": [
            "If the drain filter is designed for user access, unplug the appliance first and consult its manual.",
            "Look for a visible kink in the external drain hose without disconnecting it.",
        ],
        "not_spinning": [
            "Unplug the appliance before checking the drum manually.",
            "Check whether the selected cycle includes a spin phase.",
            "Check the stated load limit in the user manual; do not reach into a moving drum.",
        ],
        "leaking": [
            "Look for visible drips around external hoses without disconnecting them.",
            "If a water shut-off valve is safely accessible, close it and keep clear of electrical outlets.",
        ],
        "not_starting": [
            "Check that the door closes normally and the cycle controls are set as intended.",
            "Do not remove panels or handle wiring.",
        ],
        "noisy": [
            "Stop the cycle if the noise is severe and note when it occurs.",
            "Check from outside that the appliance is on a stable floor; do not remove panels.",
        ],
    },
    "television": {
        "no_picture": [
            "Check that the power cable and HDMI/AV cables are firmly connected.",
            "Try a different input source using the remote.",
        ],
        "no_sound": [
            "Check the volume level and mute setting on the remote.",
            "Verify the audio output setting in the TV menu.",
        ],
        "not_turning_on": [
            "Check the power cable is firmly plugged in at both ends.",
            "Try the power button on the TV itself rather than the remote.",
        ],
        "flickering": [
            "Check that all cables are firmly connected.",
            "Note whether flickering occurs on all inputs or only one.",
        ],
        "lines_on_screen": [
            "Check whether lines appear on all inputs — this helps the technician identify the fault.",
            "Do not press or apply pressure to the screen.",
        ],
        "remote_not_working": [
            "Replace the remote batteries and check for obstructions between the remote and the TV sensor.",
        ],
    },
    "refrigerator": {
        "not_cooling": [
            "Check that the temperature setting has not been accidentally changed.",
            "Ensure the door seals are clean and closing fully.",
        ],
        "leaking": [
            "Check the drain pan at the bottom of the unit is not overflowing.",
            "Ensure the appliance is level so water drains correctly.",
        ],
        "noisy": [
            "Check that the appliance is level and not vibrating against a wall.",
            "Note whether the noise occurs during the compressor cycle.",
        ],
        "not_starting": [
            "Check the power cable and that the socket is working.",
            "Do not remove panels or handle internal components.",
        ],
    },
    "fan": {
        "not_spinning": [
            "Check the power cable and speed selector switch.",
            "Ensure the fan is not obstructed by debris.",
        ],
        "noisy": [
            "Check that the fan blades are clean and not bent.",
            "Ensure the fan is on a stable, level surface.",
        ],
        "not_starting": [
            "Check the power cable and wall socket.",
            "Try a different speed setting.",
        ],
    },
    "air_conditioner": {
        "not_cooling": [
            "Check that the temperature is set lower than the current room temperature.",
            "Ensure the air filter is not blocked — consult the manual for safe filter access.",
        ],
        "leaking": [
            "Check that the drain pipe is not blocked or kinked.",
            "Ensure the unit is level so condensate drains correctly.",
        ],
        "not_starting": [
            "Check the power cable and circuit breaker.",
            "Try the unit controls directly rather than the remote.",
        ],
        "noisy": [
            "Note whether the noise comes from the indoor or outdoor unit.",
            "Check that the unit is securely mounted.",
        ],
        "remote_not_working": [
            "Replace the remote batteries.",
            "Try the controls on the indoor unit directly.",
        ],
    },
    "microwave_oven": {
        "not_heating": [
            "Check that the door closes fully and the door latch is not damaged.",
            "Do not attempt to open or repair the microwave yourself — high-voltage capacitors are dangerous.",
        ],
        "not_starting": [
            "Check the power cable and that the door is fully closed.",
            "Check whether the child lock is active.",
        ],
        "sparking": [
            "Stop using the microwave immediately if sparking occurs.",
            "Do not attempt to use it again until a technician has inspected it.",
        ],
        "door_issue": [
            "Do not force the door open or closed.",
            "A damaged door seal is a safety issue — contact a technician.",
        ],
        "noisy": [
            "Note whether the noise occurs during heating or when the turntable rotates.",
        ],
    },
}


def _get_safe_checks(appliance_category: str, symptom: str) -> list[str]:
    """Return appliance-specific safe checks. Never mix appliance advice."""
    appliance_checks = SAFE_CHECKS.get(appliance_category, {})
    return appliance_checks.get(symptom, [])


def _authorized_repair(db: Session, request_id: int, user: User) -> RepairRequest:
    if user.role == "customer":
        return _repair_for_customer(db, request_id, user)
    if user.role == "technician":
        return _repair_for_technician(db, request_id, user, allow_unassigned=True)
    raise HTTPException(status_code=403, detail="You are not allowed to analyze this repair request.")


def _serialize_analysis(analysis: AIAnalysis) -> dict[str, Any]:
    return {
        "id": analysis.id,
        "request_id": analysis.repair_id,
        "available": analysis.available,
        "created_at": analysis.created_at,
        "observed": json.loads(analysis.observed),
        "symptom_analysis": json.loads(analysis.symptom_analysis),
        "image_analysis": json.loads(analysis.image_analysis),
        "similar_cases": json.loads(analysis.similar_cases),
        "safe_checks": json.loads(analysis.safe_checks),
        "disclaimer": analysis.disclaimer,
    }


@router.get("/analysis/{request_id}", response_model=AIAnalysisOut | None)
def latest_analysis(
    request_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    _authorized_repair(db, request_id, user)
    analysis = db.scalar(
        select(AIAnalysis)
        .where(AIAnalysis.repair_id == request_id)
        .order_by(AIAnalysis.created_at.desc(), AIAnalysis.id.desc())
        .limit(1)
    )
    if not analysis:
        return None
    result = _serialize_analysis(analysis)
    repair = _authorized_repair(db, request_id, user)
    result["similar_cases"] = find_similar_cases(db, repair)
    if user.role != "technician":
        result["symptom_analysis"] = {"available": False, "message": "Symptom suggestions are technician-only."}
    return result


@router.post("/analyze/{request_id}", response_model=AIAnalysisOut)
def analyze_request(
    request_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    repair = _authorized_repair(db, request_id, user)
    symptom_result = predict_symptom(f"{repair.symptom}. {repair.description}")
    photo_paths = json.loads(repair.photo_paths or "[]")
    image_results = []
    for photo_path in photo_paths:
        path = BACKEND_DIR / "uploads" / Path(photo_path).name
        image_results.append(predict_image(path) if path.is_file() else {"available": False})

    cases = find_similar_cases(db, repair)
    observed = {
        "appliance_category": repair.appliance_category,
        "brand": repair.brand,
        "model": repair.model,
        "age_years": repair.age_years,
        "reported_symptom": repair.symptom,
        "description": repair.description,
        "photo_count": len(photo_paths),
    }
    # Use appliance-specific safe checks — never cross-contaminate
    safe_checks = _get_safe_checks(repair.appliance_category, repair.symptom)

    analysis = AIAnalysis(
        repair_id=repair.id,
        available=bool(symptom_result.get("available")),
        observed=json.dumps(observed),
        symptom_analysis=json.dumps(symptom_result),
        image_analysis=json.dumps(image_results),
        similar_cases=json.dumps(cases),
        safe_checks=json.dumps(safe_checks),
        disclaimer=DISCLAIMER,
    )
    db.add(analysis)
    db.commit()
    db.refresh(analysis)
    result = _serialize_analysis(analysis)
    if user.role != "technician":
        result["symptom_analysis"] = {"available": False, "message": "Symptom suggestions are technician-only."}
    return result


@router.get("/similar-cases/{request_id}")
def similar_cases(
    request_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if user.role not in {"customer", "technician"}:
        raise HTTPException(status_code=403, detail="You are not allowed to view repair intelligence.")
    repair = _authorized_repair(db, request_id, user)
    return {"cases": find_similar_cases(db, repair)}


@router.get("/repair-patterns")
def repair_patterns(
    appliance_category: str,
    db: Session = Depends(get_db),
    _technician: User = Depends(require_roles("technician")),
):
    if appliance_category not in SAFE_CHECKS:
        raise HTTPException(status_code=422, detail="Unsupported appliance category.")
    records = db.execute(
        select(RepairRecord, RepairRequest)
        .join(RepairRequest, RepairRequest.id == RepairRecord.repair_id)
        .where(
            RepairRequest.appliance_category == appliance_category,
            RepairRequest.status == "completed",
        )
        .order_by(RepairRecord.completed_at.desc())
    ).all()
    if len(records) < 4:
        return {
            "available": False,
            "appliance_category": appliance_category,
            "completed_case_count": len(records),
            "message": "At least 4 completed repair records in this appliance category are needed before clustering.",
            "clusters": [],
        }

    from sklearn.cluster import KMeans
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.metrics import silhouette_score

    documents = [
        " ".join(
            value.strip()
            for value in (
                request.symptom,
                request.description,
                record.diagnosis,
                record.work_performed,
                record.parts_used or "",
                request.brand or "",
            )
            if value and value.strip()
        )
        for record, request in records
    ]
    vectorizer = TfidfVectorizer(ngram_range=(1, 2), min_df=1)
    matrix = vectorizer.fit_transform(documents)
    best: tuple[float, list[int], int] | None = None
    for cluster_count in range(2, min(8, len(records) - 1) + 1):
        labels = KMeans(n_clusters=cluster_count, random_state=42, n_init=10).fit_predict(matrix)
        if len(set(labels)) < 2:
            continue
        score = float(silhouette_score(matrix, labels))
        if best is None or score > best[0]:
            best = (score, labels.tolist(), cluster_count)
    if best is None or best[0] <= 0:
        return {
            "available": False,
            "appliance_category": appliance_category,
            "completed_case_count": len(records),
            "message": "The recorded cases do not form meaningfully separated clusters.",
            "clusters": [],
        }

    feature_names = vectorizer.get_feature_names_out()
    clusters = []
    for index in range(best[2]):
        member_rows = [row for row, label in enumerate(best[1]) if label == index]
        if not member_rows:
            continue
        mean_weights = matrix[member_rows].mean(axis=0).A1
        top_terms = [
            str(feature_names[term_index])
            for term_index in mean_weights.argsort()[::-1]
            if mean_weights[term_index] > 0
        ][:5]
        clusters.append({
            "cluster": index + 1,
            "case_count": len(member_rows),
            "common_terms": top_terms,
        })

    return {
        "available": True,
        "appliance_category": appliance_category,
        "completed_case_count": len(records),
        "evaluation": {"method": "silhouette score", "score": round(best[0], 4)},
        "cluster_count": best[2],
        "clusters": clusters,
        "disclaimer": "Clusters describe recorded repair patterns, not confirmed diagnoses.",
    }


@router.post("/symptom")
def suggest_symptom(
    payload: SymptomSuggestionInput,
    db: Session = Depends(get_db),
    technician: User = Depends(require_roles("technician")),
):
    repair = _repair_for_technician(db, payload.request_id, technician, allow_unassigned=True)
    result = predict_symptom(f"{repair.symptom}. {repair.description}")
    return {
        "request_id": repair.id,
        "available": bool(result.get("available")),
        "suggested_symptom": result.get("label"),
        "confidence": result.get("confidence"),
        "top_3": result.get("top_3", []),
    }
