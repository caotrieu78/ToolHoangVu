from fastapi import APIRouter, HTTPException, BackgroundTasks
from pydantic import BaseModel
from typing import Optional

from app.services.publisher import publisher_service

router = APIRouter(prefix="/publish", tags=["Publish Automation"])


class ToggleSchedulerRequest(BaseModel):
    enabled: bool


class PublishRunRequest(BaseModel):
    headless: Optional[bool] = True


@router.get("/status")
def get_publish_status():
    return {"status": "success", "data": publisher_service.get_status()}


@router.post("/toggle-scheduler")
def toggle_scheduler(req: ToggleSchedulerRequest):
    publisher_service.set_auto_publish(req.enabled)
    return {"status": "success", "data": publisher_service.get_status()}


@router.get("/logs")
def get_publish_logs():
    return {"status": "success", "data": publisher_service.get_logs()}


@router.get("/history")
def get_publish_history():
    return {"status": "success", "data": publisher_service.get_posted_history()}


@router.post("/run/{sch_id}")
def run_publish_schedule(sch_id: str, req: Optional[PublishRunRequest] = None):
    try:
        headless = req.headless if req and req.headless is not None else True
        result = publisher_service.publish_schedule(sch_id, headless=headless)
        return {"status": "success", "data": result}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
