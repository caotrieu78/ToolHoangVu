import json
import asyncio
from typing import List
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from app.models.job import BatchCreateRequest
from app.services.queue import queue_service

router = APIRouter(prefix="/batch", tags=["Batch Queue"])

class SaveBatchItemRequest(BaseModel):
    item_id: str
    category_id: str

class SaveBatchSelectedRequest(BaseModel):
    item_ids: List[str]
    category_id: str

class SaveBatchAllRequest(BaseModel):
    category_id: str

@router.post("/start")
@router.post("/create")
async def create_batch(req: BatchCreateRequest):
    try:
        job = queue_service.create_batch(req.urls, req.category_id or "cat_default", auto_save=bool(req.auto_save))
        queue_service.start_batch(job["id"])
        return {"status": "success", "data": job, "job_id": job["id"]}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=409, detail=str(e))

@router.get("/active")
def get_active_batch():
    job = queue_service.get_active_job()
    return {"status": "success", "data": job}

@router.get("/events")
@router.get("/events/stream")
async def batch_events_sse(request: Request):
    """Server-Sent Events for real-time progress update"""
    q = await queue_service.subscribe()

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
            queue_service.unsubscribe(q)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )

@router.get("/{job_id}")
def get_batch_job(job_id: str):
    job = queue_service.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Không tìm thấy tiến trình này")
    return {"status": "success", "data": job}

@router.post("/dismiss/{job_id}")
@router.post("/{job_id}/dismiss")
def dismiss_batch_job(job_id: str):
    success = queue_service.dismiss_batch(job_id)
    return {"status": "success" if success else "error", "message": "Đã đóng tiến trình"}

@router.post("/stop/{job_id}")
@router.post("/{job_id}/stop")
async def stop_batch_job(job_id: str):
    success = await queue_service.stop_batch(job_id)
    return {"status": "success" if success else "error", "message": "Đã yêu cầu dừng tiến trình", "success": success}

@router.post("/resume/{job_id}")
@router.post("/{job_id}/resume")
async def resume_batch_job(job_id: str):
    success = await queue_service.resume_batch(job_id)
    return {"status": "success" if success else "error", "message": "Đã tiếp tục tiến trình tải", "success": success}

@router.post("/{job_id}/save-item")
async def save_batch_item(job_id: str, req: SaveBatchItemRequest):
    try:
        saved = queue_service.save_item_to_vault(job_id, req.item_id, req.category_id)
        job = queue_service.get_job(job_id)
        await queue_service._notify_subscribers({"type": "job_updated", "job": job})
        return {"status": "success", "data": saved, "job": job, "message": "Đã lưu bài viết vào kho thành công!"}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/{job_id}/save-selected")
async def save_batch_selected_items(job_id: str, req: SaveBatchSelectedRequest):
    try:
        count = queue_service.save_selected_to_vault(job_id, req.item_ids, req.category_id)
        job = queue_service.get_job(job_id)
        await queue_service._notify_subscribers({"type": "job_updated", "job": job})
        return {"status": "success", "saved_count": count, "job": job, "message": f"Đã lưu thành công {count} bài viết vào kho!"}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/{job_id}/save-all")
async def save_all_batch_items(job_id: str, req: SaveBatchAllRequest):
    try:
        count = queue_service.save_all_to_vault(job_id, req.category_id)
        job = queue_service.get_job(job_id)
        await queue_service._notify_subscribers({"type": "job_updated", "job": job})
        return {"status": "success", "saved_count": count, "job": job, "message": f"Đã lưu thành công {count} bài viết vào kho!"}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
