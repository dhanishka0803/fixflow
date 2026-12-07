from functools import lru_cache
from pathlib import Path

MODEL_PATH = Path(__file__).resolve().parent / "models" / "appliance_image_classifier.pth"
CONFIDENCE_THRESHOLD = 0.6


def confidence_label(label: str, confidence: float) -> str:
    return label if confidence >= CONFIDENCE_THRESHOLD else "uncertain"


@lru_cache(maxsize=1)
def _load_model():
    import torch
    from torch import nn
    from torchvision import models

    checkpoint = torch.load(MODEL_PATH, map_location="cpu", weights_only=True)
    network = models.mobilenet_v2(weights=None)
    network.classifier[1] = nn.Linear(network.last_channel, len(checkpoint["classes"]))
    network.load_state_dict(checkpoint["state_dict"])
    network.eval()
    return network, checkpoint["classes"]


def predict(image_path: str | Path) -> dict:
    if not MODEL_PATH.is_file():
        return {"available": False}

    import torch
    from PIL import Image, ImageOps
    from torchvision import transforms

    network, classes = _load_model()
    image = ImageOps.exif_transpose(Image.open(image_path)).convert("RGB")
    transform = transforms.Compose(
        [
            transforms.Resize((224, 224)),
            transforms.ToTensor(),
            transforms.Normalize(mean=(0.485, 0.456, 0.406), std=(0.229, 0.224, 0.225)),
        ]
    )
    with torch.inference_mode():
        probabilities = torch.softmax(network(transform(image).unsqueeze(0)), dim=1)[0]
    confidence, index = torch.max(probabilities, dim=0)
    value = float(confidence)
    predicted = classes[int(index)]
    return {
        "available": True,
        "label": confidence_label(predicted, value),
        "confidence": round(value, 4),
    }
