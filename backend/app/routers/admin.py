from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.auth import require_admin
from app.database import get_db
from app.models import LoginLog, Note, PDFDocument, Test, TestAttempt, User, YouTubeVideo

router = APIRouter(prefix="/api/admin", tags=["Admin"])


@router.get("/stats")
def get_admin_stats(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return {
        "total_students": db.query(User).filter(User.role == "user").count(),
        "total_notes": db.query(Note).count(),
        "total_pdfs": db.query(PDFDocument).count(),
        "total_videos": db.query(YouTubeVideo).count(),
        "total_tests": db.query(Test).count(),
        "active_tests": db.query(Test).filter(Test.status == "active").count(),
        "total_attempts": db.query(TestAttempt).filter(TestAttempt.status == "graded").count(),
        "total_logins": (
            db.query(LoginLog)
            .join(User, LoginLog.user_id == User.id)
            .filter(User.role == "user")
            .count()
        ),
    }


@router.get("/users")
def list_users(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    users = db.query(User).filter(User.role == "user").order_by(User.created_at.desc()).all()
    results = []
    for u in users:
        login_count = db.query(LoginLog).filter(LoginLog.user_id == u.id).count()
        last_login = (
            db.query(func.max(LoginLog.logged_in_at))
            .filter(LoginLog.user_id == u.id)
            .scalar()
        )
        attempts_count = (
            db.query(TestAttempt)
            .filter(TestAttempt.user_id == u.id, TestAttempt.status == "graded")
            .count()
        )
        results.append(
            {
                "id": u.id,
                "username": u.username,
                "full_name": u.full_name,
                "email": u.email,
                "role": u.role,
                "is_active": u.is_active,
                "created_at": u.created_at,
                "login_count": login_count,
                "last_login": last_login,
                "tests_attempted": attempts_count,
            }
        )
    return results


@router.get("/login-logs")
def list_login_logs(
    limit: int = 100,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(LoginLog, User)
        .join(User, LoginLog.user_id == User.id)
        .filter(User.role == "user")
        .order_by(LoginLog.logged_in_at.desc())
        .limit(min(limit, 300))
        .all()
    )
    return [
        {
            "id": log.id,
            "user_id": user.id,
            "username": user.username,
            "full_name": user.full_name,
            "role": user.role,
            "logged_in_at": log.logged_in_at,
            "ip_address": log.ip_address,
            "user_agent": log.user_agent,
        }
        for log, user in rows
    ]
