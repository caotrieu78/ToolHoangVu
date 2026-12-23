from app.api.endpoints.categories import router as categories_router
from app.api.endpoints.vault import router as vault_router
from app.api.endpoints.batch import router as batch_router
from app.api.endpoints.scrape import router as scrape_router
from app.api.endpoints.settings import router as settings_router
from app.api.endpoints.media import router as media_router
from app.api.endpoints.accounts import router as accounts_router
from app.api.endpoints.schedules import router as schedules_router
from app.api.endpoints.group import router as group_router
from app.api.endpoints.saved_groups import router as saved_groups_router
from app.api.endpoints.fanpages import router as fanpages_router
from app.api.endpoints.publish import router as publish_router

__all__ = [
    "categories_router",
    "vault_router",
    "batch_router",
    "scrape_router",
    "settings_router",
    "media_router",
    "accounts_router",
    "schedules_router",
    "group_router",
    "saved_groups_router",
    "fanpages_router",
    "publish_router",
]
