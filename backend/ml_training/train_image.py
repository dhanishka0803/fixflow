import json
import os
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

TRAINING_DIR = Path(__file__).resolve().parent
DATA_DIR = TRAINING_DIR / "data" / "images"
RESULTS_DIR = TRAINING_DIR / "results"
MODEL_PATH = Path(__file__).resolve().parents[1] / "app" / "ml" / "models" / "appliance_image_classifier.pth"
CLASSES = ("washing_machine", "refrigerator", "air_conditioner", "dishwasher", "other")
MIN_IMAGES_PER_CLASS = 10


def draw_confusion_matrix(matrix, labels, output: Path) -> None:
    cell = 94
    left = 175
    top = 70
    image = Image.new("RGB", (left + cell * len(labels) + 30, top + cell * len(labels) + 35), "white")
    draw = ImageDraw.Draw(image)
    font = ImageFont.load_default()
    draw.text((left, 24), "Appliance image classifier confusion matrix", fill="#202723", font=font)
    maximum = max(int(value) for row in matrix for value in row) or 1
    for row_index, label in enumerate(labels):
        draw.text((8, top + row_index * cell + 36), label, fill="#202723", font=font)
        draw.text((left + row_index * cell + 4, 48), label[:13], fill="#202723", font=font)
        for col_index, count in enumerate(matrix[row_index]):
            strength = int(235 - 100 * int(count) / maximum)
            x = left + col_index * cell
            y = top + row_index * cell
            draw.rectangle((x, y, x + cell - 2, y + cell - 2), fill=(strength, min(245, strength + 15), strength))
            draw.text((x + 40, y + 39), str(int(count)), fill="#092B25", font=font)
    image.save(output)


def main() -> None:
    if not DATA_DIR.is_dir():
        print(f"No image dataset found at {DATA_DIR}; no model was trained.")
        return
    counts = {
        label: sum(1 for path in (DATA_DIR / label).glob("*") if path.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"})
        if (DATA_DIR / label).is_dir()
        else 0
        for label in CLASSES
    }
    if any(count < MIN_IMAGES_PER_CLASS for count in counts.values()):
        print(
            "Image training skipped: add at least "
            f"{MIN_IMAGES_PER_CLASS} valid images to every class folder. Counts: {counts}"
        )
        return

    import torch
    from sklearn.metrics import accuracy_score, classification_report, confusion_matrix
    from sklearn.model_selection import train_test_split
    from torch import nn
    from torch.utils.data import DataLoader, Subset
    from torchvision import datasets, models, transforms

    image_extensions = {".jpg", ".jpeg", ".png", ".webp"}
    train_transform = transforms.Compose(
        [
            transforms.Resize((224, 224)),
            transforms.RandomHorizontalFlip(),
            transforms.ColorJitter(brightness=0.12, contrast=0.12, saturation=0.08),
            transforms.ToTensor(),
            transforms.Normalize((0.485, 0.456, 0.406), (0.229, 0.224, 0.225)),
        ]
    )
    validation_transform = transforms.Compose(
        [
            transforms.Resize((224, 224)),
            transforms.ToTensor(),
            transforms.Normalize((0.485, 0.456, 0.406), (0.229, 0.224, 0.225)),
        ]
    )
    indexed = datasets.ImageFolder(
        DATA_DIR,
        is_valid_file=lambda path: Path(path).suffix.lower() in image_extensions,
    )
    if tuple(indexed.classes) != tuple(sorted(CLASSES)):
        raise ValueError(f"Image folders must be exactly {sorted(CLASSES)}.")
    labels = indexed.targets
    train_indices, validation_indices = train_test_split(
        list(range(len(labels))),
        test_size=0.2,
        random_state=42,
        stratify=labels,
    )
    training = datasets.ImageFolder(
        DATA_DIR,
        transform=train_transform,
        is_valid_file=lambda path: Path(path).suffix.lower() in image_extensions,
    )
    validation = datasets.ImageFolder(
        DATA_DIR,
        transform=validation_transform,
        is_valid_file=lambda path: Path(path).suffix.lower() in image_extensions,
    )
    train_loader = DataLoader(Subset(training, train_indices), batch_size=16, shuffle=True, num_workers=0)
    validation_loader = DataLoader(Subset(validation, validation_indices), batch_size=16, shuffle=False, num_workers=0)

    weights = models.MobileNet_V2_Weights.DEFAULT
    network = models.mobilenet_v2(weights=weights)
    for parameter in network.features.parameters():
        parameter.requires_grad = False
    network.classifier[1] = nn.Linear(network.last_channel, len(CLASSES))
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    network.to(device)
    optimizer = torch.optim.AdamW(network.classifier.parameters(), lr=0.001)
    criterion = nn.CrossEntropyLoss()
    epochs = max(1, int(os.getenv("IMAGE_TRAINING_EPOCHS", "5")))
    for epoch in range(epochs):
        network.train()
        for images, targets in train_loader:
            images, targets = images.to(device), targets.to(device)
            optimizer.zero_grad()
            criterion(network(images), targets).backward()
            optimizer.step()
        print(f"Completed epoch {epoch + 1}/{epochs}")

    network.eval()
    actual, predicted = [], []
    with torch.inference_mode():
        for images, targets in validation_loader:
            output = network(images.to(device))
            predicted.extend(output.argmax(dim=1).cpu().tolist())
            actual.extend(targets.tolist())

    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    model_classes = list(indexed.classes)
    torch.save({"state_dict": network.cpu().state_dict(), "classes": model_classes}, MODEL_PATH)
    report = classification_report(
        actual, predicted, labels=list(range(len(model_classes))), target_names=model_classes,
        output_dict=True, zero_division=0,
    )
    matrix = confusion_matrix(actual, predicted, labels=list(range(len(model_classes))))
    accuracy = float(accuracy_score(actual, predicted))
    (RESULTS_DIR / "image_metrics.json").write_text(
        json.dumps({"accuracy": accuracy, "train_rows": len(train_indices), "test_rows": len(validation_indices)}, indent=2),
        encoding="utf-8",
    )
    (RESULTS_DIR / "image_classification_report.json").write_text(
        json.dumps(report, indent=2), encoding="utf-8"
    )
    (RESULTS_DIR / "image_classification_report.txt").write_text(
        classification_report(actual, predicted, labels=list(range(len(model_classes))), target_names=model_classes, zero_division=0),
        encoding="utf-8",
    )
    draw_confusion_matrix(matrix, model_classes, RESULTS_DIR / "image_confusion_matrix.png")
    print(f"Accuracy: {accuracy:.4f}")
    print(classification_report(actual, predicted, labels=list(range(len(model_classes))), target_names=model_classes, zero_division=0))
    print(f"Saved model: {MODEL_PATH}")
    print(f"Saved metrics and confusion matrix: {RESULTS_DIR}")


if __name__ == "__main__":
    main()
