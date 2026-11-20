import json
import asyncio
from typing import Optional
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from app.services.group_scraper import group_scraper_service

router = APIRouter(prefix="/group", tags=["Group Link Scraper"])

class GroupScrapeRequest(BaseModel):
    group_id: str
    start_date: str
    end_date: str
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    account_id: Optional[str] = None

@router.post("/start")
async def start_group_scrape(req: GroupScrapeRequest):
    try:
        job = group_scraper_service.create_and_start_job(
            group_input=req.group_id,
            start_date=req.start_date,
            end_date=req.end_date,
            start_time=req.start_time,
            end_time=req.end_time,
            account_id=req.account_id
        )
        return {
            "status": "success",
            "message": "Đã bắt đầu thu thập link bài viết trong nhóm",
            "job_id": job.id,
            "data": job.to_dict()
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=409, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/active")
def get_active_group_job():
    job = group_scraper_service.get_active_job()
    return {
        "status": "success",
        "data": job.to_dict() if job else None
    }

@router.get("/job/{job_id}")
def get_group_job(job_id: str):
    job = group_scraper_service.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Không tìm thấy tiến trình này.")
    return {
        "status": "success",
        "data": job.to_dict()
    }

@router.post("/stop/{job_id}")
def stop_group_scrape(job_id: str):
    success = group_scraper_service.stop_job(job_id)
    return {
        "status": "success" if success else "error",
        "message": "Đã gửi tín hiệu dừng cào nhóm",
        "success": success
    }

@router.post("/clear")
def clear_group_job():
    group_scraper_service.clear_active_job()
    return {
        "status": "success",
        "message": "Đã làm mới và xóa kết quả tiến trình"
    }

@router.get("/events")
async def group_events_sse(request: Request):
    """Server-Sent Events for live group scraping progress"""
    q = await group_scraper_service.subscribe()

    async def event_generator():
        try:
            while True:
                if await request.is_disconnected():
                    break
                try:
                    data = await asyncio.wait_for(q.get(), timeout=15.0)
                    yield f"data: {json.dumps(data, ensure_ascii=False)}\n\n"
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
        except asyncio.CancelledError:
            pass
        finally:
            group_scraper_service.unsubscribe(q)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )
