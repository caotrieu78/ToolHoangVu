from pydantic import BaseModel, Field
from typing import List, Optional, Literal

class MediaFile(BaseModel):
    type: Literal["video", "image"]
    filename: str
    path: str
    url: str
    size: int

class PostItem(BaseModel):
    id: str
    original_url: str
    canonical_url: Optional[str] = ""
    title: Optional[str] = ""
    caption: str = ""
    author: Optional[str] = "Facebook"
    type: Literal["video", "reel", "album", "photo", "text"] = "video"
    category_id: str = "cat_default"
    thumbnail: Optional[str] = ""
    media_files: List[MediaFile] = []
    created_at: int
    status: Optional[str] = "success"

class PostUpdateRequest(BaseModel):
    caption: Optional[str] = None
    category_id: Optional[str] = None

class BatchCategoryUpdateRequest(BaseModel):
    item_ids: Optional[List[str]] = None
    ids: Optional[List[str]] = None
    category_id: str

    def get_item_ids(self) -> List[str]:
        return self.item_ids or self.ids or []

class BatchDeleteRequest(BaseModel):
    item_ids: Optional[List[str]] = None
    ids: Optional[List[str]] = None

    def get_item_ids(self) -> List[str]:
        return self.item_ids or self.ids or []

class SingleScrapeRequest(BaseModel):
    url: str = Field(..., min_length=5)
    category_id: Optional[str] = "cat_default"

class SettingsUpdateRequest(BaseModel):
    fb_cookies: Optional[str] = None
    download_resolution: Optional[str] = None
    max_images_per_post: Optional[int] = None
