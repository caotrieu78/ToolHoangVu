from pydantic import BaseModel, Field
from typing import Optional

class CategoryBase(BaseModel):
    name: str = Field(..., min_length=1, description="Tên danh mục")
    description: Optional[str] = Field("", description="Mô tả danh mục")
    color: Optional[str] = Field("#6366f1", description="Mã màu nhận diện")

class CategoryCreate(CategoryBase):
    pass

class CategoryUpdate(BaseModel):
    name: str = Field(..., min_length=1)
    description: Optional[str] = ""
    color: Optional[str] = None

class CategoryResponse(CategoryBase):
    id: str
    created_at: int
    item_count: int = 0
