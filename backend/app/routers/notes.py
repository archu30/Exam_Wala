from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.auth import get_current_user, require_admin
from app.database import get_db
from app.models import Note, PDFDocument, User
from app.schemas import NoteOut
from app.services.rag import ingest_note_document
from app.services.storage import delete_file, read_file_bytes, upload_file

router = APIRouter(prefix="/api/notes", tags=["Notes"])


def _serialize_note(note: Note, db: Session) -> NoteOut:
    linked_title = None
    linked_url = None
    if note.linked_pdf_id:
        pdf = db.query(PDFDocument).filter(PDFDocument.id == note.linked_pdf_id).first()
        if pdf:
            linked_title = pdf.title
            linked_url = pdf.file_url
    return NoteOut(
        id=note.id,
        title=note.title,
        subject=note.subject or "General",
        content=note.content or "",
        file_url=note.file_url,
        file_name=note.file_name,
        linked_pdf_id=note.linked_pdf_id,
        linked_pdf_title=linked_title,
        linked_pdf_url=linked_url,
        search_status=note.search_status or "ready",
        created_at=note.created_at,
        updated_at=note.updated_at,
    )


@router.get("", response_model=List[NoteOut])
def list_notes(
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.query(Note).order_by(Note.created_at.desc()).all()
    return [_serialize_note(n, db) for n in rows]


@router.get("/{note_id}", response_model=NoteOut)
def get_note(
    note_id: int,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    note = db.query(Note).filter(Note.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Note not found.")
    return _serialize_note(note, db)


@router.get("/{note_id}/download")
def download_note(
    note_id: int,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    note = db.query(Note).filter(Note.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Note not found.")

    if note.storage_path:
        if note.file_url and note.file_url.startswith("http"):
            return RedirectResponse(url=note.file_url)
        data = read_file_bytes(note.storage_path)
        fname = note.file_name or f"note_{note.id}.txt"
        return Response(
            content=data,
            media_type="application/octet-stream",
            headers={"Content-Disposition": f'attachment; filename="{fname}"'},
        )

    safe_title = "".join(c if c.isalnum() or c in "-_" else "_" for c in note.title)[:60]
    text_body = f"{note.title}\nSubject: {note.subject or 'General'}\n{'=' * 40}\n\n{note.content}\n"
    return Response(
        content=text_body.encode("utf-8"),
        media_type="text/plain; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{safe_title}.txt"'},
    )


@router.post("", response_model=NoteOut, status_code=201)
async def create_note(
    title: str = Form(...),
    subject: str = Form("General"),
    content: str = Form(""),
    linked_pdf_id: Optional[str] = Form(None),
    file: Optional[UploadFile] = File(None),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    storage_path = None
    file_url = None
    file_name = None
    raw: Optional[bytes] = None

    if file and file.filename:
        raw = await file.read()
        storage_path, file_url = upload_file(
            raw,
            file.filename,
            folder="notes",
            content_type=file.content_type or "application/octet-stream",
        )
        file_name = file.filename

    parsed_pdf_id: Optional[int] = None
    if linked_pdf_id and linked_pdf_id.strip().isdigit():
        candidate = db.query(PDFDocument).filter(PDFDocument.id == int(linked_pdf_id.strip())).first()
        if candidate:
            parsed_pdf_id = candidate.id

    note = Note(
        title=title.strip(),
        subject=(subject or "General").strip(),
        content=content or "",
        file_url=file_url,
        storage_path=storage_path,
        file_name=file_name,
        linked_pdf_id=parsed_pdf_id,
        search_status="ready",
        created_by=admin.id,
    )
    db.add(note)
    db.commit()
    db.refresh(note)

    # Make this note automatically searchable in Study Helper
    ingest_note_document(db, note, file_bytes=raw, file_name=file_name)
    db.refresh(note)
    return _serialize_note(note, db)


@router.put("/{note_id}", response_model=NoteOut)
async def update_note(
    note_id: int,
    title: str = Form(...),
    subject: str = Form("General"),
    content: str = Form(""),
    linked_pdf_id: Optional[str] = Form(None),
    file: Optional[UploadFile] = File(None),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    note = db.query(Note).filter(Note.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Note not found.")

    note.title = title.strip()
    note.subject = (subject or "General").strip()
    note.content = content or ""

    if linked_pdf_id is not None:
        if linked_pdf_id.strip().isdigit():
            candidate = db.query(PDFDocument).filter(PDFDocument.id == int(linked_pdf_id.strip())).first()
            note.linked_pdf_id = candidate.id if candidate else None
        else:
            note.linked_pdf_id = None

    raw: Optional[bytes] = None
    fname = note.file_name
    if file and file.filename:
        if note.storage_path:
            delete_file(note.storage_path)
        raw = await file.read()
        storage_path, file_url = upload_file(
            raw,
            file.filename,
            folder="notes",
            content_type=file.content_type or "application/octet-stream",
        )
        note.storage_path = storage_path
        note.file_url = file_url
        note.file_name = file.filename
        fname = file.filename
    elif note.storage_path:
        try:
            raw = read_file_bytes(note.storage_path)
        except Exception:
            raw = None

    db.commit()
    ingest_note_document(db, note, file_bytes=raw, file_name=fname)
    db.refresh(note)
    return _serialize_note(note, db)


@router.post("/{note_id}/refresh", response_model=NoteOut)
def refresh_note_search(
    note_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    note = db.query(Note).filter(Note.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Note not found.")
    raw = None
    if note.storage_path:
        try:
            raw = read_file_bytes(note.storage_path)
        except Exception:
            raw = None
    ingest_note_document(db, note, file_bytes=raw, file_name=note.file_name)
    db.refresh(note)
    return _serialize_note(note, db)


@router.delete("/{note_id}")
def delete_note(
    note_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    note = db.query(Note).filter(Note.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Note not found.")
    if note.storage_path:
        delete_file(note.storage_path)
    db.delete(note)
    db.commit()
    return {"message": "Note deleted."}
