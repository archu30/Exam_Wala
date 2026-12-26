from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(80), unique=True, nullable=False, index=True)
    email = Column(String(180), unique=True, nullable=True, index=True)
    full_name = Column(String(150), nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False, default="user")  # "admin" | "user"
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    login_logs = relationship("LoginLog", back_populates="user", cascade="all, delete-orphan")
    attempts = relationship("TestAttempt", back_populates="user", cascade="all, delete-orphan")
    notifications = relationship("Notification", back_populates="user", cascade="all, delete-orphan")


class LoginLog(Base):
    __tablename__ = "login_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    logged_in_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    ip_address = Column(String(64), nullable=True)
    user_agent = Column(String(255), nullable=True)

    user = relationship("User", back_populates="login_logs")


class Note(Base):
    __tablename__ = "notes"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(220), nullable=False)
    subject = Column(String(120), nullable=True, default="General")
    content = Column(Text, nullable=False, default="")
    file_url = Column(String(500), nullable=True)
    storage_path = Column(String(500), nullable=True)
    file_name = Column(String(255), nullable=True)
    linked_pdf_id = Column(Integer, ForeignKey("pdfs.id", ondelete="SET NULL"), nullable=True)
    search_status = Column(String(30), default="ready", nullable=False)  # ready | empty | failed
    created_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    chunks = relationship("NoteChunk", back_populates="note", cascade="all, delete-orphan")


class NoteChunk(Base):
    __tablename__ = "note_chunks"

    id = Column(Integer, primary_key=True, index=True)
    note_id = Column(Integer, ForeignKey("notes.id", ondelete="CASCADE"), nullable=False, index=True)
    chunk_index = Column(Integer, nullable=False)
    page_number = Column(Integer, nullable=False, default=1)
    content = Column(Text, nullable=False)
    embedding_json = Column(Text, nullable=True)

    note = relationship("Note", back_populates="chunks")


class PDFDocument(Base):
    __tablename__ = "pdfs"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(220), nullable=False)
    description = Column(Text, nullable=True, default="")
    file_name = Column(String(255), nullable=False)
    file_url = Column(String(500), nullable=False)
    storage_path = Column(String(500), nullable=False)
    file_size = Column(Integer, default=0, nullable=False)
    page_count = Column(Integer, default=0, nullable=False)
    ingestion_status = Column(String(30), default="processing", nullable=False)  # processing | ready | failed
    error_message = Column(Text, nullable=True)
    uploaded_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    chunks = relationship("PDFChunk", back_populates="pdf", cascade="all, delete-orphan")


class PDFChunk(Base):
    __tablename__ = "pdf_chunks"

    id = Column(Integer, primary_key=True, index=True)
    pdf_id = Column(Integer, ForeignKey("pdfs.id", ondelete="CASCADE"), nullable=False, index=True)
    chunk_index = Column(Integer, nullable=False)
    page_number = Column(Integer, nullable=False, default=1)
    content = Column(Text, nullable=False)
    # Stored as JSON float array for portable SQLite + Postgres support
    embedding_json = Column(Text, nullable=True)

    pdf = relationship("PDFDocument", back_populates="chunks")


class YouTubeVideo(Base):
    __tablename__ = "youtube_videos"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(240), nullable=False)
    description = Column(Text, nullable=True, default="")
    youtube_url = Column(String(500), nullable=False)
    youtube_id = Column(String(40), nullable=False)
    duration_seconds = Column(Integer, nullable=True)
    allow_embed = Column(Boolean, default=True, nullable=False)
    added_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class Test(Base):
    __tablename__ = "tests"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(240), nullable=False)
    description = Column(Text, nullable=True, default="")
    duration_minutes = Column(Integer, nullable=False, default=15)  # Set ONLY by Admin
    total_marks = Column(Float, nullable=False, default=0.0)
    status = Column(String(20), nullable=False, default="draft")  # draft | active | closed
    source_pdf_id = Column(Integer, ForeignKey("pdfs.id", ondelete="SET NULL"), nullable=True)
    source_note_id = Column(Integer, ForeignKey("notes.id", ondelete="SET NULL"), nullable=True)
    created_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    published_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    questions = relationship(
        "Question",
        back_populates="test",
        cascade="all, delete-orphan",
        order_by="Question.order_index",
    )
    attempts = relationship("TestAttempt", back_populates="test", cascade="all, delete-orphan")


class Question(Base):
    __tablename__ = "questions"

    id = Column(Integer, primary_key=True, index=True)
    test_id = Column(Integer, ForeignKey("tests.id", ondelete="CASCADE"), nullable=False, index=True)
    type = Column(String(20), nullable=False)  # "mcq" | "written"
    question_text = Column(Text, nullable=False)
    options_json = Column(Text, nullable=True)  # JSON list of options for MCQ
    correct_answer = Column(Text, nullable=False, default="")  # Option text or model answer
    grading_rubric = Column(Text, nullable=True, default="")
    marks = Column(Float, nullable=False, default=1.0)
    order_index = Column(Integer, nullable=False, default=0)
    explanation = Column(Text, nullable=True)
    explanation_sources_json = Column(Text, nullable=True)
    explanation_en = Column(Text, nullable=True)
    explanation_sources_en_json = Column(Text, nullable=True)

    test = relationship("Test", back_populates="questions")


class TestAttempt(Base):
    __tablename__ = "test_attempts"
    __table_args__ = (UniqueConstraint("test_id", "user_id", name="uq_test_user_attempt"),)

    id = Column(Integer, primary_key=True, index=True)
    test_id = Column(Integer, ForeignKey("tests.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    started_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    submitted_at = Column(DateTime(timezone=True), nullable=True)
    time_taken_seconds = Column(Integer, nullable=True)
    mcq_score = Column(Float, default=0.0, nullable=False)
    written_score = Column(Float, default=0.0, nullable=False)
    total_score = Column(Float, default=0.0, nullable=False)
    termination_reason = Column(String(40), nullable=True)  # manual_submit | time_expired | tab_switch | fullscreen_exit | window_blur
    status = Column(String(20), default="in_progress", nullable=False)  # in_progress | graded

    test = relationship("Test", back_populates="attempts")
    user = relationship("User", back_populates="attempts")
    answers = relationship("AttemptAnswer", back_populates="attempt", cascade="all, delete-orphan")


class AttemptAnswer(Base):
    __tablename__ = "attempt_answers"

    id = Column(Integer, primary_key=True, index=True)
    attempt_id = Column(Integer, ForeignKey("test_attempts.id", ondelete="CASCADE"), nullable=False, index=True)
    question_id = Column(Integer, ForeignKey("questions.id", ondelete="CASCADE"), nullable=False)
    user_answer = Column(Text, nullable=True, default="")
    is_correct = Column(Boolean, nullable=True)
    awarded_marks = Column(Float, default=0.0, nullable=False)
    llm_feedback = Column(Text, nullable=True, default="")
    admin_override = Column(Boolean, default=False, nullable=False)

    attempt = relationship("TestAttempt", back_populates="answers")
    question = relationship("Question")


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    test_id = Column(Integer, ForeignKey("tests.id", ondelete="CASCADE"), nullable=True)
    title = Column(String(220), nullable=False)
    message = Column(Text, nullable=False)
    is_read = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", back_populates="notifications")


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    pdf_id = Column(Integer, ForeignKey("pdfs.id", ondelete="SET NULL"), nullable=True)
    note_id = Column(Integer, ForeignKey("notes.id", ondelete="SET NULL"), nullable=True)
    mode = Column(String(20), nullable=False, default="hybrid")  # pdf (study material) | web | hybrid
    role = Column(String(20), nullable=False)  # user | assistant
    message = Column(Text, nullable=False)
    sources_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class TranslationCache(Base):
    __tablename__ = "translation_cache"
    __table_args__ = (UniqueConstraint("text_hash", "target_lang", name="uq_translation_hash_lang"),)

    id = Column(Integer, primary_key=True, index=True)
    text_hash = Column(String(64), nullable=False, index=True)
    target_lang = Column(String(10), nullable=False, index=True)  # "hi" | "en"
    source_text = Column(Text, nullable=False)
    translated_text = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
