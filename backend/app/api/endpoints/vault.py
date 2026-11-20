from fastapi import APIRouter, HTTPException, Query
from typing import Optional, List
from app.models.post import PostUpdateRequest, BatchCategoryUpdateRequest, BatchDeleteRequest
from app.services.vault import vault_service

router = APIRouter(prefix="/vault", tags=["Vault"])

@router.post("/batch-delete")
def batch_delete_vault_items(req: BatchDeleteRequest):
    deleted_count = 0
    item_ids = req.get_item_ids()
    for item_id in item_ids:
        if vault_service.delete_item(item_id, delete_files=True):
            deleted_count += 1
    return {
        "status": "success", 
        "message": f"Đã xóa thành công {deleted_count} bài viết cùng toàn bộ file media!", 
        "deleted_count": deleted_count
    }

@router.post("/batch-category")
def batch_update_category(req: BatchCategoryUpdateRequest):
    item_ids = req.get_item_ids()
    for item_id in item_ids:
        vault_service.update_item(item_id, category_id=req.category_id)
    return {"status": "success", "message": f"Đã lưu {len(item_ids)} bài viết vào nhóm"}

@router.get("/dates")
def get_vault_dates():
    return {"status": "success", "data": vault_service.get_date_stats()}

@router.get("/cleanup-stats")
def get_cleanup_stats():
    return {"status": "success", "data": vault_service.get_storage_cleanup_stats()}

@router.post("/cleanup")
def cleanup_storage():
    res = vault_service.cleanup_storage()
    return {"status": "success", "data": res}

@router.get("/stats")
def get_vault_stats():
    return {"status": "success", "data": vault_service.get_stats()}

@router.get("")
def get_vault_items(
    category_id: Optional[str] = Query(None),
    date: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    media_type: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(60, ge=1, le=500)
):
    result = vault_service.get_items(category_id=category_id, search=search, media_type=media_type, date_str=date, page=page, limit=limit)
    return {"status": "success", "data": result}

@router.get("/{item_id}")
def get_vault_item(item_id: str):
    item = vault_service.get_item(item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài viết")
    return {"status": "success", "data": item}

@router.put("/{item_id}")
def update_vault_item(item_id: str, req: PostUpdateRequest):
    item = vault_service.update_item(item_id, caption=req.caption, category_id=req.category_id)
    if not item:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài viết")
    return {"status": "success", "data": item}

@router.delete("/{item_id}")
def delete_vault_item(item_id: str):
    success = vault_service.delete_item(item_id, delete_files=True)
    if not success:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài viết")
    return {"status": "success", "message": "Đã xóa bài viết và toàn bộ file đính kèm"}

@router.post("/open-folder")
def open_storage_folder():
    return vault_service.open_storage_folder()
