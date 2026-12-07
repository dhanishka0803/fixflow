import hashlib
import os
import secrets
import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..dependencies import get_current_user
from ..models import PasswordResetToken, User
from ..schemas import (
    AuthOut,
    LoginInput,
    PasswordResetInput,
    PasswordResetRequest,
    UserCreate,
    UserOut,
    UserProfileUpdate,
)
from ..security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["authentication"])

RESET_TOKEN_LIFETIME = timedelta(minutes=30)


def validate_smtp_settings():
    if not os.getenv("SMTP_HOST", "").strip() or not os.getenv("SMTP_FROM_EMAIL", "").strip():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Password reset email is not configured. Set SMTP_HOST and SMTP_FROM_EMAIL in backend/.env.",
        )
    username = os.getenv("SMTP_USERNAME", "").strip()
    password = os.getenv("SMTP_PASSWORD", "")
    if bool(username) != bool(password):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Configure both SMTP_USERNAME and SMTP_PASSWORD in backend/.env.",
        )


def send_password_reset_email(email: str, link: str):
    validate_smtp_settings()
    host = os.getenv("SMTP_HOST", "").strip()
    sender = os.getenv("SMTP_FROM_EMAIL", "").strip()

    message = EmailMessage()
    message["Subject"] = "Reset your FixFlow password"
    message["From"] = sender
    message["To"] = email
    message.set_content(
        f"Use this link within 30 minutes to reset your FixFlow password:\n\n{link}\n\n"
        "If you did not request this, you can ignore this email."
    )

    try:
        with smtplib.SMTP(host, int(os.getenv("SMTP_PORT", "587")), timeout=15) as server:
            server.starttls()
            username = os.getenv("SMTP_USERNAME", "").strip()
            password = os.getenv("SMTP_PASSWORD", "")
            if username or password:
                server.login(username, password)
            server.send_message(message)
    except (OSError, smtplib.SMTPException, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not send the password reset email. Check the SMTP settings in backend/.env.",
        ) from exc


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register(payload: UserCreate, db: Session = Depends(get_db)):
    email = str(payload.email).strip().lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    user = User(
        name=payload.name.strip(),
        email=email,
        password_hash=hash_password(payload.password),
        role=payload.role,
        phone=payload.phone,
        area=payload.area.strip() if payload.area else None,
        district=payload.district.strip() if payload.district else None,
        town=payload.town.strip() if payload.town else None,
        latitude=payload.latitude,
        longitude=payload.longitude,
        service_radius_km=payload.service_radius_km,
        bio=payload.bio.strip() if payload.bio else None,
        available_days=payload.available_days,
        languages=payload.languages,
        experience_years=payload.experience_years,
        appliances=payload.appliances,
        technician_status=None,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.post("/login", response_model=AuthOut)
def login(payload: LoginInput, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == str(payload.email).strip().lower()))
    if not user or not user.is_active or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    return {"access_token": create_access_token(str(user.id)), "user": user}


@router.post("/forgot-password")
def forgot_password(payload: PasswordResetRequest, db: Session = Depends(get_db)):
    validate_smtp_settings()
    user = db.scalar(select(User).where(User.email == str(payload.email).strip().lower()))
    if not user or not user.is_active:
        return {"message": "If an active account exists for that email, a reset link has been sent."}

    db.execute(delete(PasswordResetToken).where(PasswordResetToken.user_id == user.id))
    token = secrets.token_urlsafe(32)
    reset = PasswordResetToken(
        user_id=user.id,
        token_hash=hashlib.sha256(token.encode()).hexdigest(),
        expires_at=datetime.now(timezone.utc) + RESET_TOKEN_LIFETIME,
    )
    db.add(reset)
    db.commit()
    frontend_url = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
    link = f"{frontend_url}/reset-password?token={quote(token)}"
    try:
        send_password_reset_email(user.email, link)
    except HTTPException:
        db.delete(reset)
        db.commit()
        raise
    return {"message": "If an active account exists for that email, a reset link has been sent."}


@router.post("/reset-password")
def reset_password(payload: PasswordResetInput, db: Session = Depends(get_db)):
    token_hash = hashlib.sha256(payload.token.encode()).hexdigest()
    reset = db.scalar(
        select(PasswordResetToken).where(
            PasswordResetToken.token_hash == token_hash,
            PasswordResetToken.used_at.is_(None),
        )
    )
    now = datetime.now(timezone.utc)
    if not reset or reset.expires_at.replace(tzinfo=timezone.utc) <= now:
        raise HTTPException(status_code=400, detail="This password reset link is invalid or expired.")

    user = db.get(User, reset.user_id)
    if not user or not user.is_active:
        raise HTTPException(status_code=400, detail="This password reset link is invalid or expired.")

    user.password_hash = hash_password(payload.password)
    reset.used_at = now
    db.commit()
    return {"message": "Your password has been reset. You can now sign in."}


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user


@router.patch("/profile", response_model=UserOut)
def update_profile(
    payload: UserProfileUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    changes = payload.model_dump(exclude_unset=True)
    if user.role == "customer" and any(
        key in changes
        for key in ("service_radius_km", "bio", "available_days", "languages", "experience_years", "appliances")
    ):
        raise HTTPException(status_code=403, detail="Technician profile fields are not available to customers.")
    if user.role == "technician" and any(key in changes for key in ("latitude", "longitude")):
        if ("latitude" in changes) != ("longitude" in changes):
            raise HTTPException(status_code=422, detail="Latitude and longitude must be updated together.")
    for key, value in changes.items():
        if key in {"area", "district", "town", "bio"} and isinstance(value, str):
            value = value.strip() or None
        setattr(user, key, value)
    db.commit()
    db.refresh(user)
    return user
