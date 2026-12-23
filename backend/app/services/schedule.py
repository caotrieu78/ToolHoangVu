import os
import json
import uuid
import time
import threading
from typing import List, Dict, Any, Optional

from app.core.config import DATA_DIR
from app.core.logger import logger

SCHEDULES_FILE = os.path.join(DATA_DIR, "schedules.json")


class ScheduleService:
    """Lưu lịch đăng bài theo từng nick (account) và từng ngày."""

    def __init__(self):
        self._lock = threading.Lock()
        if not os.path.exists(SCHEDULES_FILE):
            self._save([])

    def _load(self) -> List[Dict[str, Any]]:
        try:
            if os.path.exists(SCHEDULES_FILE):
                with open(SCHEDULES_FILE, "r", encoding="utf-8") as f:
                    return json.load(f)
        except Exception as e:
            logger.error(f"Error loading {SCHEDULES_FILE}: {e}")
        return []

    def _save(self, data: List[Dict[str, Any]]):
        tmp = f"{SCHEDULES_FILE}.tmp"
        try:
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
            os.replace(tmp, SCHEDULES_FILE)
        except Exception as e:
            logger.error(f"Error saving {SCHEDULES_FILE}: {e}")
            if os.path.exists(tmp):
                os.remove(tmp)

    def list(
        self,
        account_id: Optional[str] = None,
        month: Optional[str] = None,
        page_id: Optional[str] = None,
        mode: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        items = self._load()
        if page_id:
            pid = str(page_id).strip()
            items = [
                s for s in items
                if str(s.get("post_as_page_id") or "").strip() == pid
                or str(s.get("target_page_id") or "").strip() == pid
            ]
        elif account_id:
            items = [s for s in items if s.get("account_id") == account_id]
            if mode == "nick":
                items = [
                    s for s in items
                    if not s.get("post_as_page_id") and s.get("target_type") != "fanpage"
                ]
        if month:
            items = [s for s in items if str(s.get("date", "")).startswith(month)]
        items.sort(key=lambda s: (s.get("date") or "", s.get("time") or ""))
        return items

    def counts_by_account(self) -> Dict[str, int]:
        counts: Dict[str, int] = {}
        for s in self._load():
            if s.get("status") == "pending" and not s.get("post_as_page_id") and s.get("target_type") != "fanpage":
                counts[s["account_id"]] = counts.get(s["account_id"], 0) + 1
        return counts

    def counts_by_page(self) -> Dict[str, int]:
        counts: Dict[str, int] = {}
        for s in self._load():
            if s.get("status") == "pending":
                pid = str(s.get("post_as_page_id") or s.get("target_page_id") or "").strip()
                if pid:
                    counts[pid] = counts.get(pid, 0) + 1
        return counts

    def create_many(
        self,
        account_id: str,
        date: str,
        time_str: str,
        vault_item_ids: List[str],
        target_type: str = "group",
        target_group_id: Optional[str] = None,
        target_group_name: Optional[str] = None,
        target_page_id: Optional[str] = None,
        target_page_name: Optional[str] = None,
        post_as_page_id: Optional[str] = None,
        post_as_page_name: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        with self._lock:
            data = self._load()
            created = []
            for vid in vault_item_ids:
                entry = {
                    "id": f"sch_{uuid.uuid4().hex[:10]}",
                    "account_id": account_id,
                    "vault_item_id": vid,
                    "date": date,
                    "time": time_str,
                    "target_type": target_type or "group",
                    "target_group_id": target_group_id,
                    "target_group_name": target_group_name,
                    "target_page_id": target_page_id,
                    "target_page_name": target_page_name,
                    "post_as_page_id": post_as_page_id,
                    "post_as_page_name": post_as_page_name,
                    "status": "pending",
                    "created_at": int(time.time()),
                }
                data.append(entry)
                created.append(entry)
            self._save(data)
            return created

    def create_batch(
        self,
        account_id: str,
        date: str,
        items: List[Dict[str, Any]],
        default_target_type: str = "group",
        default_group_id: Optional[str] = None,
        default_group_name: Optional[str] = None,
        default_page_id: Optional[str] = None,
        default_page_name: Optional[str] = None,
        default_post_as_page_id: Optional[str] = None,
        default_post_as_page_name: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        with self._lock:
            data = self._load()
            created = []
            for it in items:
                tgt_type = it.get("target_type") or default_target_type or "group"
                tgt_group_id = it.get("target_group_id") if it.get("target_group_id") is not None else default_group_id
                tgt_group_name = it.get("target_group_name") if it.get("target_group_name") is not None else default_group_name
                tgt_page_id = it.get("target_page_id") if it.get("target_page_id") is not None else default_page_id
                tgt_page_name = it.get("target_page_name") if it.get("target_page_name") is not None else default_page_name
                as_page_id = it.get("post_as_page_id") if it.get("post_as_page_id") is not None else default_post_as_page_id
                as_page_name = it.get("post_as_page_name") if it.get("post_as_page_name") is not None else default_post_as_page_name

                entry = {
                    "id": f"sch_{uuid.uuid4().hex[:10]}",
                    "account_id": account_id,
                    "vault_item_id": it["vault_item_id"],
                    "date": date,
                    "time": it["time"],
                    "target_type": tgt_type,
                    "target_group_id": tgt_group_id,
                    "target_group_name": tgt_group_name,
                    "target_page_id": tgt_page_id,
                    "target_page_name": tgt_page_name,
                    "post_as_page_id": as_page_id,
                    "post_as_page_name": as_page_name,
                    "status": "pending",
                    "created_at": int(time.time()),
                }
                data.append(entry)
                created.append(entry)
            self._save(data)
            return created

    def update(self, sch_id: str, patch: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        with self._lock:
            data = self._load()
            for s in data:
                if s["id"] == sch_id:
                    for k in (
                        "date",
                        "time",
                        "status",
                        "account_id",
                        "target_type",
                        "target_group_id",
                        "target_group_name",
                        "target_page_id",
                        "target_page_name",
                        "post_as_page_id",
                        "post_as_page_name",
                        "post_url",
                        "posted_at",
                        "error_message",
                    ):
                        if k in patch:
                            s[k] = patch[k]
                    self._save(data)
                    return s
            return None

    def delete(self, sch_id: str) -> bool:
        with self._lock:
            data = self._load()
            new = [s for s in data if s["id"] != sch_id]
            if len(new) < len(data):
                self._save(new)
                return True
            return False


schedule_service = ScheduleService()
