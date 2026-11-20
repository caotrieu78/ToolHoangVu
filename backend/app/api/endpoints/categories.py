from fastapi import APIRouter, HTTPException
from app.models.category import CategoryCreate, CategoryUpdate
from app.services.vault import vault_service

router = APIRouter(prefix="/categories", tags=["Categories"])

@router.get("")
def get_categories():
    return {"status": "success", "data": vault_service.get_categories()}

@router.post("")
def create_category(req: CategoryCreate):
    cat = vault_service.create_category(req.name, req.description or "", req.color or "#6366f1")
    return {"status": "success", "data": cat}

@router.put("/{cat_id}")
def update_category(cat_id: str, req: CategoryUpdate):
    cat = vault_service.update_category(cat_id, req.name, req.description or "", req.color)
    if not cat:
        raise HTTPException(status_code=404, detail="Không tìm thấy danh mục")
    return {"status": "success", "data": cat}

@router.delete("/{cat_id}")
def delete_category(cat_id: str):
    if cat_id == "cat_default":
        raise HTTPException(status_code=400, detail="Không thể xóa danh mục mặc định")
    success = vault_service.delete_category(cat_id)
    if not success:
        raise HTTPException(status_code=404, detail="Không tìm thấy danh mục")
    return {"status": "success", "message": "Đã xóa danh mục"}
