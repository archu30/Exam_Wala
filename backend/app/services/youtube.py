import re
from typing import Optional, Tuple

import httpx

from app.config import settings

YT_PATTERNS = [
    r"(?:youtube\.com/watch\?v=|youtu\.be/|youtube\.com/embed/|youtube\.com/shorts/)([A-Za-z0-9_-]{11})",
    r"[?&]v=([A-Za-z0-9_-]{11})",
]


def extract_youtube_id(url: str) -> Optional[str]:
    cleaned = (url or "").strip()
    for pattern in YT_PATTERNS:
        match = re.search(pattern, cleaned)
        if match:
            return match.group(1)
    if re.fullmatch(r"[A-Za-z0-9_-]{11}", cleaned):
        return cleaned
    return None


def _parse_iso8601_duration(duration: str) -> int:
    # Example: PT1H2M30S
    match = re.match(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", duration or "")
    if not match:
        return 0
    hours = int(match.group(1) or 0)
    minutes = int(match.group(2) or 0)
    seconds = int(match.group(3) or 0)
    return hours * 3600 + minutes * 60 + seconds


def fetch_video_metadata(youtube_id: str, manual_duration_minutes: Optional[float] = None) -> Tuple[Optional[int], bool]:
    """
    Returns (duration_seconds, allow_embed).
    If duration > YT_MAX_EMBED_MINUTES or embedding disabled -> allow_embed = False ("Watch on YouTube").
    """
    max_seconds = max(1, settings.YT_MAX_EMBED_MINUTES) * 60
    duration_seconds = int(manual_duration_minutes * 60) if manual_duration_minutes is not None and manual_duration_minutes > 0 else None
    allow_embed = True

    if settings.YOUTUBE_API_KEY.strip():
        try:
            url = "https://www.googleapis.com/youtube/v3/videos"
            params = {
                "part": "contentDetails,status",
                "id": youtube_id,
                "key": settings.YOUTUBE_API_KEY.strip(),
            }
            with httpx.Client(timeout=10.0) as client:
                resp = client.get(url, params=params)
                if resp.status_code == 200:
                    data = resp.json()
                    items = data.get("items") or []
                    if items:
                        iso_dur = items[0].get("contentDetails", {}).get("duration", "")
                        parsed = _parse_iso8601_duration(iso_dur)
                        if parsed > 0:
                            duration_seconds = parsed
                        embeddable = items[0].get("status", {}).get("embeddable", True)
                        if not embeddable:
                            allow_embed = False
        except Exception:
            pass

    if duration_seconds is not None and duration_seconds > max_seconds:
        allow_embed = False

    return duration_seconds, allow_embed
