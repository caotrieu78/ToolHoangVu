import os
import json
import time
import re
import hmac
import hashlib
import struct
import base64
import threading
from typing import List, Dict, Any, Optional, Set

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
            k, v = part.strip().split("=", 1)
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
        self._active_schedules: Set[str] = set()
        self._active_accounts: Set[str] = set()
        self._profile_locks: Dict[str, threading.Lock] = {}
        self._max_concurrent_streams = 4
        self._recent_logs: List[Dict[str, Any]] = []

        # Auto-scheduler thread
        self._scheduler_thread: Optional[threading.Thread] = None
        self._stop_event = threading.Event()
        self._start_scheduler_if_enabled()

    def _get_profile_lock(self, profile_key: str) -> threading.Lock:
        with self._lock:
            if profile_key not in self._profile_locks:
                self._profile_locks[profile_key] = threading.Lock()
            return self._profile_locks[profile_key]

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
        with self._lock:
            active_list = list(self._active_schedules)
        return {
            "auto_publish_enabled": self.is_auto_publish_enabled(),
            "is_publishing": len(active_list) > 0,
            "current_sch_id": active_list[0] if active_list else None,
            "active_sch_ids": active_list,
            "active_count": len(active_list),
        }

    # ════════════════════════════════════════════════════════════════════
    # CƠ CHẾ ĐĂNG BÀI CHUẨN BEANTOOL QUA PLAYWRIGHT (HỖ TRỢ ĐA LUỒNG)
    # ════════════════════════════════════════════════════════════════════

    def publish_schedule(self, sch_id: str, headless: bool = True) -> Dict[str, Any]:
        """
        Đăng bài thật lên Facebook theo đúng cơ chế BeanTool Playwright (hỗ trợ chạy song song đa luồng theo từng nick/luồng):
        1. Bơm cookie & mở profile Chromium tách biệt theo từng luồng
        2. Kiểm tra trạng thái đăng nhập (tự động login/2FA nếu cần)
        3. Truy cập Nhóm hoặc Trang cá nhân đích
        4. Mở composer, điền caption, tải lên toàn bộ ảnh/video
        5. Lắng nghe GraphQL response để trích xuất link permalink bài viết chính xác
        6. Nhấn Đăng, chờ xử lý upload hoàn tất và cập nhật trạng thái schedule
        """
        all_schedules = schedule_service.list()
        sch = next((s for s in all_schedules if s["id"] == sch_id), None)
        if not sch:
            raise ValueError(f"Không tìm thấy lịch đăng: {sch_id}")

        acc_id_raw = str(sch.get("account_id") or "")
        acting_pid_raw = str(sch.get("target_page_id") or sch.get("post_as_page_id") or "").strip() if (
            sch.get("target_type") == "fanpage" or sch.get("post_as_page_id")
        ) else ""
        acc_key = f"{acc_id_raw}_pg_{acting_pid_raw}" if acting_pid_raw else acc_id_raw
        with self._lock:
            if sch_id in self._active_schedules:
                raise RuntimeError("Lịch đăng này đang được xử lý.")
            if acc_key and acc_key in self._active_accounts:
                raise RuntimeError("Luồng nick này đang đăng một bài khác, vui lòng đợi xong.")
            self._active_schedules.add(sch_id)
            if acc_key:
                self._active_accounts.add(acc_key)

        profile_lock: Optional[threading.Lock] = None
        profile_lock_acquired = False
        try:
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

            # 3. Chuẩn bị profile tách biệt cho từng luồng & từng Fanpage (tránh xung đột SingletonLock và cookie i_user)
            uid = str(account.get("uid") or account.get("id"))
            base_profile_key = str(account.get("profile_dir") or uid)

            target_type = sch.get("target_type") or "group"
            target_group_id = sch.get("target_group_id") or ""
            target_page_id = (sch.get("target_page_id") or "").strip()
            target_page_name = (sch.get("target_page_name") or "").strip()
            post_as_page_id = (sch.get("post_as_page_id") or "").strip()
            post_as_page_name = (sch.get("post_as_page_name") or "").strip()

            # Xác định tư cách đăng (acting_page_id):
            # - Nếu đăng lên Fanpage: luôn chuyển sang tư cách Fanpage đích
            # - Nếu đăng lên Group bằng Fanpage: chuyển sang tư cách Fanpage (post_as_page_id) rồi mới vào Group đăng
            # - Nếu đăng bằng Nick cá nhân: đảm bảo KHÔNG có cookie i_user
            acting_page_id = ""
            acting_page_name = ""
            if target_type == "fanpage":
                acting_page_id = target_page_id or post_as_page_id
                acting_page_name = target_page_name or post_as_page_name
            elif target_type == "group" and post_as_page_id:
                acting_page_id = post_as_page_id
                acting_page_name = post_as_page_name

            safe_page_suffix = re.sub(r"[^a-zA-Z0-9_-]", "_", acting_page_id)[:40] if acting_page_id else ""
            profile_key = f"{base_profile_key}_pg_{safe_page_suffix}" if safe_page_suffix else base_profile_key
            user_data_dir = os.path.join(PROFILES_DIR, profile_key)
            os.makedirs(user_data_dir, exist_ok=True)
            profile_lock = self._get_profile_lock(profile_key)

            # Launch Playwright (khóa theo profile_key để 2 luồng khác profile chạy song song hoàn toàn)
            profile_lock.acquire()
            profile_lock_acquired = True
            clean_singleton_files(user_data_dir)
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

                # Bơm cookies nếu có (tự động xử lý i_user cho Fanpage hoặc xóa i_user cho Nick cá nhân)
                cookie_str = account.get("cookie") or ""
                if cookie_str:
                    cookies = [c for c in parse_cookies_str(cookie_str) if c.get("name", "").lower() != "i_user"]
                    if acting_page_id and acting_page_id.isdigit():
                        cookies.append({
                            "name": "i_user",
                            "value": acting_page_id,
                            "domain": ".facebook.com",
                            "path": "/",
                        })
                    else:
                        try:
                            context.clear_cookies(name="i_user")
                        except Exception:
                            pass
                    if cookies:
                        mode_note = f" + i_user={acting_page_id} (Fanpage '{acting_page_name or acting_page_id}')" if (acting_page_id and acting_page_id.isdigit()) else ""
                        self.log(sch_id, f"Bơm {len(cookies)} cookies vào trình duyệt{mode_note}...")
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

                # BƯỚC 1.5: Nếu đăng với tư cách Fanpage (New Pages Experience), đảm bảo đã chuyển sang đúng profile Fanpage
                if acting_page_id:
                    has_i_user = any(c.get("name") == "i_user" and str(c.get("value")) == str(acting_page_id) for c in context.cookies())
                    if not has_i_user or not acting_page_id.isdigit():
                        page_home_url = (
                            f"https://www.facebook.com/profile.php?id={acting_page_id}"
                            if acting_page_id.isdigit()
                            else f"https://www.facebook.com/{acting_page_id}"
                        )
                        self.log(sch_id, f"Chuyển tư cách sang Fanpage '{acting_page_name or acting_page_id}' ({page_home_url})...")
                        page.goto(page_home_url, wait_until="domcontentloaded", timeout=45000)
                        page.wait_for_timeout(2500)
                        try:
                            switch_btn = page.locator(
                                "div[role='button']:has-text('Chuyển ngay'), "
                                "div[role='button']:has-text('Switch Now'), "
                                "div[role='button']:has-text('Chuyển')"
                            ).first
                            if switch_btn.count() > 0:
                                switch_btn.click(timeout=4000)
                                page.wait_for_timeout(2000)
                                confirm_btn = page.locator(
                                    "div[role='dialog'] div[role='button']:has-text('Chuyển'), "
                                    "div[role='dialog'] div[role='button']:has-text('Switch')"
                                ).first
                                if confirm_btn.count() > 0:
                                    confirm_btn.click(timeout=3000)
                                page.wait_for_timeout(3000)
                        except Exception as sw_err:
                            self.log(sch_id, f"Cảnh báo chuyển profile Fanpage: {sw_err}", "WARN")

                # BƯỚC 2: Navigate đến Group, Fanpage hoặc Profile đích
                if target_type == "group" and target_group_id:
                    clean_gid = str(target_group_id).strip()
                    m_gid = re.search(r"groups/([^/?#]+)", clean_gid)
                    if m_gid:
                        clean_gid = m_gid.group(1).strip().strip('/')
                    else:
                        clean_gid = clean_gid.strip("/ ")
                    target_url = f"https://www.facebook.com/groups/{clean_gid}"
                    as_label = f" với tư cách Fanpage '{acting_page_name or acting_page_id}'" if acting_page_id else ""
                    self.log(sch_id, f"Truy cập Nhóm Facebook{as_label}: {target_url}")
                elif target_type == "fanpage" and acting_page_id:
                    target_url = (
                        f"https://www.facebook.com/profile.php?id={acting_page_id}"
                        if acting_page_id.isdigit()
                        else f"https://www.facebook.com/{acting_page_id}"
                    )
                    self.log(sch_id, f"Truy cập Fanpage '{acting_page_name or acting_page_id}': {target_url}")
                else:
                    target_url = "https://www.facebook.com/"
                    self.log(sch_id, "Truy cập Trang cá nhân (Newsfeed)")

                page.goto(target_url, wait_until="domcontentloaded", timeout=45000)
                page.wait_for_timeout(3000)

                # Nếu đang ở trang Fanpage và hiện nút "Chuyển ngay" / "Switch Now", bấm để bật khung đăng bài của Page
                if target_type == "fanpage":
                    try:
                        sw_banner = page.locator(
                            "div[role='button']:has-text('Chuyển ngay'), "
                            "div[role='button']:has-text('Switch Now')"
                        ).first
                        if sw_banner.count() > 0:
                            sw_banner.click(timeout=3000)
                            page.wait_for_timeout(2000)
                            sw_confirm = page.locator(
                                "div[role='dialog'] div[role='button']:has-text('Chuyển'), "
                                "div[role='dialog'] div[role='button']:has-text('Switch')"
                            ).first
                            if sw_confirm.count() > 0:
                                sw_confirm.click(timeout=3000)
                            page.wait_for_timeout(3000)
                    except Exception:
                        pass

                # BƯỚC 3: Mở Composer soạn thảo
                self.log(sch_id, "Đang tìm nút mở khung soạn thảo bài viết...")
                composer_btn = page.locator(
                    "div[role='button']:has-text('Bạn đang nghĩ gì'), "
                    "div[role='button']:has-text('Bạn viết gì đi'), "
                    "div[role='button']:has-text('Viết gì đó'), "
                    "div[role='button']:has-text('Write something'), "
                    "div[role='button']:has-text(\"What's on your mind\"), "
                    "div[data-pagelet='GroupInlineComposer'] div[role='button'], "
                    "div[role='button']:has-text('Tạo bài viết công khai'), "
                    "div[role='button']:has-text('Tạo bài viết'), "
                    "div[role='button']:has-text('Create a public post'), "
                    "div[role='button']:has-text('Create post')"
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
                        is_video_upload = any(
                            os.path.splitext(p)[1].lower() in (".mp4", ".mov", ".avi", ".mkv", ".webm", ".m4v")
                            for p in local_media_paths
                        )
                        self.log(sch_id, "Đã gửi file media vào input, đang chờ Facebook xử lý...")
                        page.wait_for_timeout(6500 if is_video_upload else 4500)
                    else:
                        self.log(sch_id, "Không tìm thấy input file upload media, bỏ qua file.", "WARN")

                # BƯỚC 6: Lắng nghe GraphQL Response để lấy permalink bài viết chính xác (chuẩn MMO BeanTool)
                intercepted_url = {"url": None}

                def on_graphql_response(response):
                    try:
                        if "/api/graphql/" in response.url and response.request.method == "POST":
                            post_data = (response.request.post_data or "").lower()
                            if any(k in post_data for k in ["storycreate", "postcreate", "publish", "groupinlinecomposer", "groupcomposer", "feed", "reel", "fb_shorts", "composer"]):
                                body = response.text().replace("\\/", "/")
                                m = re.search(r'"url"\s*:\s*"(https://[^"]*(?:groups/[^/]+/permalink/\d+|posts/\d+|reel/\d+|share/v/[^"]+)[^"]*)"', body)
                                if m:
                                    intercepted_url["url"] = m.group(1)
                                else:
                                    m2 = re.search(r'"(?:legacy_post_id|post_id|story_id|fbid|video_id)"\s*:\s*"?(\d+)"?', body)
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

                # BƯỚC 7: Bấm nút ĐĂNG (hỗ trợ đầy đủ luồng 1 bước, 2 bước Tiếp -> Đăng, và 3 bước Reel: Tiếp -> Edit reel -> Tiếp -> Đăng)
                self.log(sch_id, "Nhấn nút Đăng bài...")

                is_video_upload = any(
                    os.path.splitext(p)[1].lower() in (".mp4", ".mov", ".avi", ".mkv", ".webm", ".m4v")
                    for p in local_media_paths
                )
                enable_wait_sec = 45 if is_video_upload else 15

                def _find_visible_btn(scope, text_regex, aria_selector):
                    # Ưu tiên nút đang hiển thị và có innerText khớp (tránh bấm nhầm nút ẩn của bước cũ trong wizard)
                    btn_list = scope.locator("[role='button']:visible").filter(
                        has_text=re.compile(text_regex, re.IGNORECASE)
                    )
                    if btn_list.count() > 0:
                        return btn_list.last
                    # Fallback theo aria-label nhưng chỉ lấy nút thực sự có kích thước hiển thị
                    fb_list = scope.locator(aria_selector)
                    fb_count = fb_list.count()
                    for idx in range(fb_count - 1, -1, -1):
                        cand = fb_list.nth(idx)
                        try:
                            box = cand.bounding_box()
                            if box and box["width"] > 20 and box["height"] > 20:
                                return cand
                        except Exception:
                            continue
                    return None

                def _wait_enabled_and_click(btn, max_wait_sec=15):
                    for _ in range(max_wait_sec):
                        try:
                            if btn.get_attribute("aria-disabled") != "true":
                                break
                        except Exception:
                            break
                        page.wait_for_timeout(1000)
                    try:
                        btn.scroll_into_view_if_needed(timeout=3000)
                    except Exception:
                        pass
                    try:
                        btn.click(timeout=10000)
                    except Exception:
                        btn.evaluate("node => node.click()")

                submit_regex = r"^(Đăng|Post|Chia sẻ|Share|Đăng ngay|Publish)$"
                submit_aria = (
                    "[role='button'][aria-label='Đăng'], [role='button'][aria-label='Post'], "
                    "[role='button'][aria-label='Đăng ngay'], [role='button'][aria-label='Publish']"
                )
                next_regex = r"^(Tiếp|Tiếp tục|Next)$"
                next_aria = "[role='button'][aria-label='Tiếp'], [role='button'][aria-label='Next']"

                submitted = False
                for wizard_step in range(1, 6):
                    # 1. Tìm nút Đăng / Post đang hiển thị trong dialog soạn thảo
                    submit_btn = _find_visible_btn(dialog, submit_regex, submit_aria)
                    if submit_btn:
                        if wizard_step > 1:
                            self.log(sch_id, f"Đã tới bước cuối (bước {wizard_step}), nhấn nút Đăng...")
                        _wait_enabled_and_click(submit_btn, max_wait_sec=enable_wait_sec)
                        submitted = True
                        break

                    # 2. Nếu chưa có nút Đăng, kiểm tra nút Tiếp / Next (Fanpage Post settings / Edit reel)
                    next_btn = _find_visible_btn(dialog, next_regex, next_aria)
                    if next_btn:
                        self.log(sch_id, f"Phát hiện bước 'Tiếp' (Next) #{wizard_step} của Fanpage, đang nhấn Tiếp...")
                        _wait_enabled_and_click(next_btn, max_wait_sec=enable_wait_sec)
                        page.wait_for_timeout(2500)
                        continue

                    # 3. Chưa thấy nút nào (media có thể đang tải lên), chờ thêm
                    if wizard_step < 5:
                        page.wait_for_timeout(2000)

                if not submitted:
                    debug_file = os.path.join(DEBUG_DIR, f"{sch_id}_no_submit_btn.png")
                    try:
                        page.screenshot(path=debug_file)
                    except Exception:
                        pass
                    try:
                        btn_labels = dialog.locator("[role='button']:visible").evaluate_all(
                            "els => els.map(e => ((e.innerText || '').trim() || e.getAttribute('aria-label') || '')).filter(Boolean).slice(0, 25)"
                        )
                        self.log(sch_id, f"Các nút hiện có trong dialog: {btn_labels}", "WARN")
                    except Exception:
                        pass
                    raise RuntimeError(f"Không tìm thấy nút 'Đăng' trong dialog. Ảnh debug: {debug_file}")

                # Chờ GraphQL phản hồi tối đa 25s + tự động đóng các popup gợi ý của Fanpage (Speak to people directly / Add Call Now / WhatsApp -> Not now / Lúc khác)
                dismiss_regex = re.compile(
                    r"^(Not now|Lúc khác|Không phải bây giờ|Để sau|Bỏ qua|Skip|No thanks|Không, cảm ơn|"
                    r"Post without button|Đăng mà không thêm nút|Đăng không cần nút|Không thêm nút|"
                    r"Đăng bài viết gốc|Đăng bài gốc|Post original post|Post original|Keep original post|Publish anyway)$",
                    re.IGNORECASE,
                )
                dismissed_count = 0
                for wait_sec in range(25):
                    page.wait_for_timeout(1000)
                    # Kiểm tra xem Facebook có bật popup chặn sau khi bấm Đăng không (ví dụ: "Speak to people directly" -> "Not now")
                    try:
                        upsell_btn = page.locator("div[role='dialog'] [role='button']:visible").filter(
                            has_text=dismiss_regex
                        ).last
                        if upsell_btn.count() > 0:
                            btn_txt = (upsell_btn.inner_text() or "").strip()
                            self.log(sch_id, f"Phát hiện popup gợi ý của Facebook ('{btn_txt}'), tự động bỏ qua để hoàn tất đăng bài...")
                            try:
                                upsell_btn.click(timeout=5000)
                            except Exception:
                                upsell_btn.evaluate("node => node.click()")
                            dismissed_count += 1
                            page.wait_for_timeout(1500)
                    except Exception:
                        pass

                    if intercepted_url["url"]:
                        break
                    # Nếu dialog đã đóng và đã chờ ít nhất 4s thì không cần đợi hết 25s
                    if wait_sec >= 4:
                        try:
                            if dialog.count() == 0 or not dialog.is_visible():
                                break
                        except Exception:
                            break

                page.remove_listener("response", on_graphql_response)

                # Chờ dialog biến mất hoàn toàn (xác nhận bài viết đã đăng xong)
                dialog_closed = False
                try:
                    dialog.wait_for(state="hidden", timeout=45000)
                    dialog_closed = True
                    self.log(sch_id, "Khung dialog đã đóng. Bài viết đã được đăng lên Facebook!")
                except Exception as ex:
                    self.log(sch_id, f"Dialog chưa đóng sau 45s: {ex}", "WARN")

                if not dialog_closed and not intercepted_url["url"]:
                    debug_file = os.path.join(DEBUG_DIR, f"{sch_id}_dialog_stuck.png")
                    try:
                        page.screenshot(path=debug_file)
                    except Exception:
                        pass
                    raise RuntimeError(
                        f"Facebook chưa hoàn tất đăng bài (khung soạn bài không đóng sau khi bấm Đăng). Ảnh debug: {debug_file}"
                    )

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
                    elif target_type == "fanpage" and acting_page_id:
                        post_url = (
                            f"https://www.facebook.com/profile.php?id={acting_page_id}"
                            if acting_page_id.isdigit()
                            else f"https://www.facebook.com/{acting_page_id}"
                        )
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
            if profile_lock_acquired and profile_lock is not None:
                try:
                    profile_lock.release()
                except Exception:
                    pass
            with self._lock:
                self._active_schedules.discard(sch_id)
                if acc_key:
                    self._active_accounts.discard(acc_key)

    # ════════════════════════════════════════════════════════════════════
    # BACKGROUND SCHEDULER THREAD (Tự động đăng đa luồng song song khi đến giờ)
    # ════════════════════════════════════════════════════════════════════

    def _start_scheduler_if_enabled(self):
        if self._scheduler_thread and self._scheduler_thread.is_alive():
            return
        self._stop_event.clear()
        self._scheduler_thread = threading.Thread(target=self._scheduler_loop, daemon=True, name="AutoPublisherThread")
        self._scheduler_thread.start()
        logger.info("[Publisher] Đã khởi động luồng kiểm tra lịch tự động đăng bài (hỗ trợ đa luồng).")

    def _scheduler_loop(self):
        while not self._stop_event.is_set():
            try:
                if self.is_auto_publish_enabled():
                    self._check_and_publish_due_schedules()
            except Exception as e:
                logger.error(f"[Publisher] Lỗi vòng lặp scheduler: {e}")
            time.sleep(15)  # Kiểm tra mỗi 15 giây để bắt bài xếp hàng nhanh hơn

    def _run_scheduled_worker(self, sch_id: str):
        try:
            self.publish_schedule(sch_id, headless=True)
        except Exception as e:
            logger.error(f"[Publisher] Lỗi tự động đăng bài {sch_id}: {e}")

    def _check_and_publish_due_schedules(self):
        """Kiểm tra và chạy song song mỗi luồng nick/page tối đa 1 bài vừa đến giờ hẹn (xếp hàng lần lượt nếu trùng giờ)."""
        all_schedules = schedule_service.list()
        now_ts = time.time()
        # Khung dung sai tối đa 45 phút (2700s): đủ rộng để xử lý hết nhiều bài đặt trùng giờ
        # (ví dụ Page + nhiều Nhóm cùng 1 mốc giờ) mà vẫn không tự đăng dồn bài cũ từ hôm trước.
        MAX_OVERDUE_SECONDS = 45 * 60
        # Giãn cách an toàn giữa 2 lần tự đăng liên tiếp trên cùng 1 luồng nick/page (90 giây + ~35s chạy = ~2 phút/bài).
        MIN_ACCOUNT_COOLDOWN_SECONDS = 90

        # Tính mốc đăng thành công gần nhất theo từng luồng (account_id hoặc account_id + page_id)
        def _stream_key(sch_item: Dict[str, Any]) -> str:
            a_id = str(sch_item.get("account_id") or "")
            p_id = str(sch_item.get("target_page_id") or sch_item.get("post_as_page_id") or "").strip() if (
                sch_item.get("target_type") == "fanpage" or sch_item.get("post_as_page_id")
            ) else ""
            return f"{a_id}_pg_{p_id}" if p_id else a_id

        last_posted_by_acc: Dict[str, float] = {}
        for s in all_schedules:
            if s.get("status") == "posted" and s.get("posted_at"):
                s_key = _stream_key(s)
                ts_val = float(s.get("posted_at") or 0)
                if ts_val > last_posted_by_acc.get(s_key, 0):
                    last_posted_by_acc[s_key] = ts_val

        with self._lock:
            active_accs = set(self._active_accounts)
            active_count = len(self._active_schedules)

        available_slots = max(0, self._max_concurrent_streams - active_count)
        if available_slots <= 0:
            return

        # Gom bài đến giờ theo từng luồng (nick hoặc fanpage) đang rảnh
        earliest_by_acc: Dict[str, Any] = {}
        for s in all_schedules:
            if s.get("status") != "pending":
                continue
            acc_id = _stream_key(s)
            if not acc_id or acc_id in active_accs:
                continue

            sch_date = s.get("date", "")
            sch_time = s.get("time", "08:00")
            try:
                sch_struct = time.strptime(f"{sch_date} {sch_time}", "%Y-%m-%d %H:%M")
                sch_ts = time.mktime(sch_struct)
            except Exception:
                continue

            diff_sec = now_ts - sch_ts
            if diff_sec < 0:
                continue  # Chưa tới giờ
            if diff_sec > MAX_OVERDUE_SECONDS:
                continue  # Đã quá hạn > 45 phút -> bỏ qua để tránh đăng dồn hàng loạt

            last_ts = last_posted_by_acc.get(acc_id, 0)
            if last_ts and (now_ts - last_ts) < MIN_ACCOUNT_COOLDOWN_SECONDS:
                continue  # Luồng nick/page vừa đăng chưa đủ 90 giây -> chờ lượt kế tiếp

            if acc_id not in earliest_by_acc or sch_ts < earliest_by_acc[acc_id][0]:
                earliest_by_acc[acc_id] = (sch_ts, s)

        if not earliest_by_acc:
            return

        # Khởi chạy song song mỗi luồng nick 1 worker thread (hỗ trợ 2+ luồng chạy cùng lúc)
        ready_list = sorted(earliest_by_acc.values(), key=lambda pair: pair[0])[:available_slots]
        for _, next_due in ready_list:
            logger.info(f"[Publisher] Phát hiện bài đến giờ đăng tự động (luồng {next_due.get('account_id')}): {next_due['id']} ({next_due['date']} {next_due['time']})")
            worker = threading.Thread(
                target=self._run_scheduled_worker,
                args=(next_due["id"],),
                daemon=True,
                name=f"PublishWorker-{next_due['id']}",
            )
            worker.start()


publisher_service = PublisherService()
