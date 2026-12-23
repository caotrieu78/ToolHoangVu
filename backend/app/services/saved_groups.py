import os
import json
import uuid
import re
import time
from typing import List, Dict, Any, Optional

from app.core.config import DATA_DIR
from app.core.logger import logger

SAVED_GROUPS_FILE = os.path.join(DATA_DIR, "saved_groups.json")
GROUP_CATEGORIES_FILE = os.path.join(DATA_DIR, "group_categories.json")

DEFAULT_CATEGORIES = [
    "Mặc định",
    "Thú Cưng / Chó Mèo",
    "Kinh Doanh / Bán Hàng",
    "Mẹ & Bé",
    "Cộng Đồng / Hội Nhóm",
    "Bất Động Sản",
    "Thời Trang / Phụ Kiện",
]


class SavedGroupService:
    def __init__(self):
        if not os.path.exists(SAVED_GROUPS_FILE):
            self._save([])
        if not os.path.exists(GROUP_CATEGORIES_FILE):
            self._save_categories(DEFAULT_CATEGORIES)

    def _load(self) -> List[Dict[str, Any]]:
        try:
            if os.path.exists(SAVED_GROUPS_FILE):
                with open(SAVED_GROUPS_FILE, "r", encoding="utf-8") as f:
                    return json.load(f)
        except Exception as e:
            logger.error(f"Error loading {SAVED_GROUPS_FILE}: {e}")
        return []

    def _save(self, data: List[Dict[str, Any]]):
        tmp = f"{SAVED_GROUPS_FILE}.tmp"
        try:
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
            os.replace(tmp, SAVED_GROUPS_FILE)
        except Exception as e:
            logger.error(f"Error saving {SAVED_GROUPS_FILE}: {e}")
            if os.path.exists(tmp):
                os.remove(tmp)

    def _load_categories(self) -> List[str]:
        try:
            if os.path.exists(GROUP_CATEGORIES_FILE):
                with open(GROUP_CATEGORIES_FILE, "r", encoding="utf-8") as f:
                    return json.load(f)
        except Exception as e:
            logger.error(f"Error loading {GROUP_CATEGORIES_FILE}: {e}")
        return list(DEFAULT_CATEGORIES)

    def _save_categories(self, cats: List[str]):
        tmp = f"{GROUP_CATEGORIES_FILE}.tmp"
        try:
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(cats, f, ensure_ascii=False, indent=2)
            os.replace(tmp, GROUP_CATEGORIES_FILE)
        except Exception as e:
            logger.error(f"Error saving {GROUP_CATEGORIES_FILE}: {e}")
            if os.path.exists(tmp):
                os.remove(tmp)

    def list_categories(self) -> List[str]:
        cats = self._load_categories()
        # Gộp các danh mục thực tế đang có trong saved_groups
        existing_groups = self._load()
        for g in existing_groups:
            c = (g.get("category") or "").strip()
            if c and c not in cats:
                cats.append(c)
        return cats

    def add_category(self, name: str) -> List[str]:
        clean = name.strip()
        if not clean:
            raise ValueError("Tên danh mục không được để trống")
        cats = self._load_categories()
        if clean not in cats:
            cats.append(clean)
            self._save_categories(cats)
        return cats

    def delete_category(self, name: str) -> List[str]:
        cats = [c for c in self._load_categories() if c != name]
        self._save_categories(cats)
        return cats

    def parse_group_identifier(self, input_str: str) -> str:
        s = input_str.strip()
        m = re.search(r"groups/([^/?#]+)", s)
        if m:
            return m.group(1).strip().strip('/')
        return s.strip('/')

    def _normalize(self, it: Dict[str, Any]) -> Dict[str, Any]:
        if "for_scrape" not in it:
            it["for_scrape"] = True
        if "for_publish" not in it:
            it["for_publish"] = True
        return it

    def list(
        self,
        category: Optional[str] = None,
        search: Optional[str] = None,
        purpose: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        items = [self._normalize(it) for it in self._load()]
        if category and category != "all":
            items = [it for it in items if it.get("category") == category]
        if purpose == "scrape":
            items = [it for it in items if bool(it.get("for_scrape", True))]
        elif purpose == "publish":
            items = [it for it in items if bool(it.get("for_publish", True))]
        if search and search.strip():
            q = search.strip().lower()
            items = [
                it for it in items
                if q in it.get("name", "").lower()
                or q in str(it.get("group_id", "")).lower()
                or q in it.get("category", "").lower()
                or q in it.get("note", "").lower()
            ]
        items.sort(key=lambda x: x.get("created_at", 0), reverse=True)
        return items

    def add(
        self,
        raw_input: str,
        name: Optional[str] = None,
        category: Optional[str] = None,
        note: Optional[str] = None,
        for_scrape: bool = True,
        for_publish: bool = True,
    ) -> Dict[str, Any]:
        group_id = self.parse_group_identifier(raw_input)
        if not group_id:
            raise ValueError("Group ID hoặc Link nhóm không hợp lệ")

        cat_clean = (category or "").strip() or "Mặc định"
        note_clean = (note or "").strip()
        clean_name = (name or "").strip() or f"Nhóm {group_id}"

        items = self._load()
        for it in items:
            if it.get("group_id") == group_id:
                if name:
                    it["name"] = clean_name
                if category:
                    it["category"] = cat_clean
                if note is not None:
                    it["note"] = note_clean
                it["for_scrape"] = bool(for_scrape)
                it["for_publish"] = bool(for_publish)
                self._save(items)
                return self._normalize(it)

        entry = {
            "id": f"grp_{uuid.uuid4().hex[:8]}",
            "group_id": group_id,
            "name": clean_name,
            "category": cat_clean,
            "url": f"https://www.facebook.com/groups/{group_id}",
            "note": note_clean,
            "for_scrape": bool(for_scrape),
            "for_publish": bool(for_publish),
            "created_at": int(time.time()),
        }
        items.insert(0, entry)
        self._save(items)
        return entry

    def update(self, item_id: str, patch: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        items = self._load()
        target = None
        for it in items:
            if it.get("id") == item_id or it.get("group_id") == item_id:
                self._normalize(it)
                raw_input = patch.get("group_input") or patch.get("group_id")
                if raw_input and str(raw_input).strip():
                    new_gid = self.parse_group_identifier(str(raw_input))
                    if new_gid:
                        it["group_id"] = new_gid
                        it["url"] = f"https://www.facebook.com/groups/{new_gid}"
                elif "url" in patch and patch["url"]:
                    it["url"] = str(patch["url"]).strip()

                if "name" in patch and patch["name"] is not None:
                    clean_name = str(patch["name"]).strip()
                    it["name"] = clean_name if clean_name else f"Nhóm {it.get('group_id', '')}"

                for k in ("category", "note"):
                    if k in patch and patch[k] is not None:
                        it[k] = patch[k]

                if "for_scrape" in patch and patch["for_scrape"] is not None:
                    it["for_scrape"] = bool(patch["for_scrape"])
                if "for_publish" in patch and patch["for_publish"] is not None:
                    it["for_publish"] = bool(patch["for_publish"])

                target = it
                break
        if target:
            self._save(items)
        return target

    def delete(self, item_id: str) -> bool:
        items = self._load()
        new_items = [i for i in items if i.get("id") != item_id and i.get("group_id") != item_id]
        if len(new_items) < len(items):
            self._save(new_items)
            return True
        return False

    def import_bulk(
        self,
        raw_text: str,
        default_category: Optional[str] = None,
        for_scrape: bool = True,
        for_publish: bool = True,
    ) -> int:
        lines = [l.strip() for l in raw_text.split("\n") if l.strip()]
        imported_count = 0
        def_cat = (default_category or "").strip() or "Mặc định"

        items = self._load()
        existing_ids = {it.get("group_id"): it for it in items}

        for line in lines:
            parts = [p.strip() for p in line.split("|")]
            raw_target = parts[0]
            group_id = self.parse_group_identifier(raw_target)
            if not group_id:
                continue

            name = parts[1] if len(parts) >= 2 and parts[1] else f"Nhóm {group_id}"
            cat = parts[2] if len(parts) >= 3 and parts[2] else def_cat
            note = parts[3] if len(parts) >= 4 else ""

            if group_id in existing_ids:
                existing = existing_ids[group_id]
                existing["name"] = name
                existing["category"] = cat
                existing["for_scrape"] = bool(for_scrape)
                existing["for_publish"] = bool(for_publish)
                if note:
                    existing["note"] = note
            else:
                new_entry = {
                    "id": f"grp_{uuid.uuid4().hex[:8]}",
                    "group_id": group_id,
                    "name": name,
                    "category": cat,
                    "url": f"https://www.facebook.com/groups/{group_id}",
                    "note": note,
                    "for_scrape": bool(for_scrape),
                    "for_publish": bool(for_publish),
                    "created_at": int(time.time()),
                }
                items.insert(0, new_entry)
                existing_ids[group_id] = new_entry
                imported_count += 1

        self._save(items)
        return imported_count


saved_group_service = SavedGroupService()
