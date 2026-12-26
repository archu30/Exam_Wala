from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import inspect, text

from app.config import settings
from app.database import Base, SessionLocal, engine
from app.models import Note, NoteChunk
from app.routers import admin, auth, chat, leaderboard, notes, notifications, pdfs, tests, translate, videos
from app.seed import seed_admin
from app.services.rag import ingest_note_document
from app.services.storage import read_file_bytes


def _ensure_columns() -> None:
    """Safely add newly introduced columns on existing local SQLite/Postgres databases."""
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    migrations = [
        ("notes", "linked_pdf_id", "INTEGER"),
        ("notes", "search_status", "VARCHAR(30) DEFAULT 'ready'"),
        ("tests", "source_note_id", "INTEGER"),
        ("chat_messages", "note_id", "INTEGER"),
        ("questions", "explanation", "TEXT"),
        ("questions", "explanation_sources_json", "TEXT"),
        ("questions", "explanation_en", "TEXT"),
        ("questions", "explanation_sources_en_json", "TEXT"),
    ]
    with engine.begin() as conn:
        for table_name, col_name, col_def in migrations:
            if table_name not in tables:
                continue
            existing_cols = {c["name"] for c in inspector.get_columns(table_name)}
            if col_name not in existing_cols:
                conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_def}"))


def _backfill_note_search(db) -> None:
    all_notes = db.query(Note).all()
    for n in all_notes:
        count = db.query(NoteChunk).filter(NoteChunk.note_id == n.id).count()
        if count == 0 and ((n.content or "").strip() or n.title.strip()):
            raw = None
            if n.storage_path:
                try:
                    raw = read_file_bytes(n.storage_path)
                except Exception:
                    raw = None
            ingest_note_document(db, n, file_bytes=raw, file_name=n.file_name)


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    _ensure_columns()
    db = SessionLocal()
    try:
        seed_admin(db)
        _backfill_note_search(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="Mahnar Exam Wala API",
    description="Study Notes, PDFs, Questions Helper, Tests & Leaderboard",
    version="1.0.0",
    lifespan=lifespan,
)

allowed_origins = [o.strip() for o in settings.FRONTEND_ORIGIN.split(",") if o.strip()]
if "http://localhost:3000" not in allowed_origins:
    allowed_origins.append("http://localhost:3000")
if "http://127.0.0.1:3000" not in allowed_origins:
    allowed_origins.append("http://127.0.0.1:3000")

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve local uploads for dev when Supabase Storage is not configured
app.mount("/uploads", StaticFiles(directory=settings.UPLOAD_DIR), name="uploads")

app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(notes.router)
app.include_router(pdfs.router)
app.include_router(videos.router)
app.include_router(chat.router)
app.include_router(tests.router)
app.include_router(notifications.router)
app.include_router(leaderboard.router)
app.include_router(translate.router)


@app.get("/")
def root():
    return {"status": "ok", "service": "Mahnar Exam Wala API"}


@app.get("/health")
def health():
    return {"status": "healthy"}
