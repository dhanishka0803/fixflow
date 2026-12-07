import csv
import json
from pathlib import Path

import joblib
from PIL import Image, ImageDraw, ImageFont
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix
from sklearn.model_selection import StratifiedGroupKFold

from .generate_symptoms import LABELS, main as generate_dataset

TRAINING_DIR = Path(__file__).resolve().parent
DATA_PATH = TRAINING_DIR / "data" / "symptoms.csv"
RESULTS_DIR = TRAINING_DIR / "results"
MODEL_PATH = Path(__file__).resolve().parents[1] / "app" / "ml" / "models" / "symptom_classifier.joblib"


def draw_confusion_matrix(matrix, labels, output: Path) -> None:
    cell = 78
    left = 210
    top = 70
    image = Image.new("RGB", (left + cell * len(labels) + 35, top + cell * len(labels) + 90), "white")
    draw = ImageDraw.Draw(image)
    font = ImageFont.load_default()
    draw.text((left, 24), "Symptom classifier confusion matrix", fill="#202723", font=font)
    maximum = max(int(value) for row in matrix for value in row) or 1
    for row_index, label in enumerate(labels):
        draw.text((8, top + row_index * cell + 30), label, fill="#202723", font=font)
        draw.text((left + row_index * cell + 2, 48), label[:12], fill="#202723", font=font)
        for col_index, count in enumerate(matrix[row_index]):
            strength = int(235 - 100 * int(count) / maximum)
            x = left + col_index * cell
            y = top + row_index * cell
            draw.rectangle((x, y, x + cell - 2, y + cell - 2), fill=(strength, min(245, strength + 15), strength))
            draw.text((x + 31, y + 31), str(int(count)), fill="#092B25", font=font)
    image.save(output)


def main() -> None:
    if not DATA_PATH.is_file():
        generate_dataset()

    with DATA_PATH.open(newline="", encoding="utf-8") as file:
        reader = csv.DictReader(file)
        if reader.fieldnames != ["text", "label"]:
            raise ValueError("symptoms.csv must have columns named text,label.")
        data = list(reader)
    if len(data) < 400:
        raise ValueError("symptoms.csv must contain at least 400 rows and columns named text,label.")
    if (
        {row["label"] for row in data} != set(LABELS)
        or any(not row["text"].strip() for row in data)
        or any(not row["label"].strip() for row in data)
    ):
        raise ValueError("symptoms.csv must contain non-empty text for all eight required labels.")

    texts = [row["text"] for row in data]
    labels = [row["label"] for row in data]
    groups = [text.split(". ", 1)[0] for text in texts]
    splitter = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=42)
    train_indices, test_indices = next(splitter.split(texts, labels, groups))
    train_text = [texts[index] for index in train_indices]
    test_text = [texts[index] for index in test_indices]
    train_labels = [labels[index] for index in train_indices]
    test_labels = [labels[index] for index in test_indices]
    vectorizer = TfidfVectorizer(ngram_range=(1, 2), min_df=1, sublinear_tf=True)
    train_vectors = vectorizer.fit_transform(train_text)
    test_vectors = vectorizer.transform(test_text)
    classifier = LogisticRegression(max_iter=1000, class_weight="balanced", random_state=42)
    classifier.fit(train_vectors, train_labels)
    predictions = classifier.predict(test_vectors)

    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump({"vectorizer": vectorizer, "classifier": classifier}, MODEL_PATH)
    report = classification_report(
        test_labels, predictions, labels=list(LABELS), output_dict=True, zero_division=0
    )
    matrix = confusion_matrix(test_labels, predictions, labels=list(LABELS))
    accuracy = float(accuracy_score(test_labels, predictions))
    (RESULTS_DIR / "symptom_metrics.json").write_text(
        json.dumps({"accuracy": accuracy, "train_rows": len(train_text), "test_rows": len(test_text)}, indent=2),
        encoding="utf-8",
    )
    (RESULTS_DIR / "symptom_classification_report.json").write_text(
        json.dumps(report, indent=2), encoding="utf-8"
    )
    (RESULTS_DIR / "symptom_classification_report.txt").write_text(
        classification_report(test_labels, predictions, labels=list(LABELS), zero_division=0),
        encoding="utf-8",
    )
    draw_confusion_matrix(matrix, LABELS, RESULTS_DIR / "symptom_confusion_matrix.png")
    print(f"Accuracy: {accuracy:.4f}")
    print(classification_report(test_labels, predictions, labels=list(LABELS), zero_division=0))
    print(f"Saved model: {MODEL_PATH}")
    print(f"Saved metrics and confusion matrix: {RESULTS_DIR}")


if __name__ == "__main__":
    main()
