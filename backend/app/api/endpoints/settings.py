from fastapi import APIRouter
from app.models.post import SettingsUpdateRequest
from app.services.vault import vault_service
from app.services.scraper import scraper_service

router = APIRouter(prefix="/settings", tags=["Settings"])

@router.get("")
def get_settings():
    return {"status": "success", "data": vault_service.get_settings()}

@router.post("")
def update_settings(req: SettingsUpdateRequest):
    patch = {k: v for k, v in req.model_dump().items() if v is not None}
    updated = vault_service.update_settings(patch)
    scraper_service.set_cookies(updated.get("fb_cookies", ""))
    return {"status": "success", "data": updated}
