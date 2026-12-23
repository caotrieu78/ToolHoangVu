from fastapi import APIRouter
from app.api.endpoints import (
    categories_router,
    vault_router,
    batch_router,
    scrape_router,
    settings_router,
    media_router,
    accounts_router,
    schedules_router,
    group_router,
    saved_groups_router,
    fanpages_router,
    publish_router
)

api_router = APIRouter(prefix="/api")
api_router.include_router(categories_router)
api_router.include_router(vault_router)
api_router.include_router(batch_router)
api_router.include_router(scrape_router)
api_router.include_router(settings_router)
api_router.include_router(media_router)
api_router.include_router(accounts_router)
api_router.include_router(schedules_router)
api_router.include_router(group_router)
api_router.include_router(saved_groups_router)
api_router.include_router(fanpages_router)
api_router.include_router(publish_router)
