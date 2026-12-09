import asyncio
import json
import logging
import re
import uuid
import datetime
from typing import Dict, List, Optional, Any, Set
from zoneinfo import ZoneInfo
from playwright.async_api import async_playwright

from app.core.config import USER_AGENT_DESKTOP
from app.services.vault import vault_service

logger = logging.getLogger("GroupScraperService")
VN_TZ = ZoneInfo("Asia/Ho_Chi_Minh")

class GroupPostItem:
    def __init__(self, post_id: str, timestamp: int, date_str: str, author: str, caption: str, url: str):
        self.id = post_id
        self.timestamp = timestamp
        self.date_str = date_str
        self.author = author
        self.caption = caption
        self.url = url

    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "timestamp": self.timestamp,
            "date_str": self.date_str,
            "author": self.author,
            "caption": self.caption,
            "url": self.url
        }

class GroupScrapeJob:
    def __init__(self, job_id: str, group_id: str, start_date: str, end_date: str, start_ts: int, end_ts: int, start_time: str = "00:00:00", end_time: str = "23:59:59", account_id: Optional[str] = None):
        self.id = job_id
        self.group_id = group_id
        self.start_date = start_date
        self.end_date = end_date
        self.start_time = start_time
        self.end_time = end_time
        self.start_ts = start_ts
        self.end_ts = end_ts
        self.account_id = account_id
        self.status = "running"  # "running" | "completed" | "stopped" | "error"
        self.posts: List[Dict[str, Any]] = []
        self.post_ids: Set[str] = set()
        self.total_scanned = 0
        self.total_found = 0
        self.current_date_str = ""
        self.error_message: Optional[str] = None
        self.created_at = datetime.datetime.now(VN_TZ).timestamp()
        self.stop_event = asyncio.Event()

    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "group_id": self.group_id,
            "start_date": self.start_date,
            "end_date": self.end_date,
            "start_time": self.start_time,
            "end_time": self.end_time,
            "account_id": self.account_id,
            "status": self.status,
            "total_scanned": self.total_scanned,
            "total_found": len(self.posts),
            "current_date_str": self.current_date_str,
            "error_message": self.error_message,
            "posts": self.posts
        }

class GroupScraperService:
    def __init__(self):
        self.jobs: Dict[str, GroupScrapeJob] = {}
        self.active_job_id: Optional[str] = None
        self.subscribers: Set[asyncio.Queue] = set()

    def get_active_job(self) -> Optional[GroupScrapeJob]:
        if self.active_job_id and self.active_job_id in self.jobs:
            return self.jobs[self.active_job_id]
        return None

    def get_job(self, job_id: str) -> Optional[GroupScrapeJob]:
        return self.jobs.get(job_id)

    def clear_active_job(self):
        if self.active_job_id and self.active_job_id in self.jobs:
            job = self.jobs[self.active_job_id]
            if job.status == "running":
                job.stop_event.set()
                job.status = "stopped"
        self.active_job_id = None

    async def subscribe(self) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue()
        self.subscribers.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue):
        self.subscribers.discard(q)

    async def broadcast(self, event_type: str, data: Dict[str, Any]):
        msg = {"type": event_type, "data": data}
        dead = []
        for q in self.subscribers:
            try:
                q.put_nowait(msg)
            except Exception:
                dead.append(q)
        for q in dead:
            self.subscribers.discard(q)

    def parse_group_identifier(self, input_str: str) -> str:
        s = input_str.strip()
        m = re.search(r"groups/([^/?#]+)", s)
        if m:
            return m.group(1).strip()
        # Fallback: if user passed pure digits or username
        return s.strip("/ ")

    def parse_date_to_timestamp(self, date_str: str, time_str: Optional[str] = None, is_end: bool = False) -> int:
        s = date_str.strip()
        time_part = time_str.strip() if time_str and time_str.strip() else None

        if not time_part:
            if " " in s:
                date_part, time_part = s.split(" ", 1)
            elif "T" in s:
                date_part, time_part = s.split("T", 1)
            else:
                date_part = s
        else:
            date_part = s

        clean = re.sub(r"[\/\.\-]", "-", date_part.strip())
        parts = clean.split("-")
        dt = None
        if len(parts) == 3:
            try:
                p0, p1, p2 = int(parts[0]), int(parts[1]), int(parts[2])
                if p0 > 1000:
                    # YYYY-MM-DD
                    year, month, day = p0, p1, p2
                elif p2 > 1000:
                    # DD-MM-YYYY
                    day, month, year = p0, p1, p2
                else:
                    # Default assumption: DD-MM-YYYY
                    day, month, year = p0, p1, p2
                dt = datetime.datetime(year, month, day)
            except Exception:
                pass

        if not dt:
            raise ValueError(f"Định dạng ngày '{date_str}' không hợp lệ. Vui lòng nhập ngày/tháng/năm (vd: 16/11/2026 hoặc 16-11-2026)")

        hour = 23 if is_end else 0
        minute = 59 if is_end else 0
        second = 59 if is_end else 0

        if time_part:
            t_clean = time_part.strip()
            t_parts = t_clean.split(":")
            try:
                if len(t_parts) >= 2:
                    hour = max(0, min(23, int(t_parts[0])))
                    minute = max(0, min(59, int(t_parts[1])))
                    if len(t_parts) >= 3:
                        second = max(0, min(59, int(t_parts[2])))
                    else:
                        second = 59 if is_end else 0
                elif len(t_parts) == 1 and t_parts[0].isdigit():
                    hour = max(0, min(23, int(t_parts[0])))
                    minute = 59 if is_end else 0
                    second = 59 if is_end else 0
            except Exception:
                pass

        dt = dt.replace(hour=hour, minute=minute, second=second, tzinfo=VN_TZ)
        return int(dt.timestamp())

    def create_and_start_job(self, group_input: str, start_date: str, end_date: str, start_time: Optional[str] = None, end_time: Optional[str] = None, account_id: Optional[str] = None) -> GroupScrapeJob:
        if self.active_job_id and self.active_job_id in self.jobs:
            active = self.jobs[self.active_job_id]
            if active.status == "running":
                raise RuntimeError("Đang có một tiến trình cào group đang chạy. Vui lòng bấm Dừng trước khi tạo tiến trình mới.")

        group_id = self.parse_group_identifier(group_input)
        if not group_id:
            raise ValueError("ID hoặc Link nhóm Facebook không hợp lệ.")

        start_ts = self.parse_date_to_timestamp(start_date, time_str=start_time, is_end=False)
        end_ts = self.parse_date_to_timestamp(end_date, time_str=end_time, is_end=True)

        if start_ts > end_ts:
            raise ValueError("Thời gian bắt đầu không được lớn hơn thời gian kết thúc.")

        job_id = f"group_{uuid.uuid4().hex[:8]}"
        job = GroupScrapeJob(
            job_id=job_id,
            group_id=group_id,
            start_date=start_date,
            end_date=end_date,
            start_ts=start_ts,
            end_ts=end_ts,
            start_time=start_time or "00:00:00",
            end_time=end_time or "23:59:59",
            account_id=account_id
        )
        self.jobs[job_id] = job
        self.active_job_id = job_id

        # Run async scraper in background
        asyncio.create_task(self._run_scraper_task(job))
        return job

    def stop_job(self, job_id: str) -> bool:
        job = self.jobs.get(job_id)
        if job and job.status == "running":
            job.stop_event.set()
            job.status = "stopped"
            return True
        return False

    async def _run_scraper_task(self, job: GroupScrapeJob):
        logger.info(f"Starting group scrape job {job.id} for group {job.group_id}")
        await self.broadcast("log", {
            "job_id": job.id,
            "message": f"Khởi động cào bài nhóm {job.group_id} từ {job.start_date} {job.start_time} đến {job.end_date} {job.end_time}..."
        })

        # Determine cookies: Clone account
        raw_cookies = ""
        account_label = "Tài khoản Clone"

        from app.services.account import account_service
        accs = account_service.get_accounts()
        acc = None
        if job.account_id:
            acc = next((a for a in accs if a.get("id") == job.account_id or a.get("uid") == job.account_id), None)
        if not acc and accs:
            acc = next((a for a in accs if a.get("is_active")), accs[0])

        if acc:
            raw_cookies = acc.get("cookie", "").strip()
            acc_name = acc.get("name") or acc.get("uid")
            account_label = f"Tài khoản Clone: {acc_name} (UID: {acc.get('uid')})"
        else:
            settings = vault_service.get_settings()
            raw_cookies = settings.get("fb_cookies", "").strip()

        cookie_list = [
            {"name": k.strip(), "value": v.strip(), "domain": ".facebook.com", "path": "/"}
            for pair in raw_cookies.split(";") if "=" in pair
            for k, v in [pair.split("=", 1)] if k.strip()
        ]

        if cookie_list:
            await self.broadcast("log", {
                "job_id": job.id,
                "message": f"Sử dụng {account_label} để quét nhóm (cuộn sâu bài cũ & nhóm kín)..."
            })
        else:
            await self.broadcast("log", {
                "job_id": job.id,
                "message": "Cảnh báo: Chưa có Cookie cho tài khoản. Vui lòng kiểm tra lại tài khoản trong Quản Lý Tài Khoản..."
            })

        all_seen_items: Dict[str, Dict[str, Any]] = {}

        def extract_from_obj(obj: Any):
            if not isinstance(obj, (dict, list)):
                return
            if isinstance(obj, list):
                for it in obj:
                    extract_from_obj(it)
                return

            # ONLY extract actual Story feed units with an author
            if obj.get("__typename") == "Story":
                pid = obj.get("post_id") or obj.get("legacy_fbid")
                ts = obj.get("creation_time") or obj.get("created_time")
                actors = obj.get("actors") or []
                author = actors[0].get("name", "") if actors and isinstance(actors, list) and len(actors) > 0 else ""

                msg = obj.get("message")
                msg_text = ""
                if isinstance(msg, dict):
                    msg_text = msg.get("text", "")
                elif isinstance(msg, str):
                    msg_text = msg

                # Extract reactions (likes) and comments count
                reactions = 0
                comments = 0
                def walk_counts(sub):
                    nonlocal reactions, comments
                    if isinstance(sub, dict):
                        if "reaction_count" in sub:
                            rc = sub["reaction_count"]
                            if isinstance(rc, dict) and isinstance(rc.get("count"), int):
                                if rc["count"] > reactions:
                                    reactions = rc["count"]
                            elif isinstance(rc, int):
                                if rc > reactions:
                                    reactions = rc
                        if "comments" in sub:
                            cm = sub["comments"]
                            if isinstance(cm, dict) and isinstance(cm.get("total_count"), int):
                                if cm["total_count"] > comments:
                                    comments = cm["total_count"]
                        if isinstance(sub.get("total_comment_count"), int):
                            if sub["total_comment_count"] > comments:
                                comments = sub["total_comment_count"]
                        for val in sub.values():
                            walk_counts(val)
                    elif isinstance(sub, list):
                        for it in sub:
                            walk_counts(it)

                walk_counts(obj)

                if pid and str(pid).isdigit():
                    p_str = str(pid)
                    ts_int = int(ts) if ts else None
                    if p_str not in all_seen_items:
                        dt_str = datetime.datetime.fromtimestamp(ts_int, tz=VN_TZ).strftime("%d/%m/%Y %H:%M:%S") if ts_int else ""
                        all_seen_items[p_str] = {
                            "id": p_str,
                            "timestamp": ts_int,
                            "date_str": dt_str,
                            "author": author,
                            "caption": msg_text,
                            "like_count": reactions,
                            "comment_count": comments,
                            "url": f"https://www.facebook.com/groups/{job.group_id}/posts/{p_str}/"
                        }
                    else:
                        if author and not all_seen_items[p_str]["author"]:
                            all_seen_items[p_str]["author"] = author
                        if ts_int and not all_seen_items[p_str]["timestamp"]:
                            all_seen_items[p_str]["timestamp"] = ts_int
                            all_seen_items[p_str]["date_str"] = datetime.datetime.fromtimestamp(ts_int, tz=VN_TZ).strftime("%d/%m/%Y %H:%M:%S")
                        if msg_text and not all_seen_items[p_str]["caption"]:
                            all_seen_items[p_str]["caption"] = msg_text
                        if reactions > all_seen_items[p_str].get("like_count", 0):
                            all_seen_items[p_str]["like_count"] = reactions
                        if comments > all_seen_items[p_str].get("comment_count", 0):
                            all_seen_items[p_str]["comment_count"] = comments

            for v in obj.values():
                extract_from_obj(v)

        async def handle_response(response):
            if "graphql" in response.url:
                try:
                    text = await response.text()
                    # Only parse structured Story objects from JSON lines (NO raw regex matching on comment IDs!)
                    for line in text.splitlines():
                        line = line.strip()
                        if line.startswith("{"):
                            try:
                                extract_from_obj(json.loads(line))
                            except Exception:
                                pass
                except Exception:
                    pass

        browser = None
        try:
            async with async_playwright() as p:
                browser = await p.chromium.launch(
                    headless=True,
                    args=["--disable-notifications", "--disable-gpu", "--no-sandbox"]
                )
                context = await browser.new_context(
                    user_agent=USER_AGENT_DESKTOP,
                    viewport={"width": 1280, "height": 800}
                )
                if cookie_list:
                    await context.add_cookies(cookie_list)

                page = await context.new_page()
                page.on("response", handle_response)

                target_url = f"https://www.facebook.com/groups/{job.group_id}?sorting_setting=CHRONOLOGICAL"
                await self.broadcast("log", {
                    "job_id": job.id,
                    "message": f"Đang truy cập nhóm: {target_url}"
                })

                try:
                    await page.goto(target_url, wait_until="domcontentloaded", timeout=45000)
                except Exception as e:
                    logger.warning(f"Goto timeout/error: {e}")

                await page.wait_for_timeout(2500)
                # Auto dismiss login dialog if in guest mode
                try:
                    close_btn = page.locator('div[aria-label="Đóng"], div[aria-label="Close"], [aria-label="Đóng"]').first
                    if await close_btn.count() > 0:
                        await close_btn.click(timeout=1500)
                        await page.wait_for_timeout(500)
                except Exception:
                    pass
                await page.mouse.move(640, 400)

                # Ensure sort is set to 'Bài viết mới'
                try:
                    sort_btn = page.locator('div[role="button"]:has-text("Phù hợp nhất")')
                    if await sort_btn.count() > 0:
                        await sort_btn.click()
                        await page.wait_for_timeout(500)
                        await page.locator('span:has-text("Bài viết mới")').first.click()
                        await page.wait_for_timeout(1500)
                except Exception:
                    pass

                consecutive_feed_older = 0
                consecutive_no_new_posts = 0
                max_scrolls = 4000
                last_seen_count = 0
                processed_pids = set()
                has_reached_target_window = False
                current_feed_ts = datetime.datetime.now(VN_TZ).timestamp()

                for scroll_idx in range(max_scrolls):
                    if job.stop_event.is_set():
                        await self.broadcast("log", {
                            "job_id": job.id,
                            "message": "Người dùng đã nhấn Dừng tiến trình."
                        })
                        job.status = "stopped"
                        break

                    # Process newly detected items in all_seen_items
                    new_items = []
                    for pid, pdata in list(all_seen_items.items()):
                        if pid in processed_pids:
                            continue
                        # ONLY accept real posts that have author name and valid timestamp
                        if not pdata.get("author") or not pdata.get("timestamp"):
                            continue
                        processed_pids.add(pid)
                        new_items.append(pdata)
                        ts = pdata["timestamp"]
                        # Check date matching
                        if job.start_ts <= ts <= job.end_ts:
                            if pid not in job.post_ids:
                                job.post_ids.add(pid)
                                job.posts.append(pdata)
                                await self.broadcast("post_found", {
                                    "job_id": job.id,
                                    "post": pdata,
                                    "total_found": len(job.posts)
                                })

                    job.total_scanned = len(processed_pids)

                    # Update current feed position using the batch of new items
                    if new_items:
                        # Exclude pinned items from early scrolls that might be arbitrarily old
                        for p in new_items:
                            ts = p["timestamp"]
                            if scroll_idx > 2 or ts > current_feed_ts - 86400 * 14:
                                if ts < current_feed_ts:
                                    current_feed_ts = ts
                        job.current_date_str = datetime.datetime.fromtimestamp(current_feed_ts, tz=VN_TZ).strftime("%d/%m/%Y %H:%M:%S")

                    await self.broadcast("progress", {
                        "job_id": job.id,
                        "total_scanned": job.total_scanned,
                        "total_found": len(job.posts),
                        "current_date_str": job.current_date_str,
                        "scroll_step": scroll_idx + 1
                    })

                    # Check if feed has reached the requested time window (<= end_ts)
                    if current_feed_ts <= job.end_ts:
                        has_reached_target_window = True

                    # Termination condition:
                    # ONLY terminate if we have reached the target window AND feed has crossed below start_ts
                    if has_reached_target_window and current_feed_ts < job.start_ts:
                        consecutive_feed_older += 1
                        feed_diff_seconds = job.start_ts - current_feed_ts
                        if consecutive_feed_older >= 3 or feed_diff_seconds > 7200:
                            await self.broadcast("log", {
                                "job_id": job.id,
                                "message": f"Đã quét hết toàn bộ bài viết từ {job.start_date} đến {job.end_date} (feed đã chuyển sang {job.current_date_str}). Hoàn thành thu thập {len(job.posts)} link bài viết chuẩn."
                            })
                            job.status = "completed"
                            break
                    else:
                        consecutive_feed_older = 0

                    # Check if stuck
                    if len(all_seen_items) == last_seen_count:
                        consecutive_no_new_posts += 1
                        # Every 10 empty scrolls, jiggle the viewport to re-activate intersection observer
                        if consecutive_no_new_posts % 10 == 0:
                            await page.mouse.wheel(0, -1000)
                            await page.wait_for_timeout(300)
                            await page.mouse.wheel(0, 3000)
                            await page.evaluate("window.scrollBy(0, 2000)")
                        if consecutive_no_new_posts >= 80:
                            await self.broadcast("log", {
                                "job_id": job.id,
                                "message": "Không phát hiện bài viết mới tải thêm sau 80 lần cuộn. Kết thúc quét."
                            })
                            job.status = "completed"
                            break
                    else:
                        consecutive_no_new_posts = 0
                        last_seen_count = len(all_seen_items)

                    # Auto dismiss any popup dialog frequently
                    if scroll_idx % 5 == 0:
                        try:
                            close_btn = page.locator('div[aria-label="Đóng"], div[aria-label="Close"], [aria-label="Đóng"]')
                            if await close_btn.count() > 0:
                                await close_btn.first.click()
                        except Exception:
                            pass

                    # Pacing to allow Facebook GraphQL to return smoothly without getting rate-limited or cut off
                    await page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
                    await page.mouse.wheel(0, 3000)
                    await page.wait_for_timeout(800)

                if job.status == "running":
                    job.status = "completed"

                await browser.close()
                browser = None

        except Exception as e:
            err_text = str(e).strip() or f"{type(e).__name__}: {repr(e)}"
            logger.error(f"Error in group scraping job {job.id}: {err_text}", exc_info=True)
            job.status = "error"
            job.error_message = err_text
            await self.broadcast("error", {
                "job_id": job.id,
                "message": f"Lỗi trong quá trình cào: {err_text}"
            })
        finally:
            if browser:
                try:
                    await browser.close()
                except Exception:
                    pass

        # Sort posts newest first
        job.posts.sort(key=lambda x: x["timestamp"], reverse=True)
        job.total_found = len(job.posts)

        await self.broadcast("completed", {
            "job_id": job.id,
            "status": job.status,
            "total_found": job.total_found,
            "total_scanned": job.total_scanned,
            "posts": job.posts,
            "message": f"Hoàn thành thu thập! Đã tìm thấy {job.total_found} link bài viết."
        })
        logger.info(f"Group scrape job {job.id} finished with status={job.status}, found={job.total_found}")

group_scraper_service = GroupScraperService()
