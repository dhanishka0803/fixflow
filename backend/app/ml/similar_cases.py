from sqlalchemy import select
from sqlalchemy.orm import Session
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from ..models import RepairRecord, RepairRequest


def find_similar_cases(db: Session, repair: RepairRequest, limit: int = 3) -> list[dict]:
    records = db.execute(
        select(RepairRecord, RepairRequest)
        .join(RepairRequest, RepairRequest.id == RepairRecord.repair_id)
        .where(
            RepairRequest.id != repair.id,
            RepairRequest.status == "completed",
            RepairRequest.appliance_category == repair.appliance_category,
        )
        .order_by(RepairRecord.completed_at.desc())
    ).all()
    if not records:
        return []

    def request_text(request: RepairRequest) -> str:
        return " ".join(
            value.strip()
            for value in (request.symptom, request.description, request.brand or "")
            if value and value.strip()
        )

    query = request_text(repair)
    documents = [request_text(candidate) for _, candidate in records]
    vectorizer = TfidfVectorizer(ngram_range=(1, 2))
    matrix = vectorizer.fit_transform([query, *documents])
    scores = cosine_similarity(matrix[0:1], matrix[1:]).ravel()
    analyzer = vectorizer.build_analyzer()
    query_terms = set(analyzer(query))
    ranked_indices = scores.argsort()[::-1][:limit]

    results = []
    for index in ranked_indices:
        if scores[int(index)] <= 0:
            continue
        record, candidate = records[int(index)]
        matched = query_terms.intersection(analyzer(documents[int(index)]))
        results.append(
            {
                "case_reference": f"Completed repair case {len(results) + 1}",
                "appliance_category": candidate.appliance_category,
                "brand": candidate.brand,
                "symptom": candidate.symptom,
                "similarity": round(float(scores[int(index)]), 4),
                "matched_words": sorted(matched)[:8],
                "diagnosis": record.diagnosis,
                "work_performed": record.work_performed,
                "parts_used": record.parts_used,
            }
        )
    return results
