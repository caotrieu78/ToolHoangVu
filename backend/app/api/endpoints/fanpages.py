from typing import Optional
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from app.services.fanpages import fanpage_service

router = APIRouter(prefix="/fanpages", tags=["Facebook Fanpages"])


class FanpageCreateRequest(BaseModel):
    account_id: str
    page_input: str
    name: Optional[str] = ""
    avatar: Optional[str] = ""
    note: Optional[str] = ""


class FanpageUpdateRequest(BaseModel):
    account_id: Optional[str] = None
    page_input: Optional[str] = None
    page_id: Optional[str] = None
    name: Optional[str] = None
    avatar: Optional[str] = None
    note: Optional[str] = None


@router.get("")
def list_fanpages(
    account_id: Optional[str] = Query(None),
    account_uid: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
):
    return {
        "status": "success",
        "data": fanpage_service.list(account_id=account_id, account_uid=account_uid, search=search),
    }


@router.post("")
def create_fanpage(req: FanpageCreateRequest):
    try:
        fp = fanpage_service.create(
            account_id=req.account_id,
            page_input=req.page_input,
            name=req.name or "",
            avatar=req.avatar or "",
            note=req.note or "",
        )
        return {"status": "success", "data": fp, "message": f"Đã lưu Fanpage '{fp['name']}'!"}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.put("/{fp_id}")
def update_fanpage(fp_id: str, req: FanpageUpdateRequest):
    patch = {k: v for k, v in req.model_dump().items() if v is not None}
    fp = fanpage_service.update(fp_id, patch)
    if not fp:
        raise HTTPException(status_code=404, detail="Không tìm thấy Fanpage")
    return {"status": "success", "data": fp, "message": f"Đã cập nhật Fanpage '{fp['name']}'!"}


@router.delete("/{fp_id}")
def delete_fanpage(fp_id: str):
    if not fanpage_service.delete(fp_id):
        raise HTTPException(status_code=404, detail="Không tìm thấy Fanpage")
    return {"status": "success", "message": "Đã xóa Fanpage"}


@router.post("/scan/{acc_id}")
def scan_fanpages(acc_id: str):
    try:
        res = fanpage_service.scan_from_account(acc_id)
        return {"status": "success", "data": res, "message": res.get("message", "")}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
