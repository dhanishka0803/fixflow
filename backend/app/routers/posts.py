import json
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import BACKEND_DIR, get_db
from ..dependencies import get_current_user, require_roles
from ..models import Feedback, Post, RepairRequest, User

router = APIRouter(prefix="/posts", tags=["posts"])
UPLOAD_DIR = BACKEND_DIR / "uploads"
MAX_MEDIA_BYTES = 20 * 1024 * 1024  # 20 MB
ALLOWED_APPLIANCES = {
    "washing_machine", "television", "refrigerator",
    "fan", "air_conditioner", "microwave_oven",
}


def _serialize_post(post: Post, avg_rating: float | None = None, review_count: int = 0) -> dict:
    return {
        "id": post.id,
        "technician_id": post.technician_id,
        "technician_name": post.technician.name,
        "technician_district": post.technician.district,
        "technician_town": post.technician.town,
        "technician_experience": post.technician.experience_years,
        "technician_appliances": post.technician.appliances or [],
        "avg_rating": avg_rating,
        "review_count": review_count,
        "caption": post.caption,
        "appliance_category": post.appliance_category,
        "work_description": post.work_description,
        "media_urls": json.loads(post.media_urls or "[]"),
        "created_at": post.created_at,
    }


def _tech_stats(db: Session, technician_id: int) -> tuple[float | None, int]:
    ratings = db.scalars(
        select(Feedback.rating).where(
            Feedback.repair_id.in_(
                select(RepairRequest.id).where(RepairRequest.assigned_technician_id == technician_id)
            )
        )
    ).all()
    if not ratings:
        return None, 0
    return round(sum(ratings) / len(ratings), 1), len(ratings)


async def _store_media(files: list[UploadFile]) -> list[str]:
    if len(files) > 5:
        raise HTTPException(status_code=400, detail="Upload no more than 5 files per post.")
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    stored: list[Path] = []
    urls: list[str] = []
    try:
        from PIL import Image, UnidentifiedImageError
        for upload in files:
            data = await upload.read(MAX_MEDIA_BYTES + 1)
            if len(data) > MAX_MEDIA_BYTES:
                raise HTTPException(status_code=413, detail="Each file must be 20 MB or smaller.")
            if not data:
                raise HTTPException(status_code=400, detail="Uploaded files cannot be empty.")
            # Try image first
            try:
                img = Image.open(__import__("io").BytesIO(data))
                img.verify()
                ext = {
                    "JPEG": ".jpg", "PNG": ".png", "WEBP": ".webp",
                }.get(img.format)
                if not ext:
                    raise HTTPException(status_code=400, detail="Use JPEG, PNG, or WebP images.")
            except (UnidentifiedImageError, OSError):
                # Accept video by content-type
                ct = (upload.content_type or "").lower()
                if ct not in {"video/mp4", "video/webm", "video/quicktime"}:
                    raise HTTPException(status_code=400, detail="Use JPEG, PNG, WebP, MP4, or WebM files.")
                ext = ".mp4" if "mp4" in ct else (".webm" if "webm" in ct else ".mov")
            filename = f"{uuid.uuid4().hex}{ext}"
            path = UPLOAD_DIR / filename
            path.write_bytes(data)
            stored.append(path)
            urls.append(f"/uploads/{filename}")
    except Exception:
        for p in stored:
            p.unlink(missing_ok=True)
        raise
    return urls


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_post(
    caption: str = Form(..., min_length=1, max_length=2000),
    appliance_category: str = Form(...),
    work_description: str | None = Form(default=None, max_length=3000),
    media: list[UploadFile] = File(default=[]),
    db: Session = Depends(get_db),
    technician: User = Depends(require_roles("technician")),
):
    if appliance_category not in ALLOWED_APPLIANCES:
        raise HTTPException(status_code=400, detail="Choose a valid appliance category.")
    media_urls = await _store_media(media)
    post = Post(
        technician_id=technician.id,
        caption=caption.strip(),
        appliance_category=appliance_category,
        work_description=work_description.strip() if work_description else None,
        media_urls=json.dumps(media_urls),
    )
    db.add(post)
    db.commit()
    db.refresh(post)
    avg, count = _tech_stats(db, technician.id)
    return _serialize_post(post, avg, count)


@router.get("")
def list_posts(
    appliance: str | None = Query(default=None),
    technician_id: int | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    query = select(Post).order_by(Post.created_at.desc())
    if appliance:
        query = query.where(Post.appliance_category == appliance)
    if technician_id:
        query = query.where(Post.technician_id == technician_id)
    posts = db.scalars(query.offset(offset).limit(limit)).all()
    result = []
    for post in posts:
        avg, count = _tech_stats(db, post.technician_id)
        result.append(_serialize_post(post, avg, count))
    return result


@router.get("/{post_id}")
def get_post(post_id: int, db: Session = Depends(get_db)):
    post = db.get(Post, post_id)
    if not post:
        raise HTTPException(status_code=404, detail="Post not found.")
    avg, count = _tech_stats(db, post.technician_id)
    return _serialize_post(post, avg, count)


@router.delete("/{post_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_post(
    post_id: int,
    db: Session = Depends(get_db),
    technician: User = Depends(require_roles("technician")),
):
    post = db.get(Post, post_id)
    if not post:
        raise HTTPException(status_code=404, detail="Post not found.")
    if post.technician_id != technician.id:
        raise HTTPException(status_code=403, detail="You can only delete your own posts.")
    for url in json.loads(post.media_urls or "[]"):
        (UPLOAD_DIR / Path(url).name).unlink(missing_ok=True)
    db.delete(post)
    db.commit()


@router.get("/media/{filename}")
def serve_post_media(filename: str, db: Session = Depends(get_db)):
    safe = Path(filename).name
    path = UPLOAD_DIR / safe
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Media not found.")
    return FileResponse(path)
