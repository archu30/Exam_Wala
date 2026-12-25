from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import Notification, Test, TestAttempt, User

router = APIRouter(prefix="/api/notifications", tags=["Notifications"])


def sync_active_test_notifications(db: Session, user: User) -> None:
    """
    Ensures every student sees notifications for all currently active tests
    they have not completed yet — even if they signed up AFTER the test was published.
    """
    if user.role != "user":
        return
    active_tests = db.query(Test).filter(Test.status == "active").all()
    if not active_tests:
        return

    created_any = False
    for test in active_tests:
        completed = (
            db.query(TestAttempt)
            .filter(
                TestAttempt.test_id == test.id,
                TestAttempt.user_id == user.id,
                TestAttempt.status == "graded",
            )
            .first()
        )
        if completed:
            continue
        exists = (
            db.query(Notification)
            .filter(Notification.user_id == user.id, Notification.test_id == test.id)
            .first()
        )
        if not exists:
            db.add(
                Notification(
                    user_id=user.id,
                    test_id=test.id,
                    title=f"New Test Live: {test.title}",
                    message=f"Time: {test.duration_minutes} mins | Total Marks: {test.total_marks}. Full-screen test — 1 chance only.",
                    is_read=False,
                )
            )
            created_any = True
    if created_any:
        db.commit()


@router.get("")
def list_notifications(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sync_active_test_notifications(db, current_user)
    rows = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc())
        .limit(50)
        .all()
    )
    unread_count = sum(1 for n in rows if not n.is_read)
    return {
        "unread_count": unread_count,
        "items": [
            {
                "id": n.id,
                "test_id": n.test_id,
                "title": n.title,
                "message": n.message,
                "is_read": n.is_read,
                "created_at": n.created_at,
            }
            for n in rows
        ],
    }


@router.patch("/{notification_id}/read")
def mark_read(
    notification_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = (
        db.query(Notification)
        .filter(Notification.id == notification_id, Notification.user_id == current_user.id)
        .first()
    )
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found.")
    notif.is_read = True
    db.commit()
    return {"message": "Marked as read."}


@router.patch("/read-all")
def mark_all_read(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id, Notification.is_read.is_(False))
        .update({"is_read": True})
    )
    db.commit()
    return {"message": "All notifications marked as read."}
