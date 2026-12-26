import hashlib
from typing import Dict, List

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import TranslationCache, User
from app.schemas import TranslateBatchRequest
from app.services.llm import translate_texts_batch

router = APIRouter(prefix="/api/translate", tags=["Translate"])


def _hash_text(text: str) -> str:
    return hashlib.sha256((text or "").encode("utf-8")).hexdigest()


@router.post("/batch")
def translate_batch(
    payload: TranslateBatchRequest,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_lang = "en" if (payload.target_lang or "hi").lower().startswith("en") else "hi"
    unique_texts: List[str] = []
    seen = set()
    for t in payload.texts:
        s = (t or "").strip()
        if s and s not in seen:
            unique_texts.append(s)
            seen.add(s)

    if not unique_texts:
        return {"target_lang": target_lang, "translations": {}}

    result_map: Dict[str, str] = {}
    missing: List[str] = []
    missing_hashes: Dict[str, str] = {}

    # Check DB cache first
    hashes = [_hash_text(t) for t in unique_texts]
    cached_rows = (
        db.query(TranslationCache)
        .filter(
            TranslationCache.target_lang == target_lang,
            TranslationCache.text_hash.in_(hashes),
        )
        .all()
    )
    cached_by_hash = {row.text_hash: row.translated_text for row in cached_rows}

    for text_val in unique_texts:
        h = _hash_text(text_val)
        if h in cached_by_hash:
            result_map[text_val] = cached_by_hash[h]
        else:
            missing.append(text_val)
            missing_hashes[text_val] = h

    if missing:
        # Translate in manageable batches of 25 strings per call
        for i in range(0, len(missing), 25):
            chunk = missing[i : i + 25]
            translated_chunk = translate_texts_batch(chunk, target_lang=target_lang)
            for orig, trans in zip(chunk, translated_chunk):
                clean_trans = (trans or orig).strip()
                result_map[orig] = clean_trans
                # Only cache if translation actually succeeded (avoid caching failed identical retries unnecessarily unless same lang)
                if clean_trans:
                    try:
                        db.add(
                            TranslationCache(
                                text_hash=missing_hashes[orig],
                                target_lang=target_lang,
                                source_text=orig,
                                translated_text=clean_trans,
                            )
                        )
                        db.commit()
                    except Exception:
                        db.rollback()

    return {"target_lang": target_lang, "translations": result_map}
