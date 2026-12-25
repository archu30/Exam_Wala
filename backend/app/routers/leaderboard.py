from datetime import datetime, timezone
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import Test, TestAttempt, User

router = APIRouter(prefix="/api/leaderboard", tags=["Leaderboard"])


def _to_utc(dt: Optional[datetime]) -> datetime:
    if dt is None:
        return datetime.now(timezone.utc)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


@router.get("")
def get_leaderboard(
    test_id: Optional[int] = Query(default=None),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Accessible to BOTH Admin and Users so everyone can view all students' results on the Dashboard.
    Tie-breaker rule:
      1. total_score DESC (higher marks wins)
      2. time_taken_seconds ASC (faster completion wins)
      3. submitted_at ASC (earlier submission wins)
    """
    tests = db.query(Test).filter(Test.status.in_(["active", "closed"])).order_by(Test.created_at.desc()).all()
    tests_meta = [
        {
            "id": t.id,
            "title": t.title,
            "total_marks": t.total_marks,
            "duration_minutes": t.duration_minutes,
            "status": t.status,
        }
        for t in tests
    ]

    entries: List[dict] = []
    if test_id:
        test = db.query(Test).filter(Test.id == test_id).first()
        if not test:
            return {"tests": tests_meta, "selected_test_id": test_id, "top_three": [], "all_results": []}

        rows = (
            db.query(TestAttempt, User)
            .join(User, TestAttempt.user_id == User.id)
            .filter(TestAttempt.test_id == test_id, TestAttempt.status == "graded")
            .order_by(
                TestAttempt.total_score.desc(),
                TestAttempt.time_taken_seconds.asc(),
                TestAttempt.submitted_at.asc(),
            )
            .all()
        )
        for idx, (att, student) in enumerate(rows, start=1):
            pct = round((att.total_score / test.total_marks) * 100.0, 2) if test.total_marks > 0 else 0.0
            entries.append(
                {
                    "rank": idx,
                    "user_id": student.id,
                    "username": student.username,
                    "full_name": student.full_name,
                    "test_id": test.id,
                    "test_title": test.title,
                    "mcq_score": att.mcq_score,
                    "written_score": att.written_score,
                    "total_score": att.total_score,
                    "max_marks": test.total_marks,
                    "percentage": pct,
                    "time_taken_seconds": att.time_taken_seconds or 0,
                    "tests_attempted": 1,
                    "termination_reason": att.termination_reason,
                    "submitted_at": att.submitted_at,
                }
            )
    else:
        # Overall leaderboard across all graded tests
        rows = (
            db.query(TestAttempt, User, Test)
            .join(User, TestAttempt.user_id == User.id)
            .join(Test, TestAttempt.test_id == Test.id)
            .filter(TestAttempt.status == "graded")
            .all()
        )
        agg: Dict[int, dict] = {}
        for att, student, test in rows:
            if student.id not in agg:
                agg[student.id] = {
                    "user_id": student.id,
                    "username": student.username,
                    "full_name": student.full_name,
                    "total_score": 0.0,
                    "max_marks": 0.0,
                    "time_taken_seconds": 0,
                    "tests_attempted": 0,
                    "last_submitted_at": _to_utc(att.submitted_at),
                }
            item = agg[student.id]
            item["total_score"] = round(item["total_score"] + float(att.total_score), 2)
            item["max_marks"] = round(item["max_marks"] + float(test.total_marks), 2)
            item["time_taken_seconds"] += int(att.time_taken_seconds or 0)
            item["tests_attempted"] += 1
            sub_utc = _to_utc(att.submitted_at)
            if sub_utc > item["last_submitted_at"]:
                item["last_submitted_at"] = sub_utc

        sorted_items = sorted(
            agg.values(),
            key=lambda x: (-x["total_score"], x["time_taken_seconds"], x["last_submitted_at"]),
        )
        for idx, item in enumerate(sorted_items, start=1):
            pct = round((item["total_score"] / item["max_marks"]) * 100.0, 2) if item["max_marks"] > 0 else 0.0
            entries.append(
                {
                    "rank": idx,
                    "user_id": item["user_id"],
                    "username": item["username"],
                    "full_name": item["full_name"],
                    "test_id": None,
                    "test_title": "Overall",
                    "total_score": item["total_score"],
                    "max_marks": item["max_marks"],
                    "percentage": pct,
                    "time_taken_seconds": item["time_taken_seconds"],
                    "tests_attempted": item["tests_attempted"],
                    "termination_reason": None,
                    "submitted_at": item["last_submitted_at"],
                }
            )

    return {
        "tests": tests_meta,
        "selected_test_id": test_id,
        "top_three": entries[:3],
        "all_results": entries,
    }
