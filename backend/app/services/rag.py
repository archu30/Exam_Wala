import io
import json
import math
import re
from typing import Any, Dict, List, Optional

from pypdf import PdfReader
from sqlalchemy.orm import Session

from app.models import Note, NoteChunk, PDFChunk, PDFDocument
from app.services.llm import generate_embedding


def extract_pdf_pages(pdf_bytes: bytes) -> List[Dict[str, Any]]:
    reader = PdfReader(io.BytesIO(pdf_bytes))
    pages: List[Dict[str, Any]] = []
    for idx, page in enumerate(reader.pages, start=1):
        try:
            text = page.extract_text() or ""
        except Exception:
            text = ""
        text = re.sub(r"\s+", " ", text).strip()
        if text:
            pages.append({"page_number": idx, "text": text})
    return pages


def chunk_text(text: str, chunk_size: int = 900, overlap: int = 150) -> List[str]:
    if not text:
        return []
    chunks: List[str] = []
    start = 0
    total = len(text)
    while start < total:
        end = min(total, start + chunk_size)
        chunk = text[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end >= total:
            break
        start = max(0, end - overlap)
    return chunks


def ingest_pdf_document(db: Session, pdf_doc: PDFDocument, pdf_bytes: bytes) -> None:
    try:
        pdf_doc.ingestion_status = "processing"
        pdf_doc.error_message = None
        db.commit()

        db.query(PDFChunk).filter(PDFChunk.pdf_id == pdf_doc.id).delete()
        db.commit()

        pages = extract_pdf_pages(pdf_bytes)
        pdf_doc.page_count = len(pages)

        chunk_index = 0
        for p in pages:
            page_chunks = chunk_text(p["text"])
            for text_chunk in page_chunks:
                embedding = generate_embedding(text_chunk)
                db.add(
                    PDFChunk(
                        pdf_id=pdf_doc.id,
                        chunk_index=chunk_index,
                        page_number=p["page_number"],
                        content=text_chunk,
                        embedding_json=json.dumps(embedding) if embedding else None,
                    )
                )
                chunk_index += 1

        pdf_doc.ingestion_status = "ready" if chunk_index > 0 else "failed"
        if chunk_index == 0:
            pdf_doc.error_message = "No readable text found in this PDF. Try a text-based PDF instead of a scanned photo."
        db.commit()
    except Exception:
        pdf_doc.ingestion_status = "failed"
        pdf_doc.error_message = "Could not read this PDF right now. Please try refreshing."
        db.commit()


def ingest_note_document(
    db: Session,
    note: Note,
    file_bytes: Optional[bytes] = None,
    file_name: Optional[str] = None,
) -> None:
    """
    Prepares a Note's text (and any attached PDF/TXT/MD file) so students can ask questions from it.
    """
    try:
        db.query(NoteChunk).filter(NoteChunk.note_id == note.id).delete()
        db.commit()

        sections: List[Dict[str, Any]] = []
        base_text = "\n".join(
            part for part in [note.title.strip(), f"Subject: {note.subject}" if note.subject else "", (note.content or "").strip()] if part
        ).strip()
        if base_text:
            sections.append({"page_number": 1, "text": base_text})

        if file_bytes and file_name:
            lower_name = file_name.lower()
            if lower_name.endswith(".pdf"):
                sections.extend(extract_pdf_pages(file_bytes))
            elif lower_name.endswith((".txt", ".md", ".csv")):
                try:
                    decoded = file_bytes.decode("utf-8", errors="ignore").strip()
                    if decoded:
                        sections.append({"page_number": 1, "text": re.sub(r"\s+", " ", decoded)})
                except Exception:
                    pass

        chunk_index = 0
        for sec in sections:
            for text_chunk in chunk_text(sec["text"]):
                embedding = generate_embedding(text_chunk)
                db.add(
                    NoteChunk(
                        note_id=note.id,
                        chunk_index=chunk_index,
                        page_number=sec["page_number"],
                        content=text_chunk,
                        embedding_json=json.dumps(embedding) if embedding else None,
                    )
                )
                chunk_index += 1

        note.search_status = "ready" if chunk_index > 0 else "empty"
        db.commit()
    except Exception:
        note.search_status = "failed"
        db.commit()


def _cosine_similarity(vec_a: List[float], vec_b: List[float]) -> float:
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def _keyword_score(query: str, text: str) -> float:
    q_tokens = set(re.findall(r"[a-zA-Z0-9]{2,}", query.lower()))
    if not q_tokens:
        return 0.0
    t_lower = text.lower()
    hits = sum(1 for tok in q_tokens if tok in t_lower)
    return hits / float(len(q_tokens))


def search_study_material(
    db: Session,
    query: str,
    pdf_id: Optional[int] = None,
    note_id: Optional[int] = None,
    top_k: int = 5,
) -> List[Dict[str, Any]]:
    """
    Searches across BOTH uploaded PDFs and Notes (interlinked!).
    - If pdf_id is set: searches that PDF (and any Notes linked to it).
    - If note_id is set: searches that Note (and its linked PDF, if any).
    - Otherwise: searches ALL Notes and ALL PDFs together.
    """
    query_embedding = generate_embedding(query)
    scored: List[tuple] = []

    target_pdf_ids: Optional[List[int]] = None
    target_note_ids: Optional[List[int]] = None

    if note_id:
        target_note_ids = [note_id]
        note_obj = db.query(Note).filter(Note.id == note_id).first()
        if note_obj and note_obj.linked_pdf_id:
            target_pdf_ids = [note_obj.linked_pdf_id]
        else:
            target_pdf_ids = []
    elif pdf_id:
        target_pdf_ids = [pdf_id]
        linked_notes = db.query(Note).filter(Note.linked_pdf_id == pdf_id).all()
        target_note_ids = [n.id for n in linked_notes]

    # Search PDF chunks
    if target_pdf_ids is None or len(target_pdf_ids) > 0:
        pq = db.query(PDFChunk, PDFDocument).join(PDFDocument, PDFChunk.pdf_id == PDFDocument.id)
        if target_pdf_ids is not None:
            pq = pq.filter(PDFChunk.pdf_id.in_(target_pdf_ids))
        for chunk, pdf_doc in pq.all():
            score = 0.0
            if query_embedding and chunk.embedding_json:
                try:
                    score = _cosine_similarity(query_embedding, json.loads(chunk.embedding_json))
                except Exception:
                    score = _keyword_score(query, chunk.content)
            else:
                score = _keyword_score(query, chunk.content)
            scored.append(
                (
                    score,
                    {
                        "source_kind": "pdf",
                        "pdf_id": pdf_doc.id,
                        "note_id": None,
                        "title": pdf_doc.title,
                        "page_number": chunk.page_number,
                        "content": chunk.content,
                        "score": round(float(score), 4),
                    },
                )
            )

    # Search Note chunks
    if target_note_ids is None or len(target_note_ids) > 0:
        nq = db.query(NoteChunk, Note).join(Note, NoteChunk.note_id == Note.id)
        if target_note_ids is not None:
            nq = nq.filter(NoteChunk.note_id.in_(target_note_ids))
        for chunk, note_doc in nq.all():
            score = 0.0
            if query_embedding and chunk.embedding_json:
                try:
                    score = _cosine_similarity(query_embedding, json.loads(chunk.embedding_json))
                except Exception:
                    score = _keyword_score(query, chunk.content)
            else:
                score = _keyword_score(query, chunk.content)
            scored.append(
                (
                    score,
                    {
                        "source_kind": "note",
                        "pdf_id": None,
                        "note_id": note_doc.id,
                        "title": note_doc.title,
                        "page_number": chunk.page_number,
                        "content": chunk.content,
                        "score": round(float(score), 4),
                    },
                )
            )

    scored.sort(key=lambda item: item[0], reverse=True)
    return [item[1] for item in scored[:top_k]]


# Backward-compatible helper alias
def search_pdf_chunks(
    db: Session,
    query: str,
    pdf_id: Optional[int] = None,
    top_k: int = 5,
) -> List[Dict[str, Any]]:
    rows = search_study_material(db, query=query, pdf_id=pdf_id, top_k=top_k)
    return [
        {
            **r,
            "pdf_title": r["title"],
        }
        for r in rows
    ]
