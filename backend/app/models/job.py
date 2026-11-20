from pydantic import BaseModel, Field
from typing import List, Optional, Any, Literal

class BatchItem(BaseModel):
    id: str
    url: str
    status: Literal["pending", "processing", "success", "failed"] = "pending"
    logs: List[str] = []
    result: Optional[Any] = None
    error: Optional[str] = None

class BatchJob(BaseModel):
    id: str
    category_id: str = "cat_default"
    status: Literal["pending", "running", "completed", "stopped"] = "pending"
    created_at: int
    total: int
    completed_count: int = 0
    success_count: int = 0
    failed_count: int = 0
    current_index: int = 0
    items: List[BatchItem] = []

class BatchCreateRequest(BaseModel):
    urls: List[str] = Field(..., min_length=1)
    category_id: Optional[str] = "cat_default"
    download_media: Optional[bool] = True
    max_scroll: Optional[int] = 5
    auto_save: Optional[bool] = False

    model_config = {"extra": "ignore"}
