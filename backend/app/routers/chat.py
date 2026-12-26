import json
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import ChatMessage, User
from app.schemas import ChatAskRequest, ChatMessageOut
from app.services.llm import generate_chat_answer, web_search
from app.services.rag import search_study_material

router = APIRouter(prefix="/api/chat", tags=["Study Helper"])


def _to_out(msg: ChatMessage) -> ChatMessageOut:
    sources = []
    if msg.sources_json:
        try:
            sources = json.loads(msg.sources_json)
        except Exception:
            sources = []
    return ChatMessageOut(
        id=msg.id,
        pdf_id=msg.pdf_id,
        note_id=msg.note_id,
        mode=msg.mode,
        role=msg.role,
        message=msg.message,
        sources=sources,
        created_at=msg.created_at,
    )


@router.get("/history", response_model=List[ChatMessageOut])
def get_chat_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(ChatMessage)
        .filter(ChatMessage.user_id == current_user.id)
        .order_by(ChatMessage.created_at.asc())
        .limit(100)
        .all()
    )
    return [_to_out(r) for r in rows]


@router.delete("/history")
def clear_chat_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(ChatMessage).filter(ChatMessage.user_id == current_user.id).delete()
    db.commit()
    return {"message": "Questions cleared."}


@router.post("/ask", response_model=ChatMessageOut)
def ask_chatbot(
    payload: ChatAskRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # ALWAYS search BOTH Notes/PDFs AND Web Search — no mode picker needed
    mode = "hybrid"

    user_msg = ChatMessage(
        user_id=current_user.id,
        pdf_id=payload.pdf_id,
        note_id=payload.note_id,
        mode=mode,
        role="user",
        message=payload.question.strip(),
    )
    db.add(user_msg)
    db.commit()

    study_matches = search_study_material(
        db,
        query=payload.question,
        pdf_id=payload.pdf_id,
        note_id=payload.note_id,
        top_k=5,
    )
    web_results = web_search(payload.question, max_results=5)

    answer_text, sources = generate_chat_answer(
        question=payload.question.strip(),
        mode=mode,
        pdf_chunks=study_matches,
        web_results=web_results,
        lang=payload.lang or "hi",
    )

    assistant_msg = ChatMessage(
        user_id=current_user.id,
        pdf_id=payload.pdf_id,
        note_id=payload.note_id,
        mode=mode,
        role="assistant",
        message=answer_text,
        sources_json=json.dumps(sources),
    )
    db.add(assistant_msg)
    db.commit()
    db.refresh(assistant_msg)
    return _to_out(assistant_msg)
