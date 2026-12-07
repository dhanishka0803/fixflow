from functools import lru_cache
from pathlib import Path

import joblib

MODEL_PATH = Path(__file__).resolve().parent / "models" / "symptom_classifier.joblib"


@lru_cache(maxsize=1)
def _load_model():
    return joblib.load(MODEL_PATH)


def predict(text: str) -> dict:
    if not MODEL_PATH.is_file():
        return {"available": False}

    model = _load_model()
    probabilities = model["classifier"].predict_proba(model["vectorizer"].transform([text]))[0]
    classes = model["classifier"].classes_
    ranked = sorted(
        (
            {"label": str(label), "confidence": round(float(probability), 4)}
            for label, probability in zip(classes, probabilities)
        ),
        key=lambda item: item["confidence"],
        reverse=True,
    )
    return {
        "available": True,
        "label": ranked[0]["label"],
        "confidence": ranked[0]["confidence"],
        "top_3": ranked[:3],
    }
