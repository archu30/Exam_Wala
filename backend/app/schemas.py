from datetime import datetime
from typing import List, Optional, Any
from pydantic import BaseModel, Field


# --- Auth ---
class RegisterRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=50)
    full_name: str = Field(..., min_length=2, max_length=120)
    email: Optional[str] = None
    password: str = Field(..., min_length=6, max_length=128)


class LoginRequest(BaseModel):
    username: str
    password: str


class UserOut(BaseModel):
    id: int
    username: str
    email: Optional[str] = None
    full_name: str
    role: str
    is_active: bool
    created_at: datetime

    class Config:
        from_attributes = True


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# --- Notes ---
class NoteOut(BaseModel):
    id: int
    title: str
    subject: Optional[str] = "General"
    content: str
    file_url: Optional[str] = None
    file_name: Optional[str] = None
    linked_pdf_id: Optional[int] = None
    linked_pdf_title: Optional[str] = None
    linked_pdf_url: Optional[str] = None
    search_status: str = "ready"
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# --- PDFs ---
class LinkedNoteRef(BaseModel):
    id: int
    title: str
    subject: Optional[str] = "General"


class PDFOut(BaseModel):
    id: int
    title: str
    description: Optional[str] = ""
    file_name: str
    file_url: str
    file_size: int
    page_count: int
    ingestion_status: str
    error_message: Optional[str] = None
    chunk_count: int = 0
    linked_notes: List[LinkedNoteRef] = []
    created_at: datetime

    class Config:
        from_attributes = True


# --- YouTube Videos ---
class VideoCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=240)
    youtube_url: str
    description: Optional[str] = ""
    duration_minutes: Optional[float] = None


class VideoOut(BaseModel):
    id: int
    title: str
    description: Optional[str] = ""
    youtube_url: str
    youtube_id: str
    duration_seconds: Optional[int] = None
    allow_embed: bool
    created_at: datetime

    class Config:
        from_attributes = True


# --- Chat ---
class ChatAskRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=2000)
    mode: str = Field(default="hybrid")  # pdf (all notes+pdfs) | web | hybrid
    pdf_id: Optional[int] = None
    note_id: Optional[int] = None
    lang: str = Field(default="hi")  # "hi" | "en"


class ChatMessageOut(BaseModel):
    id: int
    pdf_id: Optional[int] = None
    note_id: Optional[int] = None
    mode: str
    role: str
    message: str
    sources: List[dict] = []
    created_at: datetime


# --- Tests & Questions ---
class QuestionInput(BaseModel):
    type: str = Field(..., pattern="^(mcq|written)$")
    question_text: str
    options: Optional[List[str]] = None
    correct_answer: str = ""
    grading_rubric: Optional[str] = ""
    marks: float = Field(default=1.0, gt=0)


class TestCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=240)
    description: Optional[str] = ""
    duration_minutes: int = Field(..., ge=1, le=300)
    source_pdf_id: Optional[int] = None
    source_note_id: Optional[int] = None
    questions: List[QuestionInput] = []


class TestUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    duration_minutes: Optional[int] = Field(default=None, ge=1, le=300)
    questions: Optional[List[QuestionInput]] = None


class GenerateQuestionsRequest(BaseModel):
    topic: Optional[str] = ""
    source_pdf_id: Optional[int] = None
    source_note_id: Optional[int] = None
    mcq_count: int = Field(default=5, ge=0, le=20)
    written_count: int = Field(default=2, ge=0, le=10)
    mcq_marks: float = Field(default=1.0, gt=0)
    written_marks: float = Field(default=5.0, gt=0)
    difficulty: str = Field(default="medium")
    lang: str = Field(default="hi")  # "hi" | "en"


class ExplainQuestionRequest(BaseModel):
    lang: str = Field(default="hi")  # "hi" | "en"


class TranslateBatchRequest(BaseModel):
    texts: List[str] = Field(default_factory=list)
    target_lang: str = Field(default="hi")  # "hi" | "en"


class AnswerSubmitItem(BaseModel):
    question_id: int
    user_answer: str = ""


class TestSubmitRequest(BaseModel):
    answers: List[AnswerSubmitItem] = []
    termination_reason: str = Field(default="manual_submit")


class OverrideMarksRequest(BaseModel):
    awarded_marks: float = Field(..., ge=0)
    llm_feedback: Optional[str] = None


# --- Notifications ---
class NotificationOut(BaseModel):
    id: int
    test_id: Optional[int] = None
    title: str
    message: str
    is_read: bool
    created_at: datetime

    class Config:
        from_attributes = True


# --- Leaderboard ---
class LeaderboardEntry(BaseModel):
    rank: int
    user_id: int
    username: str
    full_name: str
    test_id: Optional[int] = None
    test_title: Optional[str] = None
    total_score: float
    max_marks: float
    percentage: float
    time_taken_seconds: int
    tests_attempted: int = 1
    termination_reason: Optional[str] = None
    submitted_at: Optional[datetime] = None
    details: Optional[Any] = None
