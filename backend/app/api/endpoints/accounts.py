from fastapi import APIRouter, HTTPException
from typing import List, Dict, Any
from app.models.account import FbAccountCreate, FbAccountUpdate, FbAccountImportRequest
from app.services.account import account_service

router = APIRouter(prefix="/accounts", tags=["Facebook Accounts"])

@router.get("")
def get_accounts():
    return {"status": "success", "data": account_service.get_accounts()}

@router.post("")
def create_account(req: FbAccountCreate):
    acc = account_service.create_account(
        uid=req.uid,
        name=req.name or "",
        cookie=req.cookie,
        proxy=req.proxy or "",
        password=req.password or "",
        twoFa=req.twoFa or "",
        token=req.token or "",
        email=req.email or "",
        emailPassword=req.emailPassword or ""
    )
    return {"status": "success", "data": acc}

@router.post("/import")
def import_accounts(req: FbAccountImportRequest):
    count = account_service.import_raw_accounts(req.raw_data, req.proxy or "")
    return {"status": "success", "imported": count, "message": f"Đã nhập thành công {count} tài khoản!"}

@router.put("/{acc_id}")
def update_account(acc_id: str, req: FbAccountUpdate):
    patch = {k: v for k, v in req.model_dump().items() if v is not None}
    acc = account_service.update_account(acc_id, patch)
    if not acc:
        raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản")
    return {"status": "success", "data": acc}

@router.delete("/{acc_id}")
def delete_account(acc_id: str):
    success = account_service.delete_account(acc_id)
    if not success:
        raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản")
    return {"status": "success", "message": "Đã xóa tài khoản"}

@router.post("/{acc_id}/check-live")
def check_live_account(acc_id: str):
    res = account_service.check_live(acc_id)
    return res

@router.post("/{acc_id}/duplicate")
def duplicate_account(acc_id: str):
    acc = account_service.duplicate_account(acc_id)
    if not acc:
        raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản để nhân bản")
    return {
        "status": "success",
        "data": acc,
        "message": f"Đã nhân bản luồng đăng '{acc['name']}'!",
    }

@router.post("/{acc_id}/set-active")
def set_active_scraper_account(acc_id: str):
    success = account_service.set_active_account(acc_id)
    if not success:
        raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản")
    return {"status": "success", "message": "Đã thiết lập làm tài khoản cào bài chính"}
