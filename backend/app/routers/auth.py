from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.auth import create_access_token, get_current_user, hash_password, verify_password
from app.database import get_db
from app.models import LoginLog, User
from app.routers.notifications import sync_active_test_notifications
from app.schemas import LoginRequest, RegisterRequest, TokenResponse, UserOut

router = APIRouter(prefix="/api/auth", tags=["Auth"])


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    username = payload.username.strip()
    if db.query(User).filter(User.username.ilike(username)).first():
        raise HTTPException(status_code=400, detail="Username is already taken.")
    email = payload.email.strip().lower() if payload.email and payload.email.strip() else None
    if email and db.query(User).filter(User.email.ilike(email)).first():
        raise HTTPException(status_code=400, detail="Email is already registered.")

    # Always force role='user' on public signup
    user = User(
        username=username,
        full_name=payload.full_name.strip(),
        email=email,
        password_hash=hash_password(payload.password),
        role="user",
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    db.add(
        LoginLog(
            user_id=user.id,
            ip_address=request.client.host if request.client else None,
            user_agent=(request.headers.get("user-agent") or "")[:250],
        )
    )
    db.commit()
    sync_active_test_notifications(db, user)

    token = create_access_token(user)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    identifier = payload.username.strip()
    user = (
        db.query(User)
        .filter((User.username.ilike(identifier)) | (User.email.ilike(identifier)))
        .first()
    )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
        )
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is disabled.")

    db.add(
        LoginLog(
            user_id=user.id,
            ip_address=request.client.host if request.client else None,
            user_agent=(request.headers.get("user-agent") or "")[:250],
        )
    )
    db.commit()
    sync_active_test_notifications(db, user)

    token = create_access_token(user)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)):
    return UserOut.model_validate(current_user)
