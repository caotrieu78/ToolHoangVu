import os
import json
import asyncio
import uuid
import time
from typing import List, Dict, Any, Optional

from app.core.config import DATA_DIR
from app.services.scraper import scraper_service, URLValidator
from app.services.vault import vault_service
from app.core.logger import logger

JOBS_FILE = os.path.join(DATA_DIR, "batch_jobs.json")

class BatchQueueManager:
    def __init__(self):
        self.jobs: Dict[str, Dict[str, Any]] = self._load_jobs()
        self.active_job_id: Optional[str] = None
        self._current_task: Optional[asyncio.Task[Any]] = None
        self._subscribers: List[asyncio.Queue[Any]] = []

    def _load_jobs(self) -> Dict[str, Dict[str, Any]]:
        if os.path.exists(JOBS_FILE):
            try:
                with open(JOBS_FILE, "r", encoding="utf-8") as f:
                    return json.load(f)
            except Exception as e:
                logger.warning(f"Could not load batch_jobs.json: {e}")
        return {}

    def _save_jobs(self):
        try:
            with open(JOBS_FILE, "w", encoding="utf-8") as f:
                json.dump(self.jobs, f, ensure_ascii=False, indent=2)
        except Exception as e:
            logger.warning(f"Could not save batch_jobs.json: {e}")

    def create_batch(self, urls: List[str], category_id: str = "cat_default", auto_save: bool = False) -> Dict[str, Any]:
        clean_urls = []
        for u in urls:
            norm = URLValidator.normalize_url(u)
            if norm.startswith("http") and norm not in clean_urls:
                clean_urls.append(norm)

        if not clean_urls:
            raise ValueError("Không có đường link hợp lệ nào (phải bắt đầu bằng http/https)")

        job_id = f"batch_{uuid.uuid4().hex[:8]}"
        job: Dict[str, Any] = {
            "id": job_id,
            "category_id": category_id,
            "auto_save": auto_save,
            "status": "pending",
            "created_at": int(time.time()),
            "total": len(clean_urls),
            "completed_count": 0,
            "success_count": 0,
            "failed_count": 0,
            "current_index": 0,
            "items": [
                {
                    "id": f"item_{idx+1}",
                    "url": u,
                    "status": "pending",
                    "percent": 0,
                    "current_log": "Chờ xử lý...",
                    "logs": [],
                    "result": None,
                    "saved_to_vault": False,
                    "vault_id": None,
                    "error": None
                }
                for idx, u in enumerate(clean_urls)
            ]
        }
        self.jobs[job_id] = job
        self._save_jobs()
        return job

    def start_batch(self, job_id: str) -> bool:
        if job_id not in self.jobs:
            return False

        if self.active_job_id and self.active_job_id in self.jobs and self.active_job_id != job_id:
            active = self.jobs[self.active_job_id]
            if active.get("status") == "running" and self._current_task and not self._current_task.done():
                raise RuntimeError("Đang có một tiến trình cào khác đang chạy. Vui lòng đợi hoặc dừng lại trước.")

        self.active_job_id = job_id
        job = self.jobs[job_id]
        job["status"] = "running"
        self._save_jobs()
        if self._current_task and not self._current_task.done():
            self._current_task.cancel()
        self._current_task = asyncio.create_task(self._process_job(job_id))
        return True

    async def resume_batch(self, job_id: str) -> bool:
        if job_id not in self.jobs:
            return False
        job = self.jobs[job_id]
        job["status"] = "running"
        self.active_job_id = job_id
        for it in job.get("items", []):
            if it.get("status") == "processing":
                it["status"] = "pending"
                it["percent"] = 0
                it["current_log"] = "Chờ xử lý tiếp..."
        self._save_jobs()
        if self._current_task and not self._current_task.done():
            self._current_task.cancel()
        self._current_task = asyncio.create_task(self._process_job(job_id))
        await self._notify_subscribers({"type": "job_started", "job": job})
        return True

    async def stop_batch(self, job_id: str) -> bool:
        if job_id in self.jobs:
            job = self.jobs[job_id]
            job["status"] = "stopped"
            if self._current_task and not self._current_task.done():
                self._current_task.cancel()
            for it in job.get("items", []):
                if it.get("status") == "processing":
                    it["status"] = "failed"
                    it["current_log"] = "Đã dừng bởi người dùng"
            self.active_job_id = None
            self._save_jobs()
            await self._notify_subscribers({"type": "job_stopped", "job_id": job_id})
            return True
        return False

    def get_job(self, job_id: str) -> Optional[Dict[str, Any]]:
        return self.jobs.get(job_id)

    def get_active_job(self) -> Optional[Dict[str, Any]]:
        # 1. If an active job is explicitly running
        if self.active_job_id and self.active_job_id in self.jobs:
            job = self.jobs[self.active_job_id]
            if not job.get("dismissed") and job.get("status") == "running":
                return job

        if not self.jobs:
            return None

        sorted_jobs = sorted(self.jobs.values(), key=lambda j: j.get("created_at", 0), reverse=True)

        # 2. Check if ANY job is currently running
        for job in sorted_jobs:
            if job.get("status") == "running" and not job.get("dismissed"):
                if self._current_task is None or self._current_task.done():
                    has_pending = any(it.get("status") in ["pending", "processing"] for it in job.get("items", []))
                    if has_pending:
                        self.active_job_id = job["id"]
                        try:
                            loop = asyncio.get_running_loop()
                            self._current_task = loop.create_task(self._process_job(job["id"]))
                            logger.info(f"Auto-resumed batch job {job['id']}")
                        except RuntimeError:
                            pass
                    else:
                        job["status"] = "completed"
                        self._save_jobs()
                return job

        # 3. If no job is running, ONLY check the single latest job (sorted_jobs[0])
        # NEVER loop through older historical jobs! If user dismissed the latest job, return None.
        latest_job = sorted_jobs[0]
        if latest_job.get("dismissed"):
            return None

        # Only show the latest job if it was active within the last 24 hours
        if time.time() - latest_job.get("created_at", 0) < 86400:
            return latest_job

        return None

    def dismiss_batch(self, job_id: str) -> bool:
        # Mark specified job as dismissed
        job = self.jobs.get(job_id)
        if job:
            job["dismissed"] = True
        self.active_job_id = None
        # Also ensure all non-running jobs are marked dismissed so old history never pops up
        for j in self.jobs.values():
            if j.get("status") != "running":
                j["dismissed"] = True
        self._save_jobs()
        return True

    def save_item_to_vault(self, job_id: str, item_id: str, category_id: str) -> Dict[str, Any]:
        job = self.jobs.get(job_id)
        if not job:
            raise ValueError("Không tìm thấy tiến trình cào này")
        item = next((i for i in job["items"] if i["id"] == item_id), None)
        if not item or not item.get("result"):
            raise ValueError("Bài viết chưa tải xong hoặc không tồn tại")

        if item.get("saved_to_vault") and item.get("vault_id"):
            return item["result"]

        # Assign category and save to vault
        item["result"]["category_id"] = category_id or "cat_default"
        saved = vault_service.add_item(item["result"])
        item["saved_to_vault"] = True
        item["vault_id"] = saved["id"]
        item["result"]["id"] = saved["id"]
        item["current_log"] = "Đã lưu vào kho bài viết thành công"
        self._save_jobs()
        return saved

    def save_selected_to_vault(self, job_id: str, item_ids: List[str], category_id: str) -> int:
        job = self.jobs.get(job_id)
        if not job:
            raise ValueError("Không tìm thấy tiến trình cào này")

        saved_count = 0
        target_ids = set(item_ids)
        for item in job["items"]:
            if item["id"] in target_ids and item.get("status") == "success" and item.get("result"):
                if not item.get("saved_to_vault"):
                    item["result"]["category_id"] = category_id or "cat_default"
                    saved = vault_service.add_item(item["result"])
                    item["saved_to_vault"] = True
                    item["vault_id"] = saved["id"]
                    item["result"]["id"] = saved["id"]
                    item["current_log"] = "Đã lưu vào kho bài viết thành công"
                    saved_count += 1

        self._save_jobs()
        return saved_count

    def save_all_to_vault(self, job_id: str, category_id: str) -> int:
        job = self.jobs.get(job_id)
        if not job:
            raise ValueError("Không tìm thấy tiến trình cào này")

        saved_count = 0
        for item in job["items"]:
            if item.get("status") == "success" and item.get("result"):
                if not item.get("saved_to_vault"):
                    item["result"]["category_id"] = category_id or "cat_default"
                    saved = vault_service.add_item(item["result"])
                    item["saved_to_vault"] = True
                    item["vault_id"] = saved["id"]
                    item["result"]["id"] = saved["id"]
                    item["current_log"] = "Đã lưu vào kho bài viết thành công"
                    saved_count += 1

        self._save_jobs()
        return saved_count

    async def _process_job(self, job_id: str):
        job = self.jobs.get(job_id)
        if not job:
            return

        settings = vault_service.get_settings()
        scraper_service.set_cookies(settings.get("fb_cookies", ""))

        await self._notify_subscribers({"type": "job_started", "job": job})

        try:
            for idx, item in enumerate(job["items"]):
                if job.get("status") == "stopped":
                    break

                # Skip items that already succeeded in a previous session
                if item.get("status") == "success":
                    continue

                job["current_index"] = idx
                item["status"] = "processing"
                item["percent"] = 5
                item["current_log"] = "Bắt đầu bóc tách bài viết..."
                await self._notify_subscribers({
                    "type": "item_processing",
                    "job_id": job_id,
                    "index": idx,
                    "item": item
                })

                async def log_cb(msg: str):
                    item["logs"].append(f"[{time.strftime('%H:%M:%S')}] {msg}")
                    item["current_log"] = msg
                    await self._notify_subscribers({
                        "type": "item_log",
                        "job_id": job_id,
                        "index": idx,
                        "log": msg
                    })

                async def progress_cb(pct: int, msg: str):
                    item["percent"] = pct
                    item["current_log"] = msg
                    item["logs"].append(f"[{time.strftime('%H:%M:%S')}] {msg}")
                    await self._notify_subscribers({
                        "type": "item_progress",
                        "job_id": job_id,
                        "index": idx,
                        "percent": pct,
                        "log": msg
                    })

                try:
                    scraped_data = await scraper_service.scrape(
                        item["url"],
                        log_callback=log_cb,
                        progress_callback=progress_cb
                    )

                    # Auto-determine category if user selected "" or "(Tự động theo định dạng)"
                    target_cat = job.get("category_id")
                    if not target_cat or target_cat in ["cat_default", ""]:
                        post_type = scraped_data.get("type", "post")
                        categories = vault_service.get_categories()
                        if post_type in ["album", "photo", "post", "text"]:
                            match_cat = next((c for c in categories if any(k in c.get("name", "").lower() for k in ["bài viết", "ảnh", "album", "tin tức", "xế", "chó"])), None)
                            target_cat = match_cat["id"] if match_cat else (categories[0]["id"] if categories else "cat_default")
                        elif post_type == "reel":
                            match_cat = next((c for c in categories if any(k in c.get("name", "").lower() for k in ["reel", "ngắn"])), None)
                            target_cat = match_cat["id"] if match_cat else (categories[0]["id"] if categories else "cat_default")
                        elif post_type == "video":
                            match_cat = next((c for c in categories if any(k in c.get("name", "").lower() for k in ["video", "affiliate", "watch"])), None)
                            target_cat = match_cat["id"] if match_cat else (categories[0]["id"] if categories else "cat_default")
                        else:
                            target_cat = categories[0]["id"] if categories else "cat_default"

                    scraped_data["category_id"] = target_cat

                    if job.get("auto_save", False):
                        saved = vault_service.add_item(scraped_data)
                        item["status"] = "success"
                        item["percent"] = 100
                        item["current_log"] = "Đã cào xong & lưu vào kho"
                        item["result"] = saved
                        item["saved_to_vault"] = True
                        item["vault_id"] = saved.get("id")
                        job["success_count"] += 1
                        await log_cb("Tải xuống và đã lưu vào kho bài viết thành công!")
                    else:
                        item["status"] = "success"
                        item["percent"] = 100
                        item["current_log"] = "Đã cào xong! Chờ tick chọn để lưu vào kho"
                        item["result"] = scraped_data
                        item["saved_to_vault"] = False
                        item["vault_id"] = None
                        job["success_count"] += 1
                        await log_cb("Cào bài viết thành công! Hãy tick chọn bài viết cần lưu vào kho.")

                except Exception as e:
                    logger.error(f"Error scraping item {item['url']}: {e}")
                    item["status"] = "failed"
                    item["percent"] = 0
                    item["current_log"] = f"Lỗi: {str(e)[:100]}"
                    item["error"] = str(e)
                    job["failed_count"] += 1
                    await log_cb(f"LỖI: {str(e)}")

                job["completed_count"] += 1
                self._save_jobs()
                await self._notify_subscribers({
                    "type": "item_finished",
                    "job_id": job_id,
                    "index": idx,
                    "item": item
                })

                if idx < len(job["items"]) - 1 and job.get("status") != "stopped":
                    await asyncio.sleep(2)

        except asyncio.CancelledError:
            logger.info(f"Batch job {job_id} cancelled by user")
            job["status"] = "stopped"
            for it in job.get("items", []):
                if it.get("status") == "processing":
                    it["status"] = "failed"
                    it["current_log"] = "Đã dừng bởi người dùng"
            self._save_jobs()
            await self._notify_subscribers({"type": "job_stopped", "job_id": job_id})
            return
        finally:
            if job.get("status") != "stopped":
                has_pending = any(it.get("status") in ["pending", "processing"] for it in job.get("items", []))
                if not has_pending:
                    job["status"] = "completed"
                    self.active_job_id = None
                    self._save_jobs()
                    await self._notify_subscribers({"type": "job_completed", "job": job})
            else:
                self.active_job_id = None
                self._save_jobs()
                await self._notify_subscribers({"type": "job_stopped", "job_id": job_id})

    async def subscribe(self) -> asyncio.Queue[Any]:
        q: asyncio.Queue[Any] = asyncio.Queue()
        self._subscribers.append(q)
        return q

    def unsubscribe(self, q: asyncio.Queue[Any]):
        if q in self._subscribers:
            self._subscribers.remove(q)

    async def _notify_subscribers(self, msg: Dict[str, Any]):
        for q in list(self._subscribers):
            try:
                await q.put(msg)
            except Exception:
                pass

queue_service = BatchQueueManager()
