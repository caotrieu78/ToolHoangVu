import os
import shutil
import asyncio
import aiohttp
from typing import Optional, List, Dict, Any
from urllib.parse import urlparse
from pydantic import BaseModel, HttpUrl
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse, JSONResponse
import yt_dlp

from app.core.config import USER_AGENT_DESKTOP, VIDEOS_DIR
from app.services.scraper import URLValidator, scraper_service
from app.core.logger import logger

router = APIRouter(tags=["Facebook Video Downloader API (sh13y compatible)"])

class VideoQuality(str):
    BEST = "best"
    WORST = "worst"
    P360 = "360p"
    P720 = "720p"
    P1080 = "1080p"

class VideoDownloadRequest(BaseModel):
    url: str
    quality: Optional[str] = "best"

@router.get("/health")
async def health_check():
    return {
        "status": "healthy",
        "version": "1.0.0",
        "service": "Facebook Video Downloader API"
    }

@router.get("/qualities")
async def get_supported_qualities():
    return {
        "status": "success",
        "qualities": ["best", "worst", "360p", "720p", "1080p"],
        "descriptions": {
            "best": "Best available quality",
            "worst": "Worst available quality",
            "360p": "360p resolution",
            "720p": "720p resolution",
            "1080p": "1080p resolution"
        }
    }

def _extract_video_info_sync(url: str, quality: str = "best") -> Dict[str, Any]:
    """100% sh13y compatible video info extraction"""
    opts = {
        'quiet': True,
        'no_warnings': False,
        'extractaudio': False,
        'audioformat': 'mp3',
        'retries': 5,
        'fragment_retries': 5,
        'ignoreerrors': False,
        'no_check_certificate': True,
        'cookiefile': None,
        'extract_flat': False,
        'user_agent': USER_AGENT_DESKTOP,
        'merge_output_format': 'mp4',
        'postprocessors': [{
            'key': 'FFmpegVideoConvertor',
            'preferedformat': 'mp4',
        }],
    }

    if quality == "best":
        opts['format'] = 'best[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best'
    elif quality == "worst":
        opts['format'] = 'worst[ext=mp4]+bestaudio[ext=m4a]/worst[ext=mp4]/worst'
    elif quality == "360p":
        opts['format'] = 'best[height<=360][ext=mp4]+bestaudio[ext=m4a]/best[height<=360][ext=mp4]/best[height<=360]'
    elif quality == "720p":
        opts['format'] = 'best[height<=720][ext=mp4]+bestaudio[ext=m4a]/best[height<=720][ext=mp4]/best[height<=720]'
    elif quality == "1080p":
        opts['format'] = 'best[height<=1080][ext=mp4]+bestaudio[ext=m4a]/best[height<=1080][ext=mp4]/best[height<=1080]'
    else:
        opts['format'] = 'best[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best'

    ffmpeg_path = shutil.which("ffmpeg") or "/opt/homebrew/bin/ffmpeg"
    if os.path.exists(ffmpeg_path):
        opts['ffmpeg_location'] = ffmpeg_path

    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(url, download=False)
        if not info:
            raise ValueError("No video information found")

        video_info = {
            "title": info.get('title') or "Facebook Video",
            "duration": info.get('duration'),
            "thumbnail": info.get('thumbnail'),
            "uploader": info.get('uploader') or info.get('channel') or "Facebook Creator",
            "view_count": info.get('view_count'),
            "upload_date": info.get('upload_date')
        }

        download_url = info.get('url')
        available_formats = []
        formats = info.get('formats', [])

        for fmt in formats:
            if fmt.get('url') and fmt.get('height'):
                available_formats.append({
                    "quality": f"{fmt.get('height')}p",
                    "format_id": fmt.get('format_id', ''),
                    "ext": fmt.get('ext', 'mp4'),
                    "filesize": fmt.get('filesize'),
                    "url": fmt.get('url')
                })

        available_formats.sort(
            key=lambda x: int(x['quality'].replace('p', '')) if x['quality'].replace('p', '').isdigit() else 0,
            reverse=True
        )

        if not download_url and available_formats:
            download_url = available_formats[0]['url']

        return {
            "video_info": video_info,
            "download_url": download_url,
            "available_formats": available_formats[:10]
        }

@router.post("/info")
async def get_info(request: VideoDownloadRequest):
    """Extract Facebook video info without triggering local download (sh13y compatible)"""
    url = URLValidator.normalize_url(request.url)
    if not URLValidator.is_valid_url(url):
        raise HTTPException(status_code=400, detail={"status": "error", "message": "Invalid Facebook URL provided", "error_code": "INVALID_REQUEST"})

    loop = asyncio.get_event_loop()
    try:
        result = await loop.run_in_executor(None, lambda: _extract_video_info_sync(url, request.quality or "best"))
        return {
            "status": "success",
            "video_info": result["video_info"],
            "available_formats": result["available_formats"]
        }
    except Exception as e:
        logger.error(f"Error in /info endpoint: {e}")
        raise HTTPException(status_code=400, detail={"status": "error", "message": str(e), "error_code": "EXTRACTION_FAILED"})

@router.post("/download")
async def download_video(request: VideoDownloadRequest):
    """Extract video information and direct download link (sh13y compatible)"""
    url = URLValidator.normalize_url(request.url)
    if not URLValidator.is_valid_url(url):
        raise HTTPException(status_code=400, detail={"status": "error", "message": "Invalid Facebook URL provided", "error_code": "INVALID_REQUEST"})

    loop = asyncio.get_event_loop()
    try:
        result = await loop.run_in_executor(None, lambda: _extract_video_info_sync(url, request.quality or "best"))
        return {
            "status": "success",
            "video_info": result["video_info"],
            "download_url": result["download_url"],
            "available_formats": result["available_formats"]
        }
    except Exception as e:
        logger.error(f"Error in /download endpoint: {e}")
        raise HTTPException(status_code=400, detail={"status": "error", "message": str(e), "error_code": "DOWNLOAD_FAILED"})

@router.get("/stream/{video_id}")
async def stream_video(video_id: str, url: str):
    """Stream video file directly through server with attachment headers to avoid CORS (sh13y compatible)"""
    try:
        parsed_url = urlparse(url)
        if not parsed_url.scheme or not parsed_url.netloc:
            raise HTTPException(status_code=400, detail="Invalid URL")

        async def generate():
            timeout = aiohttp.ClientTimeout(total=600)
            async with aiohttp.ClientSession(timeout=timeout) as session:
                async with session.get(url, headers={'User-Agent': USER_AGENT_DESKTOP}) as response:
                    if response.status != 200:
                        raise HTTPException(status_code=response.status, detail="Failed to fetch video")
                    chunk_size = 64 * 1024
                    async for chunk in response.content.iter_chunked(chunk_size):
                        yield chunk

        return StreamingResponse(
            generate(),
            media_type="video/mp4",
            headers={
                "Content-Disposition": f'attachment; filename="{video_id}.mp4"',
                "Content-Type": "video/mp4",
                "Cache-Control": "no-cache",
                "Access-Control-Expose-Headers": "Content-Disposition"
            }
        )
    except Exception as e:
        logger.error(f"Streaming error: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to stream video: {str(e)}")
