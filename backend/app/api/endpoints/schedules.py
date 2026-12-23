import re
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app.services.schedule import schedule_service
from app.services.vault import vault_service

router = APIRouter(prefix="/schedules", tags=["Post Schedules"])

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
TIME_RE = re.compile(r"^\d{2}:\d{2}$")


class ScheduleItemInput(BaseModel):
    vault_item_id: str
    time: str
    target_type: Optional[str] = "group"
    target_group_id: Optional[str] = None
    target_group_name: Optional[str] = None
    target_page_id: Optional[str] = None
    target_page_name: Optional[str] = None
    post_as_page_id: Optional[str] = None
    post_as_page_name: Optional[str] = None


class ScheduleCreate(BaseModel):
    account_id: str
    date: str
    time: Optional[str] = "08:00"
    vault_item_ids: Optional[List[str]] = Field(default_factory=list)
    items: Optional[List[ScheduleItemInput]] = None
    target_type: Optional[str] = "group"
    target_group_id: Optional[str] = None
    target_group_name: Optional[str] = None
    target_page_id: Optional[str] = None
    target_page_name: Optional[str] = None
    post_as_page_id: Optional[str] = None
    post_as_page_name: Optional[str] = None


class ScheduleUpdate(BaseModel):
    date: Optional[str] = None
    time: Optional[str] = None
    status: Optional[str] = None
    target_type: Optional[str] = None
    target_group_id: Optional[str] = None
    target_group_name: Optional[str] = None
    target_page_id: Optional[str] = None
    target_page_name: Optional[str] = None
    post_as_page_id: Optional[str] = None
    post_as_page_name: Optional[str] = None


def _with_item(s: dict) -> dict:
    item = vault_service.get_item(s.get("vault_item_id", "")) or {}
    return {
        **s,
        "item": {
            "id": item.get("id"),
            "caption": item.get("caption") or item.get("title") or "",
            "author": item.get("author", ""),
            "type": item.get("type", ""),
            "thumbnail": item.get("thumbnail", ""),
            "media_count": len(item.get("media_files") or []),
        } if item else None,
    }


@router.get("")
def list_schedules(
    account_id: Optional[str] = Query(None),
    month: Optional[str] = Query(None),
    page_id: Optional[str] = Query(None),
    mode: Optional[str] = Query(None),
):
    items = [_with_item(s) for s in schedule_service.list(account_id=account_id, month=month, page_id=page_id, mode=mode)]
    return {"status": "success", "data": items}


@router.get("/counts")
def schedule_counts():
    return {"status": "success", "data": schedule_service.counts_by_account()}


@router.get("/page-counts")
def schedule_page_counts():
    return {"status": "success", "data": schedule_service.counts_by_page()}


@router.post("")
def create_schedules(req: ScheduleCreate):
    if not DATE_RE.match(req.date):
        raise HTTPException(status_code=400, detail="Ngày không hợp lệ")

    import time as _t
    now_lt = _t.localtime()
    today_str = f"{now_lt.tm_year:04d}-{now_lt.tm_mon:02d}-{now_lt.tm_mday:02d}"
    current_time_str = f"{now_lt.tm_hour:02d}:{now_lt.tm_min:02d}"

    if req.date < today_str:
        raise HTTPException(status_code=400, detail="Không thể lên lịch cho ngày trong quá khứ.")

    if req.date == today_str:
        if req.items:
            for it in req.items:
                if it.time < current_time_str:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Không thể chọn giờ ({it.time}) trong quá khứ. Giờ hiện tại là {current_time_str}."
                    )
        elif req.time and req.time < current_time_str:
            raise HTTPException(
                status_code=400,
                detail=f"Không thể chọn giờ ({req.time}) trong quá khứ. Giờ hiện tại là {current_time_str}."
            )

    if req.items:
        entries = []
        for it in req.items:
            if not TIME_RE.match(it.time):
                raise HTTPException(status_code=400, detail=f"Giờ '{it.time}' không hợp lệ")
            entries.append({
                "vault_item_id": it.vault_item_id,
                "time": it.time,
                "target_type": it.target_type or req.target_type or "group",
                "target_group_id": it.target_group_id if it.target_group_id is not None else req.target_group_id,
                "target_group_name": it.target_group_name if it.target_group_name is not None else req.target_group_name,
                "target_page_id": it.target_page_id if it.target_page_id is not None else req.target_page_id,
                "target_page_name": it.target_page_name if it.target_page_name is not None else req.target_page_name,
                "post_as_page_id": it.post_as_page_id if it.post_as_page_id is not None else req.post_as_page_id,
                "post_as_page_name": it.post_as_page_name if it.post_as_page_name is not None else req.post_as_page_name,
            })
        created = schedule_service.create_batch(
            req.account_id,
            req.date,
            entries,
            default_target_type=req.target_type or "group",
            default_group_id=req.target_group_id,
            default_group_name=req.target_group_name,
            default_page_id=req.target_page_id,
            default_page_name=req.target_page_name,
            default_post_as_page_id=req.post_as_page_id,
            default_post_as_page_name=req.post_as_page_name,
        )
        return {"status": "success", "data": [_with_item(s) for s in created]}

    if not req.time or not TIME_RE.match(req.time):
        raise HTTPException(status_code=400, detail="Giờ không hợp lệ")
    if not req.vault_item_ids:
        raise HTTPException(status_code=400, detail="Chưa chọn bài nào")
    created = schedule_service.create_many(
        req.account_id,
        req.date,
        req.time,
        req.vault_item_ids,
        target_type=req.target_type or "group",
        target_group_id=req.target_group_id,
        target_group_name=req.target_group_name,
        target_page_id=req.target_page_id,
        target_page_name=req.target_page_name,
        post_as_page_id=req.post_as_page_id,
        post_as_page_name=req.post_as_page_name,
    )
    return {"status": "success", "data": [_with_item(s) for s in created]}


@router.put("/{sch_id}")
def update_schedule(sch_id: str, req: ScheduleUpdate):
    if req.date and not DATE_RE.match(req.date):
        raise HTTPException(status_code=400, detail="Ngày không hợp lệ")
    if req.time and not TIME_RE.match(req.time):
        raise HTTPException(status_code=400, detail="Giờ không hợp lệ")

    import time as _t
    now_lt = _t.localtime()
    today_str = f"{now_lt.tm_year:04d}-{now_lt.tm_mon:02d}-{now_lt.tm_mday:02d}"
    current_time_str = f"{now_lt.tm_hour:02d}:{now_lt.tm_min:02d}"

    existing = next((s for s in schedule_service.list() if s["id"] == sch_id), None)
    if existing:
        target_date = req.date or existing.get("date", "")
        target_time = req.time or existing.get("time", "")
        if req.date and target_date < today_str:
            raise HTTPException(status_code=400, detail="Không thể dời lịch sang ngày trong quá khứ.")
        if req.time and target_date == today_str and target_time < current_time_str:
            raise HTTPException(
                status_code=400,
                detail=f"Không thể chọn giờ ({target_time}) trong quá khứ. Giờ hiện tại là {current_time_str}."
            )

    s = schedule_service.update(sch_id, req.model_dump(exclude_none=True))
    if not s:
        raise HTTPException(status_code=404, detail="Không tìm thấy lịch đăng")
    return {"status": "success", "data": _with_item(s)}


@router.delete("/{sch_id}")
def delete_schedule(sch_id: str):
    if not schedule_service.delete(sch_id):
        raise HTTPException(status_code=404, detail="Không tìm thấy lịch đăng")
    return {"status": "success"}
