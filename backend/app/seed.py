from sqlalchemy.orm import Session

from app.auth import hash_password
from app.config import settings
from app.models import User


def seed_admin(db: Session) -> None:
    admin_user = db.query(User).filter(User.username == settings.ADMIN_USERNAME).first()
    if not admin_user:
        if not settings.ADMIN_PASSWORD:
            return
        admin_user = User(
            username=settings.ADMIN_USERNAME,
            email="admin@examwala.local",
            full_name=settings.ADMIN_FULL_NAME,
            password_hash=hash_password(settings.ADMIN_PASSWORD),
            role="admin",
            is_active=True,
        )
        db.add(admin_user)
        db.commit()
    elif admin_user.role != "admin":
        admin_user.role = "admin"
        db.commit()
