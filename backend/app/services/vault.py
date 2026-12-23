import os
import sys
import json
import uuid
import time
import subprocess
from typing import List, Dict, Any, Optional

from app.core.config import (
    ROOT_DIR, STORAGE_DIR, VIDEOS_DIR, IMAGES_DIR, VAULT_FILE, CATEGORIES_FILE, SETTINGS_FILE, DEFAULT_CATEGORIES
)
from app.core.logger import logger

class VaultService:
    def __init__(self):
        self._ensure_files()

    def _ensure_files(self):
        if not os.path.exists(CATEGORIES_FILE):
            self._save_json(CATEGORIES_FILE, DEFAULT_CATEGORIES)
        if not os.path.exists(VAULT_FILE):
            self._save_json(VAULT_FILE, [])
        if not os.path.exists(SETTINGS_FILE):
            self._save_json(SETTINGS_FILE, {
                "fb_cookies": "",
                "download_resolution": "best",
                "max_images_per_post": 20,
                "auto_open_folder": True
            })

    def _load_json(self, file_path: str) -> Any:
        try:
            if os.path.exists(file_path):
                with open(file_path, "r", encoding="utf-8") as f:
                    return json.load(f)
        except Exception as e:
            logger.error(f"Error loading {file_path}: {e}")
        return []

    def _save_json(self, file_path: str, data: Any):
        temp_file = f"{file_path}.tmp"
        try:
            with open(temp_file, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
            os.replace(temp_file, file_path)
        except Exception as e:
            logger.error(f"Error saving {file_path}: {e}")
            if os.path.exists(temp_file):
                os.remove(temp_file)

    # ── CATEGORIES ─────────────────────────────────────────────────────────────

    def get_categories(self) -> List[Dict[str, Any]]:
        categories = self._load_json(CATEGORIES_FILE)
        items = self._load_json(VAULT_FILE)
        cat_ids = {c["id"] for c in categories}
        counts: Dict[str, int] = {}
        for item in items:
            c_id = item.get("category_id")
            if not c_id or c_id not in cat_ids or c_id in ("uncategorized", "none"):
                c_id = "cat_default" if "cat_default" in cat_ids and not item.get("category_id") else (item.get("category_id") or "uncategorized")
            counts[c_id] = counts.get(c_id, 0) + 1
        for cat in categories:
            c_count = counts.get(cat["id"], 0)
            cat["item_count"] = c_count
            cat["count"] = c_count
        return categories

    def create_category(self, name: str, description: str = "", color: str = "#6366f1") -> Dict[str, Any]:
        categories = self._load_json(CATEGORIES_FILE)
        new_cat = {
            "id": f"cat_{uuid.uuid4().hex[:8]}",
            "name": name.strip(),
            "description": description.strip(),
            "color": color,
            "created_at": int(time.time()),
            "item_count": 0
        }
        categories.append(new_cat)
        self._save_json(CATEGORIES_FILE, categories)
        return new_cat

    def update_category(self, cat_id: str, name: str, description: str = "", color: Optional[str] = None) -> Optional[Dict[str, Any]]:
        categories = self._load_json(CATEGORIES_FILE)
        for cat in categories:
            if cat["id"] == cat_id:
                cat["name"] = name.strip()
                cat["description"] = description.strip()
                if color:
                    cat["color"] = color
                self._save_json(CATEGORIES_FILE, categories)
                return cat
        return None

    def delete_category(self, cat_id: str) -> bool:
        if cat_id == "cat_default":
            return False
        categories = self._load_json(CATEGORIES_FILE)
        categories = [c for c in categories if c["id"] != cat_id]
        self._save_json(CATEGORIES_FILE, categories)

        items = self._load_json(VAULT_FILE)
        for item in items:
            if item.get("category_id") == cat_id:
                item["category_id"] = "cat_default"
        self._save_json(VAULT_FILE, items)
        return True

    # ── POSTS / VAULT ITEMS ────────────────────────────────────────────────────

    def get_date_stats(self) -> Dict[str, Any]:
        items = self._load_json(VAULT_FILE)
        now_ts = time.time()
        today_iso = time.strftime("%Y-%m-%d")
        yesterday_lt = time.localtime(now_ts - 86400)
        yesterday_iso = f"{yesterday_lt.tm_year:04d}-{yesterday_lt.tm_mon:02d}-{yesterday_lt.tm_mday:02d}"
        hom_kia_lt = time.localtime(now_ts - 2 * 86400)
        hom_kia_iso = f"{hom_kia_lt.tm_year:04d}-{hom_kia_lt.tm_mon:02d}-{hom_kia_lt.tm_mday:02d}"

        date_map: Dict[str, Dict[str, Any]] = {}
        today_count = 0
        yesterday_count = 0
        hom_kia_count = 0

        for item in items:
            ts = item.get("created_at")
            if not ts:
                continue
            item_sec = ts if ts < 1e11 else ts / 1000
            lt = time.localtime(item_sec)
            iso = f"{lt.tm_year:04d}-{lt.tm_mon:02d}-{lt.tm_mday:02d}"
            display = f"{lt.tm_mday:02d}/{lt.tm_mon:02d}"
            full_display = f"{lt.tm_mday:02d}/{lt.tm_mon:02d}/{lt.tm_year:04d}"

            if iso == today_iso:
                today_count += 1
            if iso == yesterday_iso:
                yesterday_count += 1
            if iso == hom_kia_iso:
                hom_kia_count += 1

            if iso not in date_map:
                date_map[iso] = {
                    "date": iso,
                    "display": display,
                    "full_display": full_display,
                    "is_today": (iso == today_iso),
                    "is_yesterday": (iso == yesterday_iso),
                    "is_hom_kia": (iso == hom_kia_iso),
                    "count": 0
                }
            date_map[iso]["count"] += 1

        sorted_dates = sorted(date_map.values(), key=lambda x: x["date"], reverse=True)
        return {
            "total": len(items),
            "today_count": today_count,
            "yesterday_count": yesterday_count,
            "hom_kia_count": hom_kia_count,
            "dates": sorted_dates
        }

    def get_items(self, category_id: Optional[str] = None, search: Optional[str] = None,
                  media_type: Optional[str] = None, date_str: Optional[str] = None,
                  page: int = 1, limit: int = 60) -> Dict[str, Any]:
        items = self._load_json(VAULT_FILE)

        if category_id and category_id != "all":
            cat_list = [c.strip() for c in str(category_id).split(",") if c.strip() and c.strip() != "all"]
            if cat_list:
                cat_set = set(cat_list)
                include_uncat = "uncategorized" in cat_set or "none" in cat_set
                valid_cat_ids = {c["id"] for c in self._load_json(CATEGORIES_FILE)} if include_uncat else set()
                items = [
                    i for i in items
                    if (i.get("category_id") in cat_set)
                    or (
                        include_uncat
                        and (
                            not i.get("category_id")
                            or i.get("category_id") in ("uncategorized", "none")
                            or i.get("category_id") not in valid_cat_ids
                        )
                    )
                ]

        if date_str and date_str != "all":
            target = date_str.strip().lower()
            now_ts = time.time()
            today_iso = time.strftime("%Y-%m-%d")
            yesterday_lt = time.localtime(now_ts - 86400)
            yesterday_iso = f"{yesterday_lt.tm_year:04d}-{yesterday_lt.tm_mon:02d}-{yesterday_lt.tm_mday:02d}"
            hom_kia_lt = time.localtime(now_ts - 2 * 86400)
            hom_kia_iso = f"{hom_kia_lt.tm_year:04d}-{hom_kia_lt.tm_mon:02d}-{hom_kia_lt.tm_mday:02d}"

            def match_date(item):
                ts = item.get("created_at")
                if not ts:
                    return False
                item_sec = ts if ts < 1e11 else ts / 1000
                lt = time.localtime(item_sec)
                d_iso = f"{lt.tm_year:04d}-{lt.tm_mon:02d}-{lt.tm_mday:02d}"
                d_vn = f"{lt.tm_mday:02d}/{lt.tm_mon:02d}/{lt.tm_year:04d}"

                if target in ("today", "hôm nay"):
                    return d_iso == today_iso
                elif target in ("yesterday", "hôm qua"):
                    return d_iso == yesterday_iso
                elif target in ("hom_kia", "hôm kia", "day_before_yesterday"):
                    return d_iso == hom_kia_iso
                else:
                    return target in (d_iso, d_vn)

            items = [i for i in items if match_date(i)]

        if search:
            q = search.lower().strip()
            items = [i for i in items if q in (i.get("caption") or "").lower() or q in (i.get("author") or "").lower()]

        if media_type and media_type != "all":
            if media_type == "video":
                items = [i for i in items if i.get("type") == "video" or any(f.get("type") == "video" for f in i.get("media_files", []))]
            elif media_type in ("photo", "image"):
                items = [i for i in items if (i.get("type") in ("photo", "album", "image") or not any(f.get("type") == "video" for f in i.get("media_files", []))) and i.get("type") != "video"]
            else:
                items = [i for i in items if i.get("type") == media_type]

        items.sort(key=lambda x: x.get("created_at", 0), reverse=True)

        total = len(items)
        start = (page - 1) * limit
        end = start + limit

        return {
            "total": total,
            "page": page,
            "limit": limit,
            "items": items[start:end]
        }

    def get_item(self, item_id: str) -> Optional[Dict[str, Any]]:
        items = self._load_json(VAULT_FILE)
        for i in items:
            if i["id"] == item_id:
                return i
        return None

    def add_item(self, item_data: Dict[str, Any]) -> Dict[str, Any]:
        items = self._load_json(VAULT_FILE)
        item_id = item_data.get("id") or f"fb_{uuid.uuid4().hex[:10]}"
        item_data["id"] = item_id
        if "created_at" not in item_data:
            item_data["created_at"] = int(time.time())
        if "category_id" not in item_data or not item_data["category_id"]:
            item_data["category_id"] = "cat_default"

        # Check if item already exists in vault; if so, update its category & fields without duplicating
        for idx, existing in enumerate(items):
            if existing.get("id") == item_id:
                items[idx].update(item_data)
                self._save_json(VAULT_FILE, items)
                return items[idx]

        items.insert(0, item_data)
        self._save_json(VAULT_FILE, items)
        return item_data

    def update_item(self, item_id: str, caption: Optional[str] = None,
                    category_id: Optional[str] = None) -> Optional[Dict[str, Any]]:
        items = self._load_json(VAULT_FILE)
        for i in items:
            if i["id"] == item_id:
                if caption is not None:
                    i["caption"] = caption
                if category_id is not None:
                    i["category_id"] = category_id
                self._save_json(VAULT_FILE, items)
                return i
        return None

    def delete_item(self, item_id: str, delete_files: bool = True) -> bool:
        items = self._load_json(VAULT_FILE)
        target = None
        for i in items:
            if i["id"] == item_id:
                target = i
                break
        if not target:
            return False

        if delete_files and "media_files" in target:
            for m in target["media_files"]:
                file_rel = m.get("path")
                if file_rel:
                    file_abs = os.path.join(ROOT_DIR, file_rel.lstrip("/"))
                    if os.path.exists(file_abs) and os.path.isfile(file_abs):
                        try:
                            os.remove(file_abs)
                        except Exception as e:
                            logger.error(f"Error removing file {file_abs}: {e}")

        items = [i for i in items if i["id"] != item_id]
        self._save_json(VAULT_FILE, items)
        return True

    def get_stats(self) -> Dict[str, Any]:
        items = self._load_json(VAULT_FILE)
        categories = self._load_json(CATEGORIES_FILE)
        video_count = 0
        image_count = 0
        total_files = 0
        total_bytes = 0

        for i in items:
            for m in i.get("media_files", []):
                total_files += 1
                if m.get("type") == "video":
                    video_count += 1
                elif m.get("type") == "image":
                    image_count += 1
                total_bytes += m.get("size", 0)

        return {
            "total_items": len(items),
            "total_posts": len(items),
            "total_categories": len(categories),
            "video_count": video_count,
            "videos_count": video_count,
            "image_count": image_count,
            "images_count": image_count,
            "total_files": total_files,
            "total_size_mb": round(total_bytes / (1024 * 1024), 2)
        }

    def get_storage_cleanup_stats(self) -> Dict[str, Any]:
        items = self._load_json(VAULT_FILE)
        active_files = set()
        for p in items:
            thumb = p.get("thumbnail")
            if thumb and thumb.startswith("/storage/"):
                active_files.add(os.path.basename(thumb))
            for m in p.get("media_files", []):
                path = m.get("path") or ""
                if path:
                    active_files.add(os.path.basename(path))

        orphan_videos = 0
        orphan_images = 0
        orphan_bytes = 0

        if os.path.exists(VIDEOS_DIR):
            for fname in os.listdir(VIDEOS_DIR):
                if fname.startswith("."):
                    continue
                if fname not in active_files:
                    fpath = os.path.join(VIDEOS_DIR, fname)
                    if os.path.isfile(fpath):
                        orphan_videos += 1
                        orphan_bytes += os.path.getsize(fpath)

        if os.path.exists(IMAGES_DIR):
            for fname in os.listdir(IMAGES_DIR):
                if fname.startswith("."):
                    continue
                if fname not in active_files:
                    fpath = os.path.join(IMAGES_DIR, fname)
                    if os.path.isfile(fpath):
                        orphan_images += 1
                        orphan_bytes += os.path.getsize(fpath)

        orphan_count = orphan_videos + orphan_images
        orphan_mb = round(orphan_bytes / (1024 * 1024), 2)

        active_videos = 0
        active_images = 0
        active_bytes = 0
        for p in items:
            for m in p.get("media_files", []):
                m_type = m.get("type")
                if m_type == "video":
                    active_videos += 1
                elif m_type == "image":
                    active_images += 1
                active_bytes += m.get("size", 0)

        active_size_mb = round(active_bytes / (1024 * 1024), 2)
        total_disk_mb = round((active_bytes + orphan_bytes) / (1024 * 1024), 2)

        return {
            "orphan_count": orphan_count,
            "orphan_size_mb": orphan_mb,
            "orphan_videos": orphan_videos,
            "orphan_images": orphan_images,
            "active_count": len(active_files),
            "active_size_mb": active_size_mb,
            "active_videos": active_videos,
            "active_images": active_images,
            "active_items": len(items),
            "total_disk_mb": total_disk_mb
        }

    def cleanup_storage(self) -> Dict[str, Any]:
        items = self._load_json(VAULT_FILE)
        active_files = set()
        for p in items:
            thumb = p.get("thumbnail")
            if thumb and thumb.startswith("/storage/"):
                active_files.add(os.path.basename(thumb))
            for m in p.get("media_files", []):
                path = m.get("path") or ""
                if path:
                    active_files.add(os.path.basename(path))

        deleted_count = 0
        deleted_bytes = 0

        # Clean orphan videos
        if os.path.exists(VIDEOS_DIR):
            for fname in os.listdir(VIDEOS_DIR):
                if fname.startswith("."):
                    continue
                if fname not in active_files:
                    fpath = os.path.join(VIDEOS_DIR, fname)
                    if os.path.isfile(fpath):
                        try:
                            fsize = os.path.getsize(fpath)
                            os.remove(fpath)
                            deleted_count += 1
                            deleted_bytes += fsize
                        except Exception as e:
                            logger.error(f"Error removing orphan video {fpath}: {e}")

        # Clean orphan images
        if os.path.exists(IMAGES_DIR):
            for fname in os.listdir(IMAGES_DIR):
                if fname.startswith("."):
                    continue
                if fname not in active_files:
                    fpath = os.path.join(IMAGES_DIR, fname)
                    if os.path.isfile(fpath):
                        try:
                            fsize = os.path.getsize(fpath)
                            os.remove(fpath)
                            deleted_count += 1
                            deleted_bytes += fsize
                        except Exception as e:
                            logger.error(f"Error removing orphan image {fpath}: {e}")

        freed_mb = round(deleted_bytes / (1024 * 1024), 2)
        return {
            "status": "success",
            "deleted_count": deleted_count,
            "freed_size_mb": freed_mb,
            "message": f"Đã giải phóng thành công {freed_mb} MB ({deleted_count} tệp rác)!"
        }

    def open_storage_folder(self) -> Dict[str, Any]:
        try:
            if sys.platform == "darwin":
                subprocess.run(["open", STORAGE_DIR], check=True)
                return {"status": "success", "message": "Đã mở thư mục trong Finder"}
            elif sys.platform == "win32":
                os.startfile(STORAGE_DIR)
                return {"status": "success", "message": "Đã mở thư mục trong File Explorer"}
            else:
                subprocess.run(["xdg-open", STORAGE_DIR], check=True)
                return {"status": "success", "message": "Đã mở thư mục trong File Manager"}
        except Exception as e:
            return {"status": "error", "message": f"Không thể mở thư mục: {e}"}

    # ── SETTINGS ───────────────────────────────────────────────────────────────

    def get_settings(self) -> Dict[str, Any]:
        return self._load_json(SETTINGS_FILE)

    def update_settings(self, settings_patch: Dict[str, Any]) -> Dict[str, Any]:
        curr = self._load_json(SETTINGS_FILE)
        curr.update(settings_patch)
        self._save_json(SETTINGS_FILE, curr)
        return curr

vault_service = VaultService()
