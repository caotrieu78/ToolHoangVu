from pydantic import BaseModel, Field
from typing import Optional, Literal, List

class FbAccountBase(BaseModel):
    uid: str = Field(..., description="UID hoặc tên đăng nhập Facebook")
    name: Optional[str] = Field("Tài khoản Facebook", description="Tên gợi nhớ")
    password: Optional[str] = Field("", description="Mật khẩu Facebook")
    twoFa: Optional[str] = Field("", description="Mã 2FA")
    cookie: str = Field(..., description="Cookie Facebook (c_user=...; xs=...)")
    token: Optional[str] = Field("", description="Token Facebook EAAG...")
    email: Optional[str] = Field("", description="Email")
    emailPassword: Optional[str] = Field("", description="Mật khẩu Email")
    proxy: Optional[str] = Field("", description="Proxy định dạng IP:Port hoặc IP:Port:User:Pass")

class FbAccountCreate(FbAccountBase):
    pass

class FbAccountUpdate(BaseModel):
    uid: Optional[str] = None
    name: Optional[str] = None
    password: Optional[str] = None
    twoFa: Optional[str] = None
    cookie: Optional[str] = None
    token: Optional[str] = None
    email: Optional[str] = None
    emailPassword: Optional[str] = None
    proxy: Optional[str] = None
    status: Optional[str] = None
    is_active: Optional[bool] = None

class FbAccountImportRequest(BaseModel):
    raw_data: str = Field(..., description="Nhiều dòng tài khoản dạng UID|Pass|2FA|Cookie hoặc UID|Cookie")
    proxy: Optional[str] = ""

class FbAccountItem(FbAccountBase):
    id: str
    status: Literal["Live", "Die", "Chưa kiểm tra", "Lỗi kết nối"] = "Chưa kiểm tra"
    is_active: bool = False
    created_at: int
