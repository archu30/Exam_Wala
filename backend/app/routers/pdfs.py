from typing import List

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.auth import get_current_user, require_admin
from app.config import settings
from app.database import get_db
from app.models import Note, PDFChunk, PDFDocument, User
from app.schemas import LinkedNoteRef, PDFOut
from app.services.rag import ingest_note_document, ingest_pdf_document
from app.services.storage import delete_file, read_file_bytes, upload_file

router = APIRouter(prefix="/api/pdfs", tags=["PDFs"])


def _serialize_pdf(doc: PDFDocument, db: Session) -> PDFOut:
    chunks = db.query(PDFChunk).filter(PDFChunk.pdf_id == doc.id).count()
    linked = db.query(Note).filter(Note.linked_pdf_id == doc.id).order_by(Note.created_at.desc()).all()
    return PDFOut(
        id=doc.id,
        title=doc.title,
        description=doc.description or "",
        file_name=doc.file_name,
        file_url=doc.file_url,
        file_size=doc.file_size,
        page_count=doc.page_count,
        ingestion_status=doc.ingestion_status,
        error_message=doc.error_message,
        chunk_count=chunks,
        linked_notes=[LinkedNoteRef(id=n.id, title=n.title, subject=n.subject or "General") for n in linked],
        created_at=doc.created_at,
    )


@router.get("", response_model=List[PDFOut])
def list_pdfs(
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    docs = db.query(PDFDocument).order_by(PDFDocument.created_at.desc()).all()
    return [_serialize_pdf(d, db) for d in docs]


@router.post("/upload", response_model=PDFOut, status_code=201)
async def upload_pdf(
    title: str = Form(...),
    description: str = Form(""),
    subject: str = Form("General"),
    also_add_note: bool = Form(True),
    file: UploadFile = File(...),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are allowed.")

    raw = await file.read()
    max_bytes = settings.MAX_PDF_MB * 1024 * 1024
    if len(raw) > max_bytes:
        raise HTTPException(
            status_code=400,
            detail=f"PDF file must be smaller than {settings.MAX_PDF_MB} MB.",
        )

    storage_path, file_url = upload_file(
        raw,
        file.filename,
        folder="pdfs",
        content_type="application/pdf",
    )

    doc = PDFDocument(
        title=title.strip(),
        description=(description or "").strip(),
        file_name=file.filename,
        file_url=file_url,
        storage_path=storage_path,
        file_size=len(raw),
        ingestion_status="processing",
        uploaded_by=admin.id,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)

    ingest_pdf_document(db, doc, raw)
    db.refresh(doc)

    # Interlink automatically with Notes when requested
    if also_add_note:
        note = Note(
            title=doc.title,
            subject=(subject or "General").strip(),
            content=doc.description or f"Study material linked to PDF: {doc.file_name}",
            file_url=doc.file_url,
            storage_path=None,  # Keep storage managed by the PDF record
            file_name=doc.file_name,
            linked_pdf_id=doc.id,
            search_status="ready",
            created_by=admin.id,
        )
        db.add(note)
        db.commit()
        db.refresh(note)
        ingest_note_document(db, note)

    return _serialize_pdf(doc, db)


@router.post("/{pdf_id}/reingest", response_model=PDFOut)
def reingest_pdf(
    pdf_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    doc = db.query(PDFDocument).filter(PDFDocument.id == pdf_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="PDF not found.")
    raw = read_file_bytes(doc.storage_path)
    ingest_pdf_document(db, doc, raw)
    db.refresh(doc)
    return _serialize_pdf(doc, db)


@router.delete("/{pdf_id}")
def delete_pdf(
    pdf_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    doc = db.query(PDFDocument).filter(PDFDocument.id == pdf_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="PDF not found.")
    delete_file(doc.storage_path)
    db.delete(doc)
    db.commit()
    return {"message": "PDF deleted."}
