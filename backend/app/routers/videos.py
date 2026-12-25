from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.auth import get_current_user, require_admin
from app.database import get_db
from app.models import User, YouTubeVideo
from app.schemas import VideoCreate, VideoOut
from app.services.youtube import extract_youtube_id, fetch_video_metadata

router = APIRouter(prefix="/api/videos", tags=["Videos"])


@router.get("", response_model=List[VideoOut])
def list_videos(
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return db.query(YouTubeVideo).order_by(YouTubeVideo.created_at.desc()).all()


@router.post("", response_model=VideoOut, status_code=201)
def create_video(
    payload: VideoCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    yt_id = extract_youtube_id(payload.youtube_url)
    if not yt_id:
        raise HTTPException(status_code=400, detail="Invalid YouTube URL. Please paste a valid YouTube link.")

    duration_seconds, allow_embed = fetch_video_metadata(yt_id, payload.duration_minutes)

    video = YouTubeVideo(
        title=payload.title.strip(),
        description=(payload.description or "").strip(),
        youtube_url=f"https://www.youtube.com/watch?v={yt_id}",
        youtube_id=yt_id,
        duration_seconds=duration_seconds,
        allow_embed=allow_embed,
        added_by=admin.id,
    )
    db.add(video)
    db.commit()
    db.refresh(video)
    return video


@router.delete("/{video_id}")
def delete_video(
    video_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    video = db.query(YouTubeVideo).filter(YouTubeVideo.id == video_id).first()
    if not video:
        raise HTTPException(status_code=404, detail="Video not found.")
    db.delete(video)
    db.commit()
    return {"message": "Video deleted successfully."}
