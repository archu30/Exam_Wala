import os
import re
import uuid
from typing import Tuple

import httpx

from app.config import settings


def _safe_filename(original_name: str) -> str:
    base = os.path.basename(original_name or "file")
    base = re.sub(r"[^a-zA-Z0-9._-]", "_", base)
    return f"{uuid.uuid4().hex[:12]}_{base}"


def use_supabase() -> bool:
    return bool(settings.SUPABASE_URL.strip() and settings.SUPABASE_SERVICE_ROLE_KEY.strip())


def upload_file(file_bytes: bytes, original_name: str, folder: str = "general", content_type: str = "application/octet-stream") -> Tuple[str, str]:
    """
    Uploads file to Supabase Storage if configured; otherwise saves locally inside backend/uploads.
    Returns (storage_path, file_url).
    """
    safe_name = _safe_filename(original_name)
    storage_path = f"{folder}/{safe_name}"

    if use_supabase():
        base_url = settings.SUPABASE_URL.rstrip("/")
        bucket = settings.SUPABASE_STORAGE_BUCKET
        upload_url = f"{base_url}/storage/v1/object/{bucket}/{storage_path}"
        headers = {
            "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY}",
            "apikey": settings.SUPABASE_SERVICE_ROLE_KEY,
            "Content-Type": content_type,
            "x-upsert": "true",
        }
        with httpx.Client(timeout=60.0) as client:
            resp = client.post(upload_url, content=file_bytes, headers=headers)
            if resp.status_code not in (200, 201):
                raise RuntimeError(f"Supabase upload failed ({resp.status_code}): {resp.text[:300]}")
        public_url = f"{base_url}/storage/v1/object/public/{bucket}/{storage_path}"
        return storage_path, public_url

    # Local fallback for dev
    target_dir = os.path.join(settings.UPLOAD_DIR, folder)
    os.makedirs(target_dir, exist_ok=True)
    disk_path = os.path.join(target_dir, safe_name)
    with open(disk_path, "wb") as f:
        f.write(file_bytes)
    return storage_path, f"/uploads/{storage_path}"


def read_file_bytes(storage_path: str) -> bytes:
    if use_supabase():
        base_url = settings.SUPABASE_URL.rstrip("/")
        bucket = settings.SUPABASE_STORAGE_BUCKET
        url = f"{base_url}/storage/v1/object/{bucket}/{storage_path}"
        headers = {
            "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY}",
            "apikey": settings.SUPABASE_SERVICE_ROLE_KEY,
        }
        with httpx.Client(timeout=60.0) as client:
            resp = client.get(url, headers=headers)
            resp.raise_for_status()
            return resp.content

    disk_path = os.path.join(settings.UPLOAD_DIR, storage_path)
    with open(disk_path, "rb") as f:
        return f.read()


def delete_file(storage_path: str) -> None:
    if not storage_path:
        return
    try:
        if use_supabase():
            base_url = settings.SUPABASE_URL.rstrip("/")
            bucket = settings.SUPABASE_STORAGE_BUCKET
            url = f"{base_url}/storage/v1/object/{bucket}/{storage_path}"
            headers = {
                "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY}",
                "apikey": settings.SUPABASE_SERVICE_ROLE_KEY,
            }
            with httpx.Client(timeout=30.0) as client:
                client.delete(url, headers=headers)
        else:
            disk_path = os.path.join(settings.UPLOAD_DIR, storage_path)
            if os.path.exists(disk_path):
                os.remove(disk_path)
    except Exception:
        pass
