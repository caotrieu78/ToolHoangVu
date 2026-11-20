import os
import json
import time
import re
import hmac
import hashlib
import struct
import base64
import threading
from typing import List, Dict, Any, Optional

from playwright.sync_api import sync_playwright

from app.core.config import DATA_DIR, STORAGE_DIR, BACKEND_DIR
from app.core.logger import logger
from app.services.schedule import schedule_service
from app.services.account import account_service
from app.services.vault import vault_service

PROFILES_DIR = os.path.join(DATA_DIR, "profiles")
DEBUG_DIR = os.path.join(DATA_DIR, "debug_screenshots")
SETTINGS_FILE = os.path.join(DATA_DIR, "settings.json")

os.makedirs(PROFILES_DIR, exist_ok=True)
os.makedirs(DEBUG_DIR, exist_ok=True)


def get_totp(secret: str) -> Optional[str]:
    """Tự động tính mã TOTP 2FA chuẩn Google Authenticator bằng standard library."""
    if not secret:
        return None
    try:
        clean = secret.replace(" ", "").strip().upper()
        # Thêm padding nếu thiếu
        missing_padding = len(clean) % 8
        if missing_padding:
            clean += "=" * (8 - missing_padding)
        key = base64.b32decode(clean, casefold=True)
        counter = int(time.time() // 30)
        msg = struct.pack(">Q", counter)
        h = hmac.new(key, msg, hashlib.sha1).digest()
        offset = h[-1] & 0x0F
        code = (struct.unpack(">I", h[offset:offset + 4])[0] & 0x7FFFFFFF) % 1000000
        return f"{code:06d}"
    except Exception as e:
        logger.warning(f"[Publisher] Lỗi tính TOTP: {e}")
        return None


def parse_cookies_str(raw: str) -> List[Dict[str, str]]:
    """Chuyển đổi chuỗi cookie c_user=...; xs=... thành danh sách Cookie object cho Playwright."""
    out = []
    if not raw or not raw.strip():
        return out
    for part in raw.split(";"):
        if "=" in part:
            k, v = part.strip().split("=", 2)
            if k and v:
                out.append({
                    "name": k.strip(),
                    "value": v.strip(),
                    "domain": ".facebook.com",
                    "path": "/",
                })
    return out


def clean_singleton_files(user_data_dir: str):
    """Xóa các file lock của Chromium để tránh xung đột khi mở profile."""
    for name in ["SingletonLock", "SingletonCookie", "SingletonSocket"]:
        p = os.path.join(user_data_dir, name)
        if os.path.exists(p):
            try:
                os.remove(p)
            except Exception:
                pass


class PublisherService:
    def __init__(self):
        self._lock = threading.Lock()
        self._is_publishing = False
        self._current_sch_id: Optional[str] = None
        self._recent_logs: List[Dict[str, Any]] = []

        # Auto-scheduler thread
        self._scheduler_thread: Optional[threading.Thread] = None
        self._stop_event = threading.Event()
        self._start_scheduler_if_enabled()

    def _get_setting(self, key: str, default: Any = None) -> Any:
        try:
            if os.path.exists(SETTINGS_FILE):
                with open(SETTINGS_FILE, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    return data.get(key, default)
        except Exception:
            pass
        return default

    def _set_setting(self, key: str, val: Any):
        try:
            data = {}
            if os.path.exists(SETTINGS_FILE):
                with open(SETTINGS_FILE, "r", encoding="utf-8") as f:
                    data = json.load(f)
            data[key] = val
            with open(SETTINGS_FILE, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
        except Exception as e:
            logger.error(f"[Publisher] Lỗi lưu settings: {e}")

    def is_auto_publish_enabled(self) -> bool:
        return bool(self._get_setting("auto_publish_enabled", True))

    def set_auto_publish(self, enabled: bool):
        self._set_setting("auto_publish_enabled", enabled)
        logger.info(f"[Publisher] Tự động đăng bài: {'BẬT' if enabled else 'TẮT'}")

    def log(self, sch_id: str, msg: str, level: str = "INFO", link: Optional[str] = None):
        if not link:
            m = re.search(r'(https?://[^\s"<>]+)', msg)
            if m:
                link = m.group(1).rstrip(",.;)")
        entry = {
            "time": time.strftime("%H:%M:%S"),
            "sch_id": sch_id,
            "message": msg,
            "level": level,
            "link": link,
        }
        self._recent_logs.append(entry)
        if len(self._recent_logs) > 300:
            self._recent_logs.pop(0)
        logger.info(f"[Publisher] [{level}] {msg}")

    def get_logs(self) -> List[Dict[str, Any]]:
        return list(reversed(self._recent_logs[-50:]))

    def get_posted_history(self, limit: int = 50) -> List[Dict[str, Any]]:
        all_schedules = schedule_service.list()
        posted = [s for s in all_schedules if s.get("status") == "posted" or s.get("post_url")]
        posted.sort(key=lambda s: s.get("posted_at") or s.get("created_at") or 0, reverse=True)
        out = []
        for s in posted[:limit]:
            v_item = vault_service.get_item(s.get("vault_item_id", "")) or {}
            out.append({
                **s,
                "item": {
                    "id": v_item.get("id"),
                    "caption": v_item.get("caption") or v_item.get("title") or "",
                    "author": v_item.get("author", ""),
                    "type": v_item.get("type", ""),
                    "thumbnail": v_item.get("thumbnail", ""),
                    "media_count": len(v_item.get("media_files") or []),
                } if v_item else None,
            })
        return out

    def get_status(self) -> Dict[str, Any]:
        return {
            "auto_publish_enabled": self.is_auto_publish_enabled(),
            "is_publishing": self._is_publishing,
            "current_sch_id": self._current_sch_id,
        }

    # ════════════════════════════════════════════════════════════════════
    # CƠ CHẾ ĐĂNG BÀI CHUẨN BEANTOOL QUA PLAYWRIGHT
    # ════════════════════════════════════════════════════════════════════

    def publish_schedule(self, sch_id: str, headless: bool = True) -> Dict[str, Any]:
        """
        Đăng bài thật lên Facebook theo đúng cơ chế BeanTool Playwright:
        1. Bơm cookie & mở profile Chromium
        2. Kiểm tra trạng thái đăng nhập (tự động login/2FA nếu cần)
        3. Truy cập Nhóm hoặc Trang cá nhân đích
        4. Mở composer, điền caption, tải lên toàn bộ ảnh/video
        5. Lắng nghe GraphQL response để trích xuất link permalink bài viết chính xác
        6. Nhấn Đăng, chờ xử lý upload hoàn tất và cập nhật trạng thái schedule
        """
        with self._lock:
            if self._is_publishing and self._current_sch_id == sch_id:
                raise RuntimeError("Lịch đăng này đang được xử lý.")
            self._is_publishing = True
            self._current_sch_id = sch_id

        try:
            # 1. Tìm thông tin schedule
            all_schedules = schedule_service.list()
            sch = next((s for s in all_schedules if s["id"] == sch_id), None)
            if not sch:
                raise ValueError(f"Không tìm thấy lịch đăng: {sch_id}")

            account = account_service.get(sch["account_id"])
            if not account:
                raise ValueError(f"Không tìm thấy tài khoản Facebook: {sch['account_id']}")

            vault_item = vault_service.get_item(sch["vault_item_id"])
            if not vault_item:
                raise ValueError(f"Không tìm thấy bài viết trong kho: {sch['vault_item_id']}")

            schedule_service.update(sch_id, {"status": "posting"})
            self.log(sch_id, f"Bắt đầu đăng bài: Account='{account.get('name')}' ({account.get('uid')}), Date={sch.get('date')} {sch.get('time')}")

            # 2. Chuẩn bị nội dung & file media
            content = vault_item.get("caption") or vault_item.get("title") or ""
            media_files = vault_item.get("media_files") or []
            local_media_paths: List[str] = []

            for mf in media_files:
                p = mf.get("path") or ""
                # Chuẩn hóa đường dẫn file trên máy
                abs_p = None
                if p.startswith("/storage/"):
                    rel = p[len("/storage/"):]
                    abs_p = os.path.join(STORAGE_DIR, rel)
                elif os.path.isabs(p) and os.path.exists(p):
                    abs_p = p
                else:
                    cand = os.path.join(BACKEND_DIR, p.lstrip("/"))
                    if os.path.exists(cand):
                        abs_p = cand

                if abs_p and os.path.exists(abs_p):
                    local_media_paths.append(abs_p)

            self.log(sch_id, f"Nội dung: {len(content)} ký tự, Đính kèm: {len(local_media_paths)} files media")

            # 3. Chuẩn bị profile và Playwright options (chuẩn BeanTool)
            uid = str(account.get("uid") or account.get("id"))
            user_data_dir = os.path.join(PROFILES_DIR, uid)
            os.makedirs(user_data_dir, exist_ok=True)
            clean_singleton_files(user_data_dir)

            target_type = sch.get("target_type") or "group"
            target_group_id = sch.get("target_group_id") or ""

            # Launch Playwright
            with sync_playwright() as p:
                launch_args = [
                    "--disable-blink-features=AutomationControlled",
                    "--no-sandbox",
                    "--disable-setuid-sandbox",
                    "--disable-dev-shm-usage",
                    "--disable-infobars",
                    "--disable-gpu",
                ]

                # Proxy cấu hình cho nick (chuẩn BeanTool)
                proxy_opt = None
                raw_proxy = (account.get("proxy") or "").strip()
                if raw_proxy:
                    if "@" in raw_proxy:
                        auth, server = raw_proxy.split("@", 1)
                        if ":" in auth:
                            u, pwd = auth.split(":", 1)
                            proxy_opt = {"server": f"http://{server}", "username": u, "password": pwd}
                        else:
                            proxy_opt = {"server": f"http://{server}"}
                    elif raw_proxy.count(":") == 3:
                        sp = raw_proxy.split(":")
                        proxy_opt = {"server": f"http://{sp[0]}:{sp[1]}", "username": sp[2], "password": sp[3]}
                    else:
                        server = raw_proxy if raw_proxy.startswith("http") else f"http://{raw_proxy}"
                        proxy_opt = {"server": server}

                context = p.chromium.launch_persistent_context(
                    user_data_dir=user_data_dir,
                    headless=headless,
                    viewport={"width": 1280, "height": 900},
                    args=launch_args,
                    proxy=proxy_opt,
                    ignore_default_args=["--enable-automation"],
                )

                page = context.new_page()

                # Bơm cookies nếu có
                cookie_str = account.get("cookie") or ""
                if cookie_str:
                    cookies = parse_cookies_str(cookie_str)
                    if cookies:
                        self.log(sch_id, f"Bơm {len(cookies)} cookies vào trình duyệt...")
                        context.add_cookies(cookies)

                # BƯỚC 1: Kiểm tra Login
                self.log(sch_id, "Kiểm tra phiên đăng nhập Facebook...")
                page.goto("https://www.facebook.com/", wait_until="domcontentloaded", timeout=45000)
                page.wait_for_timeout(2500)

                # Check login indicator
                has_c_user = any(c.get("name") == "c_user" for c in context.cookies())
                is_logged_in = has_c_user or page.locator("input[placeholder*='Tìm kiếm'], input[placeholder*='Search'], [role='search'], a[href*='/me/']").count() > 0

                if not is_logged_in:
                    self.log(sch_id, "Cookie hết hạn hoặc chưa login. Tiến hành auto-login bằng mật khẩu...", "WARN")
                    pwd = account.get("password") or ""
                    login_id = account.get("email") or uid
                    if not pwd:
                        raise RuntimeError(f"Tài khoản {uid} chưa đăng nhập và không có mật khẩu để tự động login.")

                    page.goto("https://www.facebook.com/login/", wait_until="domcontentloaded")
                    page.wait_for_timeout(1500)
                    page.locator("input[name='email']").first.fill(login_id)
                    page.locator("input[name='pass'], input[type='password']").first.fill(pwd)
                    page.locator("input[name='login'], button[name='login'], button[type='submit']").first.click()
                    page.wait_for_timeout(3000)

                    # Check 2FA
                    if page.locator("input[name='approvals_code']").count() > 0 or "checkpoint" in page.url:
                        two_fa = account.get("twoFa") or ""
                        if two_fa:
                            totp_code = get_totp(two_fa)
                            if totp_code:
                                self.log(sch_id, f"Tự động điền mã 2FA TOTP: {totp_code}")
                                page.locator("input[name='approvals_code']").first.fill(totp_code)
                                sub_btn = page.locator("input[name='submit[SubmitCode]'], button[type='submit']").first
                                if sub_btn.count() > 0:
                                    sub_btn.click()
                                page.wait_for_timeout(2500)

                # BƯỚC 2: Navigate đến Group hoặc Profile đích
                if target_type == "group" and target_group_id:
                    clean_gid = str(target_group_id).strip()
                    m_gid = re.search(r"groups/([^/?#]+)", clean_gid)
                    if m_gid:
                        clean_gid = m_gid.group(1).strip().strip('/')
                    else:
                        clean_gid = clean_gid.strip("/ ")
                    target_url = f"https://www.facebook.com/groups/{clean_gid}"
                    self.log(sch_id, f"Truy cập Nhóm Facebook: {target_url}")
                else:
                    target_url = "https://www.facebook.com/"
                    self.log(sch_id, "Truy cập Trang cá nhân (Newsfeed)")

                page.goto(target_url, wait_until="domcontentloaded", timeout=45000)
                page.wait_for_timeout(3000)

                # BƯỚC 3: Mở Composer soạn thảo
                self.log(sch_id, "Đang tìm nút mở khung soạn thảo bài viết...")
                composer_btn = page.locator(
                    "div[role='button']:has-text('Bạn viết gì đi'), "
                    "div[role='button']:has-text('Viết gì đó'), "
                    "div[role='button']:has-text('Write something'), "
                    "div[role='button']:has-text(\"What's on your mind\"), "
                    "div[data-pagelet='GroupInlineComposer'] div[role='button'], "
                    "div[role='button']:has-text('Tạo bài viết công khai'), "
                    "div[role='button']:has-text('Create a public post')"
                ).first

                if composer_btn.count() == 0:
                    # Chụp ảnh debug nếu không thấy composer
                    debug_file = os.path.join(DEBUG_DIR, f"{sch_id}_no_composer.png")
                    page.screenshot(path=debug_file)
                    raise RuntimeError(f"Không tìm thấy nút tạo bài viết tại {page.url}. Ảnh debug: {debug_file}")

                composer_btn.click()
                page.wait_for_timeout(2500)

                # Tìm modal dialog soạn thảo
                dialog = page.locator("div[role='dialog']").filter(
                    has=page.locator("div[role='textbox']")
                ).first

                try:
                    dialog.wait_for(timeout=15000)
                except Exception:
                    debug_file = os.path.join(DEBUG_DIR, f"{sch_id}_no_dialog.png")
                    page.screenshot(path=debug_file)
                    raise RuntimeError("Khung dialog soạn bài không mở lên sau 15 giây.")

                # BƯỚC 4: Nhập nội dung Caption
                if content:
                    self.log(sch_id, "Điền nội dung bài viết vào khung soạn thảo...")
                    textbox = dialog.locator("div[role='textbox']").first
                    textbox.click()
                    page.wait_for_timeout(500)
                    page.keyboard.insert_text(content)
                    page.wait_for_timeout(1000)

                # BƯỚC 5: Tải lên Media (Ảnh / Video)
                if local_media_paths:
                    self.log(sch_id, f"Đang upload {len(local_media_paths)} file media...")
                    photo_btn = dialog.locator(
                        "div[aria-label*='Ảnh/video'], div[aria-label*='Photo/video'], "
                        "div[aria-label*='Thêm ảnh/video'], div[aria-label*='Add photos/videos']"
                    ).first

                    if photo_btn.count() > 0:
                        try:
                            photo_btn.click(force=True)
                        except Exception:
                            pass
                        page.wait_for_timeout(1000)

                    file_input = dialog.locator("input[type='file']").first
                    if file_input.count() == 0:
                        file_input = page.locator("input[type='file']").first

                    if file_input.count() > 0:
                        file_input.set_input_files(local_media_paths)
                        self.log(sch_id, "Đã gửi file media vào input, đang chờ Facebook xử lý...")
                        page.wait_for_timeout(4500)
                    else:
                        self.log(sch_id, "Không tìm thấy input file upload media, bỏ qua file.", "WARN")

                # BƯỚC 6: Lắng nghe GraphQL Response để lấy permalink bài viết chính xác (chuẩn MMO BeanTool)
                intercepted_url = {"url": None}

                def on_graphql_response(response):
                    try:
                        if "/api/graphql/" in response.url and response.request.method == "POST":
                            post_data = (response.request.post_data or "").lower()
                            if any(k in post_data for k in ["storycreate", "postcreate", "publish", "groupinlinecomposer", "groupcomposer", "feed"]):
                                body = response.text().replace("\\/", "/")
                                m = re.search(r'"url"\s*:\s*"(https://[^"]*(?:groups/[^/]+/permalink/\d+|posts/\d+|share/v/[^"]+)[^"]*)"', body)
                                if m:
                                    intercepted_url["url"] = m.group(1)
                                else:
                                    m2 = re.search(r'"(?:legacy_post_id|post_id|story_id|fbid)"\s*:\s*"?(\d+)"?', body)
                                    if m2:
                                        pid = m2.group(1)
                                        if target_group_id:
                                            clean_gid = str(target_group_id).strip()
                                            m_gid = re.search(r"groups/([^/?#]+)", clean_gid)
                                            if m_gid:
                                                clean_gid = m_gid.group(1).strip().strip('/')
                                            else:
                                                clean_gid = clean_gid.strip("/ ")
                                            intercepted_url["url"] = f"https://www.facebook.com/groups/{clean_gid}/permalink/{pid}/"
                                        else:
                                            intercepted_url["url"] = f"https://www.facebook.com/permalink.php?story_fbid={pid}"
                    except Exception:
                        pass

                page.on("response", on_graphql_response)

                # BƯỚC 7: Bấm nút ĐĂNG
                self.log(sch_id, "Nhấn nút Đăng bài...")
                submit_btn = dialog.locator("[role='button']").filter(
                    has_text=re.compile(r"^(Đăng|Post|Chia sẻ|Share)$", re.IGNORECASE)
                ).first

                if submit_btn.count() > 0:
                    try:
                        submit_btn.click()
                    except Exception:
                        submit_btn.evaluate("node => node.click()")
                else:
                    fallback_btn = dialog.locator("div[aria-label='Đăng'], div[aria-label='Post']").last
                    if fallback_btn.count() > 0:
                        fallback_btn.click()
                    else:
                        raise RuntimeError("Không tìm thấy nút 'Đăng' trong dialog.")

                # Chờ GraphQL phản hồi tối đa 20s
                for _ in range(20):
                    page.wait_for_timeout(1000)
                    if intercepted_url["url"]:
                        break

                page.remove_listener("response", on_graphql_response)

                # Chờ dialog biến mất hoàn toàn (xác nhận bài viết đã đăng xong)
                try:
                    dialog.wait_for(state="hidden", timeout=60000)
                    self.log(sch_id, "Khung dialog đã đóng. Bài viết đã được đăng lên Facebook!")
                except Exception as ex:
                    self.log(sch_id, f"Dialog chưa đóng sau 60s: {ex}", "WARN")

                post_url = intercepted_url["url"]
                if not post_url:
                    # Fallback URL
                    if target_type == "group" and target_group_id:
                        clean_gid = str(target_group_id).strip()
                        m_gid = re.search(r"groups/([^/?#]+)", clean_gid)
                        if m_gid:
                            clean_gid = m_gid.group(1).strip().strip('/')
                        else:
                            clean_gid = clean_gid.strip("/ ")
                        post_url = f"https://www.facebook.com/groups/{clean_gid}"
                    else:
                        post_url = "https://www.facebook.com/"

                # Cập nhật kết quả thành công vào schedule
                posted_now = int(time.time())
                schedule_service.update(sch_id, {
                    "status": "posted",
                    "post_url": post_url,
                    "posted_at": posted_now,
                    "error_message": None,
                })

                self.log(sch_id, f"✓ ĐĂNG BÀI THÀNH CÔNG! Link: {post_url}", "SUCCESS", link=post_url)
                context.close()

                return {
                    "status": "success",
                    "sch_id": sch_id,
                    "post_url": post_url,
                    "posted_at": posted_now,
                    "message": "Đăng bài thành công lên Facebook!",
                }

        except Exception as e:
            err_msg = str(e)
            self.log(sch_id, f"✗ ĐĂNG BÀI THẤT BẠI: {err_msg}", "ERROR")
            schedule_service.update(sch_id, {
                "status": "failed",
                "error_message": err_msg,
            })
            raise RuntimeError(err_msg)

        finally:
            with self._lock:
                self._is_publishing = False
                self._current_sch_id = None

    # ════════════════════════════════════════════════════════════════════
    # BACKGROUND SCHEDULER THREAD (Tự động đăng khi đến giờ)
    # ════════════════════════════════════════════════════════════════════

    def _start_scheduler_if_enabled(self):
        if self._scheduler_thread and self._scheduler_thread.is_alive():
            return
        self._stop_event.clear()
        self._scheduler_thread = threading.Thread(target=self._scheduler_loop, daemon=True, name="AutoPublisherThread")
        self._scheduler_thread.start()
        logger.info("[Publisher] Đã khởi động luồng kiểm tra lịch tự động đăng bài.")

    def _scheduler_loop(self):
        while not self._stop_event.is_set():
            try:
                if self.is_auto_publish_enabled() and not self._is_publishing:
                    self._check_and_publish_due_schedules()
            except Exception as e:
                logger.error(f"[Publisher] Lỗi vòng lặp scheduler: {e}")
            time.sleep(30)  # Kiểm tra mỗi 30 giây

    def _check_and_publish_due_schedules(self):
        """Kiểm tra xem có bài nào ở trạng thái pending mà đã đến hoặc qua giờ hẹn chưa."""
        all_schedules = schedule_service.list()
        now_lt = time.localtime(time.time())
        current_date = f"{now_lt.tm_year:04d}-{now_lt.tm_mon:02d}-{now_lt.tm_mday:02d}"
        current_time = f"{now_lt.tm_hour:02d}:{now_lt.tm_min:02d}"

        # Tìm các bài pending đến giờ
        due_items = []
        for s in all_schedules:
            if s.get("status") == "pending":
                sch_date = s.get("date", "")
                sch_time = s.get("time", "08:00")
                if sch_date < current_date or (sch_date == current_date and sch_time <= current_time):
                    due_items.append(s)

        if due_items:
            # Sắp xếp bài đến trước đăng trước
            due_items.sort(key=lambda s: (s.get("date", ""), s.get("time", "")))
            next_due = due_items[0]
            logger.info(f"[Publisher] Phát hiện bài đến giờ đăng tự động: {next_due['id']} ({next_due['date']} {next_due['time']})")
            try:
                self.publish_schedule(next_due["id"], headless=True)
            except Exception as e:
                logger.error(f"[Publisher] Lỗi tự động đăng bài {next_due['id']}: {e}")


publisher_service = PublisherService()
