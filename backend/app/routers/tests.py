import json
from datetime import datetime, timezone
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import get_current_user, require_admin
from app.database import get_db
from app.models import (
    AttemptAnswer,
    Notification,
    PDFDocument,
    Question,
    Test,
    TestAttempt,
    User,
)
from app.schemas import (
    ExplainQuestionRequest,
    GenerateQuestionsRequest,
    OverrideMarksRequest,
    TestCreate,
    TestSubmitRequest,
    TestUpdate,
)
from app.services.llm import (
    explain_answer_with_web,
    generate_questions_with_llm,
    grade_written_answer,
    web_search,
)
from app.services.rag import search_study_material

router = APIRouter(prefix="/api", tags=["Tests"])


def _to_utc(dt: Optional[datetime]) -> datetime:
    if dt is None:
        return datetime.now(timezone.utc)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _serialize_question(q: Question, include_answer: bool = False) -> dict:
    options = None
    if q.options_json:
        try:
            options = json.loads(q.options_json)
        except Exception:
            options = []
    data = {
        "id": q.id,
        "type": q.type,
        "question_text": q.question_text,
        "options": options,
        "marks": q.marks,
        "order_index": q.order_index,
    }
    if include_answer:
        data["correct_answer"] = q.correct_answer
        data["grading_rubric"] = q.grading_rubric or ""
    return data


def _serialize_test_summary(test: Test, user: User, db: Session) -> dict:
    attempt = (
        db.query(TestAttempt)
        .filter(TestAttempt.test_id == test.id, TestAttempt.user_id == user.id)
        .first()
    )
    attempts_count = (
        db.query(TestAttempt)
        .filter(TestAttempt.test_id == test.id, TestAttempt.status == "graded")
        .count()
    )
    source_pdf_title = None
    if test.source_pdf_id:
        pdf = db.query(PDFDocument).filter(PDFDocument.id == test.source_pdf_id).first()
        source_pdf_title = pdf.title if pdf else None

    return {
        "id": test.id,
        "title": test.title,
        "description": test.description or "",
        "duration_minutes": test.duration_minutes,
        "total_marks": test.total_marks,
        "status": test.status,
        "source_pdf_id": test.source_pdf_id,
        "source_pdf_title": source_pdf_title,
        "question_count": len(test.questions),
        "attempts_count": attempts_count,
        "published_at": test.published_at,
        "created_at": test.created_at,
        "my_attempt": {
            "id": attempt.id,
            "status": attempt.status,
            "total_score": attempt.total_score,
            "mcq_score": attempt.mcq_score,
            "written_score": attempt.written_score,
            "time_taken_seconds": attempt.time_taken_seconds,
            "termination_reason": attempt.termination_reason,
            "submitted_at": attempt.submitted_at,
        }
        if attempt
        else None,
    }


def _build_result_payload(attempt: TestAttempt, test: Test, db: Session) -> dict:
    answers = db.query(AttemptAnswer).filter(AttemptAnswer.attempt_id == attempt.id).all()
    answer_by_q: Dict[int, AttemptAnswer] = {a.question_id: a for a in answers}

    breakdown = []
    for q in test.questions:
        ans = answer_by_q.get(q.id)
        options = None
        if q.options_json:
            try:
                options = json.loads(q.options_json)
            except Exception:
                options = []
        exp_sources = []
        if q.explanation_sources_json:
            try:
                exp_sources = json.loads(q.explanation_sources_json)
            except Exception:
                exp_sources = []
        exp_sources_en = []
        if q.explanation_sources_en_json:
            try:
                exp_sources_en = json.loads(q.explanation_sources_en_json)
            except Exception:
                exp_sources_en = []
        breakdown.append(
            {
                "answer_id": ans.id if ans else None,
                "question_id": q.id,
                "type": q.type,
                "question_text": q.question_text,
                "options": options,
                "correct_answer": q.correct_answer,
                "marks": q.marks,
                "user_answer": ans.user_answer if ans else "",
                "is_correct": ans.is_correct if ans else False,
                "awarded_marks": ans.awarded_marks if ans else 0.0,
                "llm_feedback": ans.llm_feedback if ans else "No answer submitted.",
                "admin_override": ans.admin_override if ans else False,
                "explanation": q.explanation or "",
                "explanation_sources": exp_sources,
                "explanation_en": q.explanation_en or "",
                "explanation_sources_en": exp_sources_en,
            }
        )

    # Calculate rank among graded attempts for this test
    ranked = (
        db.query(TestAttempt)
        .filter(TestAttempt.test_id == test.id, TestAttempt.status == "graded")
        .order_by(
            TestAttempt.total_score.desc(),
            TestAttempt.time_taken_seconds.asc(),
            TestAttempt.submitted_at.asc(),
        )
        .all()
    )
    rank = None
    for idx, att in enumerate(ranked, start=1):
        if att.id == attempt.id:
            rank = idx
            break

    percentage = round((attempt.total_score / test.total_marks) * 100.0, 2) if test.total_marks > 0 else 0.0

    return {
        "attempt_id": attempt.id,
        "test_id": test.id,
        "test_title": test.title,
        "duration_minutes": test.duration_minutes,
        "total_marks": test.total_marks,
        "mcq_score": attempt.mcq_score,
        "written_score": attempt.written_score,
        "total_score": attempt.total_score,
        "percentage": percentage,
        "time_taken_seconds": attempt.time_taken_seconds or 0,
        "termination_reason": attempt.termination_reason or "manual_submit",
        "rank": rank,
        "total_participants": len(ranked),
        "started_at": attempt.started_at,
        "submitted_at": attempt.submitted_at,
        "status": attempt.status,
        "breakdown": breakdown,
    }


@router.get("/tests")
def list_tests(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Test).order_by(Test.created_at.desc())
    if current_user.role != "admin":
        q = q.filter(Test.status.in_(["active", "closed"]))
    tests = q.all()
    return [_serialize_test_summary(t, current_user, db) for t in tests]


@router.get("/tests/{test_id}")
def get_test_detail(
    test_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    test = db.query(Test).filter(Test.id == test_id).first()
    if not test:
        raise HTTPException(status_code=404, detail="Test not found.")
    if current_user.role != "admin" and test.status == "draft":
        raise HTTPException(status_code=403, detail="This test is not published yet.")

    include_ans = current_user.role == "admin"
    summary = _serialize_test_summary(test, current_user, db)
    summary["questions"] = [_serialize_question(q, include_answer=include_ans) for q in test.questions]
    return summary


@router.post("/tests/generate-questions")
def generate_questions(
    payload: GenerateQuestionsRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if payload.mcq_count == 0 and payload.written_count == 0:
        raise HTTPException(status_code=400, detail="Select at least 1 MCQ or Written question.")

    context_text = ""
    if payload.source_pdf_id or payload.source_note_id:
        query = payload.topic.strip() or "main concepts definitions examples summary"
        chunks = search_study_material(
            db,
            query=query,
            pdf_id=payload.source_pdf_id,
            note_id=payload.source_note_id,
            top_k=8,
        )
        context_text = "\n\n".join(
            f"({'Note' if c['source_kind'] == 'note' else 'PDF'}: {c['title']}, Page {c['page_number']}) {c['content']}"
            for c in chunks
        )

    # Pull live current-affairs news automatically when topic asks for latest / this month news
    topic_lower = (payload.topic or "").lower()
    if any(k in topic_lower for k in ["current affairs", "current affair", "news", "latest", "recent", "iss month", "is month", "is mahine", "iss mahine", "this month", "today", "aaj", "2026"]):
        news_query = "India current affairs news December 2026" if "bihar" not in topic_lower else "Bihar India current affairs news December 2026"
        news_items = web_search(news_query, max_results=6)
        if news_items:
            news_block = "\n".join(
                f"- {it.get('title', '')} ({it.get('snippet', '')})" for it in news_items
            )
            context_text = f"{context_text}\n\n=== LIVE RECENT NEWS HEADLINES ===\n{news_block}".strip()

    questions, used_llm = generate_questions_with_llm(
        topic=payload.topic or "",
        context_text=context_text,
        mcq_count=payload.mcq_count,
        written_count=payload.written_count,
        mcq_marks=payload.mcq_marks,
        written_marks=payload.written_marks,
        difficulty=payload.difficulty,
        lang=payload.lang or "hi",
    )
    return {
        "used_llm": used_llm,
        "message": "Questions created! Please check them before publishing." if used_llm else "Draft questions created. Please review and edit before publishing.",
        "questions": questions,
    }


@router.post("/tests", status_code=201)
def create_test(
    payload: TestCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    total_marks = round(sum(float(q.marks) for q in payload.questions), 2)
    test = Test(
        title=payload.title.strip(),
        description=(payload.description or "").strip(),
        duration_minutes=payload.duration_minutes,
        total_marks=total_marks,
        status="draft",
        source_pdf_id=payload.source_pdf_id,
        source_note_id=payload.source_note_id,
        created_by=admin.id,
    )
    db.add(test)
    db.commit()
    db.refresh(test)

    for idx, q in enumerate(payload.questions):
        db.add(
            Question(
                test_id=test.id,
                type=q.type,
                question_text=q.question_text.strip(),
                options_json=json.dumps(q.options) if q.type == "mcq" and q.options else None,
                correct_answer=(q.correct_answer or "").strip(),
                grading_rubric=(q.grading_rubric or "").strip(),
                marks=float(q.marks),
                order_index=idx,
            )
        )
    db.commit()
    db.refresh(test)
    return {
        "id": test.id,
        "title": test.title,
        "status": test.status,
        "total_marks": test.total_marks,
        "duration_minutes": test.duration_minutes,
        "question_count": len(test.questions),
    }


@router.put("/tests/{test_id}")
def update_test(
    test_id: int,
    payload: TestUpdate,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    test = db.query(Test).filter(Test.id == test_id).first()
    if not test:
        raise HTTPException(status_code=404, detail="Test not found.")

    if payload.title is not None:
        test.title = payload.title.strip()
    if payload.description is not None:
        test.description = payload.description.strip()
    if payload.duration_minutes is not None:
        test.duration_minutes = payload.duration_minutes

    if payload.questions is not None:
        db.query(Question).filter(Question.test_id == test.id).delete()
        db.commit()
        total = 0.0
        for idx, q in enumerate(payload.questions):
            total += float(q.marks)
            db.add(
                Question(
                    test_id=test.id,
                    type=q.type,
                    question_text=q.question_text.strip(),
                    options_json=json.dumps(q.options) if q.type == "mcq" and q.options else None,
                    correct_answer=(q.correct_answer or "").strip(),
                    grading_rubric=(q.grading_rubric or "").strip(),
                    marks=float(q.marks),
                    order_index=idx,
                )
            )
        test.total_marks = round(total, 2)

    db.commit()
    db.refresh(test)
    return {"message": "Test updated successfully.", "id": test.id, "total_marks": test.total_marks}


@router.post("/tests/{test_id}/publish")
def publish_test(
    test_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    test = db.query(Test).filter(Test.id == test_id).first()
    if not test:
        raise HTTPException(status_code=404, detail="Test not found.")
    if not test.questions:
        raise HTTPException(status_code=400, detail="Add at least 1 question before publishing.")

    test.status = "active"
    test.published_at = datetime.now(timezone.utc)
    test.total_marks = round(sum(q.marks for q in test.questions), 2)

    # Notify all active users
    students = db.query(User).filter(User.role == "user", User.is_active.is_(True)).all()
    for student in students:
        exists = (
            db.query(Notification)
            .filter(Notification.user_id == student.id, Notification.test_id == test.id)
            .first()
        )
        if not exists:
            db.add(
                Notification(
                    user_id=student.id,
                    test_id=test.id,
                    title=f"New Test Live: {test.title}",
                    message=f"Time: {test.duration_minutes} mins | Total Marks: {test.total_marks}. Full-screen test — 1 chance only.",
                    is_read=False,
                )
            )

    db.commit()
    return {"message": f"Test published and notifications sent to {len(students)} student(s)."}


@router.post("/tests/{test_id}/close")
def close_test(
    test_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    test = db.query(Test).filter(Test.id == test_id).first()
    if not test:
        raise HTTPException(status_code=404, detail="Test not found.")
    test.status = "closed"
    db.commit()
    return {"message": "Test closed."}


@router.delete("/tests/{test_id}")
def delete_test(
    test_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    test = db.query(Test).filter(Test.id == test_id).first()
    if not test:
        raise HTTPException(status_code=404, detail="Test not found.")
    db.delete(test)
    db.commit()
    return {"message": "Test deleted."}


@router.post("/tests/{test_id}/start")
def start_test_attempt(
    test_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    test = db.query(Test).filter(Test.id == test_id).first()
    if not test:
        raise HTTPException(status_code=404, detail="Test not found.")
    if test.status != "active":
        raise HTTPException(status_code=400, detail="This test is not currently active.")

    existing = (
        db.query(TestAttempt)
        .filter(TestAttempt.test_id == test.id, TestAttempt.user_id == current_user.id)
        .first()
    )
    if existing:
        if existing.status == "graded":
            raise HTTPException(
                status_code=403,
                detail="You have already attempted this test. Only 1 attempt is allowed.",
            )
        attempt = existing
    else:
        attempt = TestAttempt(
            test_id=test.id,
            user_id=current_user.id,
            started_at=datetime.now(timezone.utc),
            status="in_progress",
        )
        db.add(attempt)
        try:
            db.commit()
            db.refresh(attempt)
        except IntegrityError:
            db.rollback()
            raise HTTPException(status_code=403, detail="Attempt already exists for this test.")

    now = datetime.now(timezone.utc)
    started = _to_utc(attempt.started_at)
    elapsed = max(0, int((now - started).total_seconds()))
    allowed = test.duration_minutes * 60
    remaining = max(0, allowed - elapsed)

    return {
        "attempt_id": attempt.id,
        "test_id": test.id,
        "title": test.title,
        "description": test.description or "",
        "duration_minutes": test.duration_minutes,
        "total_marks": test.total_marks,
        "remaining_seconds": remaining,
        "started_at": started,
        "questions": [_serialize_question(q, include_answer=False) for q in test.questions],
    }


@router.post("/tests/{test_id}/submit")
def submit_test_attempt(
    test_id: int,
    payload: TestSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    test = db.query(Test).filter(Test.id == test_id).first()
    if not test:
        raise HTTPException(status_code=404, detail="Test not found.")

    attempt = (
        db.query(TestAttempt)
        .filter(TestAttempt.test_id == test.id, TestAttempt.user_id == current_user.id)
        .first()
    )
    if not attempt:
        raise HTTPException(status_code=400, detail="Test attempt has not been started.")
    if attempt.status == "graded":
        # Idempotent: return calculated result immediately if auto-exit fired twice
        return _build_result_payload(attempt, test, db)

    valid_reasons = {"manual_submit", "time_expired", "tab_switch", "fullscreen_exit", "window_blur"}
    reason = payload.termination_reason if payload.termination_reason in valid_reasons else "manual_submit"

    now = datetime.now(timezone.utc)
    started = _to_utc(attempt.started_at)
    allowed_seconds = test.duration_minutes * 60
    elapsed_seconds = max(1, min(allowed_seconds, int((now - started).total_seconds())))

    answer_map: Dict[int, str] = {a.question_id: (a.user_answer or "") for a in payload.answers}

    # Remove any partial records before writing final graded answers
    db.query(AttemptAnswer).filter(AttemptAnswer.attempt_id == attempt.id).delete()

    mcq_score = 0.0
    written_score = 0.0

    for q in test.questions:
        student_ans = answer_map.get(q.id, "").strip()
        if q.type == "mcq":
            is_correct = bool(
                student_ans
                and student_ans.lower() == (q.correct_answer or "").strip().lower()
            )
            awarded = float(q.marks) if is_correct else 0.0
            feedback = "Correct answer!" if is_correct else (
                "No answer selected." if not student_ans else f"Incorrect. Correct answer: {q.correct_answer}"
            )
            mcq_score += awarded
        else:
            awarded, feedback = grade_written_answer(
                question_text=q.question_text,
                model_answer=q.correct_answer or "",
                rubric=q.grading_rubric or "",
                user_answer=student_ans,
                max_marks=float(q.marks),
            )
            is_correct = awarded >= (float(q.marks) * 0.5)
            written_score += awarded

        db.add(
            AttemptAnswer(
                attempt_id=attempt.id,
                question_id=q.id,
                user_answer=student_ans,
                is_correct=is_correct,
                awarded_marks=round(awarded, 2),
                llm_feedback=feedback,
                admin_override=False,
            )
        )

    attempt.submitted_at = now
    attempt.time_taken_seconds = elapsed_seconds
    attempt.mcq_score = round(mcq_score, 2)
    attempt.written_score = round(written_score, 2)
    attempt.total_score = round(mcq_score + written_score, 2)
    attempt.termination_reason = reason
    attempt.status = "graded"

    db.commit()
    db.refresh(attempt)

    return _build_result_payload(attempt, test, db)


@router.get("/tests/{test_id}/my-result")
def get_my_result(
    test_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    test = db.query(Test).filter(Test.id == test_id).first()
    if not test:
        raise HTTPException(status_code=404, detail="Test not found.")
    attempt = (
        db.query(TestAttempt)
        .filter(TestAttempt.test_id == test.id, TestAttempt.user_id == current_user.id)
        .first()
    )
    if not attempt or attempt.status != "graded":
        raise HTTPException(status_code=404, detail="No completed attempt found for this test.")
    return _build_result_payload(attempt, test, db)


@router.post("/tests/{test_id}/questions/{question_id}/explain")
def explain_test_question(
    test_id: int,
    question_id: int,
    payload: Optional[ExplainQuestionRequest] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Generates (and caches) a detailed web-searched explanation for a test question.
    Stores Hindi (default) and English separately so toggling Hindi <-> English is instant.
    Only accessible to Admins or students who have ALREADY finished the test (never during an active test).
    """
    target_lang = "en" if (payload and (payload.lang or "").lower().startswith("en")) else "hi"

    test = db.query(Test).filter(Test.id == test_id).first()
    if not test:
        raise HTTPException(status_code=404, detail="Test not found.")

    user_answer = ""
    if current_user.role != "admin":
        attempt = (
            db.query(TestAttempt)
            .filter(
                TestAttempt.test_id == test_id,
                TestAttempt.user_id == current_user.id,
                TestAttempt.status == "graded",
            )
            .first()
        )
        if not attempt:
            raise HTTPException(
                status_code=403,
                detail="Detailed answers are available only after you finish the test.",
            )
        ans = (
            db.query(AttemptAnswer)
            .filter(
                AttemptAnswer.attempt_id == attempt.id,
                AttemptAnswer.question_id == question_id,
            )
            .first()
        )
        if ans:
            user_answer = ans.user_answer or ""

    q = (
        db.query(Question)
        .filter(Question.id == question_id, Question.test_id == test_id)
        .first()
    )
    if not q:
        raise HTTPException(status_code=404, detail="Question not found.")

    if target_lang == "en":
        cached_text = q.explanation_en
        cached_json = q.explanation_sources_en_json
    else:
        cached_text = q.explanation
        cached_json = q.explanation_sources_json

    if cached_text and cached_text.strip():
        cached_sources = []
        if cached_json:
            try:
                cached_sources = json.loads(cached_json)
            except Exception:
                cached_sources = []
        return {
            "question_id": q.id,
            "lang": target_lang,
            "explanation": cached_text,
            "sources": cached_sources,
            "cached": True,
        }

    explanation, sources = explain_answer_with_web(
        question_text=q.question_text,
        correct_answer=q.correct_answer or "",
        user_answer=user_answer,
        lang=target_lang,
    )
    if target_lang == "en":
        q.explanation_en = explanation
        q.explanation_sources_en_json = json.dumps(sources)
    else:
        q.explanation = explanation
        q.explanation_sources_json = json.dumps(sources)
    db.commit()

    return {
        "question_id": q.id,
        "lang": target_lang,
        "explanation": explanation,
        "sources": sources,
        "cached": False,
    }


@router.get("/tests/{test_id}/submissions")
def list_test_submissions(
    test_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    test = db.query(Test).filter(Test.id == test_id).first()
    if not test:
        raise HTTPException(status_code=404, detail="Test not found.")
    rows = (
        db.query(TestAttempt, User)
        .join(User, TestAttempt.user_id == User.id)
        .filter(TestAttempt.test_id == test.id, TestAttempt.status == "graded")
        .order_by(
            TestAttempt.total_score.desc(),
            TestAttempt.time_taken_seconds.asc(),
            TestAttempt.submitted_at.asc(),
        )
        .all()
    )
    results = []
    for idx, (attempt, student) in enumerate(rows, start=1):
        data = _build_result_payload(attempt, test, db)
        data["rank"] = idx
        data["student"] = {
            "id": student.id,
            "username": student.username,
            "full_name": student.full_name,
        }
        results.append(data)
    return {
        "test": {
            "id": test.id,
            "title": test.title,
            "total_marks": test.total_marks,
            "duration_minutes": test.duration_minutes,
            "status": test.status,
        },
        "submissions": results,
    }


@router.patch("/attempts/{attempt_id}/answers/{answer_id}")
def override_answer_marks(
    attempt_id: int,
    answer_id: int,
    payload: OverrideMarksRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    attempt = db.query(TestAttempt).filter(TestAttempt.id == attempt_id).first()
    if not attempt:
        raise HTTPException(status_code=404, detail="Attempt not found.")
    ans = (
        db.query(AttemptAnswer)
        .filter(AttemptAnswer.id == answer_id, AttemptAnswer.attempt_id == attempt_id)
        .first()
    )
    if not ans:
        raise HTTPException(status_code=404, detail="Answer not found.")

    q = db.query(Question).filter(Question.id == ans.question_id).first()
    max_marks = float(q.marks) if q else payload.awarded_marks
    if payload.awarded_marks > max_marks:
        raise HTTPException(status_code=400, detail=f"Marks cannot exceed question max ({max_marks}).")

    ans.awarded_marks = round(float(payload.awarded_marks), 2)
    ans.is_correct = ans.awarded_marks >= (max_marks * 0.5)
    ans.admin_override = True
    if payload.llm_feedback is not None:
        ans.llm_feedback = payload.llm_feedback.strip()

    db.commit()

    # Recalculate attempt totals
    all_answers = (
        db.query(AttemptAnswer, Question)
        .join(Question, AttemptAnswer.question_id == Question.id)
        .filter(AttemptAnswer.attempt_id == attempt.id)
        .all()
    )
    mcq_total = sum(a.awarded_marks for a, qq in all_answers if qq.type == "mcq")
    written_total = sum(a.awarded_marks for a, qq in all_answers if qq.type == "written")
    attempt.mcq_score = round(mcq_total, 2)
    attempt.written_score = round(written_total, 2)
    attempt.total_score = round(mcq_total + written_total, 2)
    db.commit()

    return {
        "message": "Marks updated.",
        "attempt_total_score": attempt.total_score,
        "awarded_marks": ans.awarded_marks,
    }
