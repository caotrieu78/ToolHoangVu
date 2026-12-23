from typing import Optional, List
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from app.services.saved_groups import saved_group_service

router = APIRouter(prefix="/saved-groups", tags=["Saved Facebook Groups"])


class SavedGroupCreate(BaseModel):
    group_input: str
    name: Optional[str] = None
    category: Optional[str] = None
    note: Optional[str] = None
    for_scrape: Optional[bool] = True
    for_publish: Optional[bool] = True


class SavedGroupUpdate(BaseModel):
    name: Optional[str] = None
    group_input: Optional[str] = None
    group_id: Optional[str] = None
    url: Optional[str] = None
    category: Optional[str] = None
    note: Optional[str] = None
    for_scrape: Optional[bool] = None
    for_publish: Optional[bool] = None


class SavedGroupBulkImport(BaseModel):
    raw_text: str
    default_category: Optional[str] = None
    for_scrape: Optional[bool] = True
    for_publish: Optional[bool] = True


class CategoryCreate(BaseModel):
    name: str


@router.get("")
def list_saved_groups(
    category: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    purpose: Optional[str] = Query(None),
):
    return {"status": "success", "data": saved_group_service.list(category, search, purpose)}


@router.get("/categories")
def list_categories():
    return {"status": "success", "data": saved_group_service.list_categories()}


@router.post("/categories")
def add_category(req: CategoryCreate):
    try:
        cats = saved_group_service.add_category(req.name)
        return {"status": "success", "data": cats}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.delete("/categories/{name}")
def delete_category(name: str):
    cats = saved_group_service.delete_category(name)
    return {"status": "success", "data": cats}


@router.post("")
def add_saved_group(req: SavedGroupCreate):
    try:
        item = saved_group_service.add(
            req.group_input,
            name=req.name,
            category=req.category,
            note=req.note,
            for_scrape=True if req.for_scrape is None else req.for_scrape,
            for_publish=True if req.for_publish is None else req.for_publish,
        )
        return {"status": "success", "data": item}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.put("/{group_id}")
def update_saved_group(group_id: str, req: SavedGroupUpdate):
    item = saved_group_service.update(group_id, req.model_dump())
    if not item:
        raise HTTPException(status_code=404, detail="Không tìm thấy nhóm")
    return {"status": "success", "data": item}


@router.delete("/{group_id}")
def delete_saved_group(group_id: str):
    if not saved_group_service.delete(group_id):
        raise HTTPException(status_code=404, detail="Không tìm thấy nhóm")
    return {"status": "success"}


@router.post("/bulk")
def import_bulk_groups(req: SavedGroupBulkImport):
    try:
        count = saved_group_service.import_bulk(
            req.raw_text,
            req.default_category,
            for_scrape=True if req.for_scrape is None else req.for_scrape,
            for_publish=True if req.for_publish is None else req.for_publish,
        )
        return {"status": "success", "data": {"imported": count}}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
