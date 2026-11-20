from fastapi import APIRouter, HTTPException
from app.models.post import SingleScrapeRequest
from app.services.scraper import scraper_service
from app.services.vault import vault_service
from app.core.logger import logger

router = APIRouter(prefix="/scrape", tags=["Scrape"])

@router.post("/single")
async def scrape_single_url(req: SingleScrapeRequest):
    if not req.url or not req.url.strip().startswith("http"):
        raise HTTPException(status_code=400, detail="Vui lòng cung cấp link Facebook hợp lệ (http/https)")
    
    settings = vault_service.get_settings()
    scraper_service.set_cookies(settings.get("fb_cookies", ""))

    try:
        data = await scraper_service.scrape(req.url)
        data["category_id"] = req.category_id or "cat_default"
        saved = vault_service.add_item(data)
        return {"status": "success", "data": saved}
    except Exception as e:
        logger.error(f"Single scrape error: {e}")
        raise HTTPException(status_code=500, detail=f"Lỗi khi cào bài viết: {str(e)}")
