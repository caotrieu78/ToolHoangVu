import os
import time
from typing import List, Dict, Any

# Directories
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PROJECT_ROOT = os.path.dirname(BACKEND_DIR)
ROOT_DIR = BACKEND_DIR

# Data & Storage directories (inside backend)
DATA_DIR = os.path.join(BACKEND_DIR, "data")
STORAGE_DIR = os.path.join(BACKEND_DIR, "storage")
VIDEOS_DIR = os.path.join(STORAGE_DIR, "videos")
IMAGES_DIR = os.path.join(STORAGE_DIR, "images")
STATIC_DIR = os.path.join(BACKEND_DIR, "static")

# Production Frontend directory (inside frontend/dist)
FRONTEND_DIST_DIR = os.path.join(PROJECT_ROOT, "frontend", "dist")

# Database JSON files
VAULT_FILE = os.path.join(DATA_DIR, "vault.json")
CATEGORIES_FILE = os.path.join(DATA_DIR, "categories.json")
SETTINGS_FILE = os.path.join(DATA_DIR, "settings.json")

# Ensure required directories exist
for d in [DATA_DIR, STORAGE_DIR, VIDEOS_DIR, IMAGES_DIR]:
    os.makedirs(d, exist_ok=True)

# User agents
USER_AGENT_DESKTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
USER_AGENT_MOBILE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"

# Default categories initialized on first run
DEFAULT_CATEGORIES: List[Dict[str, Any]] = [
    {
        "id": "cat_default",
        "name": "Chung / Chưa phân loại",
        "description": "Bài viết chưa xếp danh mục",
        "color": "#6366f1",
        "created_at": int(time.time())
    },
    {
        "id": "cat_affiliate",
        "name": "Video Affiliate Bán Hàng",
        "description": "Review sản phẩm, đồ gia dụng, công nghệ",
        "color": "#ec4899",
        "created_at": int(time.time())
    },
    {
        "id": "cat_reels",
        "name": "Reels / Video Ngắn Hay",
        "description": "Video viral, giải trí, mẹo vặt",
        "color": "#f59e0b",
        "created_at": int(time.time())
    },
    {
        "id": "cat_post_photos",
        "name": "Bài Viết Nhiều Ảnh / Tin Tức",
        "description": "Nội dung dạng post chữ và album ảnh",
        "color": "#10b981",
        "created_at": int(time.time())
    },
]
