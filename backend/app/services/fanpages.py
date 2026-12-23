import os
import re
import json
import uuid
import time
import threading
from typing import List, Dict, Any, Optional
from playwright.sync_api import sync_playwright

from app.core.config import DATA_DIR, USER_AGENT_DESKTOP
from app.core.logger import logger
from app.services.account import account_service

FANPAGES_FILE = os.path.join(DATA_DIR, "fanpages.json")


def parse_page_identifier(raw_input: str) -> str:
    """Trích xuất Page ID hoặc username từ link Fanpage Facebook hoặc ID thuần."""
    s = (raw_input or "").strip()
    if not s:
        return ""
    # profile.php?id=6155...
    m_id = re.search(r"[?&]id=(\d+)", s)
    if m_id:
        return m_id.group(1)
    # /pages/Page-Name/123456789
    m_pages = re.search(r"facebook\.com/pages/[^/?#]+/(\d+)", s, re.IGNORECASE)
    if m_pages:
        return m_pages.group(1)
    # /p/Page-Name-100083.../
    m_p = re.search(r"facebook\.com/p/[^/?#]*?(\d{8,})", s, re.IGNORECASE)
    if m_p:
        return m_p.group(1)
    # https://www.facebook.com/username or /123456789
    m_slug = re.search(r"facebook\.com/([^/?#]+)", s, re.IGNORECASE)
    if m_slug:
        slug = m_slug.group(1).strip("/")
        if slug.lower() not in ("profile.php", "pages", "groups", "watch", "reel", "share"):
            return slug
    return s.strip("/ ")


def build_page_url(page_id: str) -> str:
    pid = (page_id or "").strip()
    if pid.isdigit():
        return f"https://www.facebook.com/profile.php?id={pid}"
    return f"https://www.facebook.com/{pid}"


def _parse_cookie_str(raw: str) -> List[Dict[str, str]]:
    out = []
    if not raw or not raw.strip():
        return out
    for part in raw.split(";"):
        if "=" in part:
            k, v = part.strip().split("=", 1)
            k = k.strip()
            v = v.strip()
            if k and v and k.lower() != "i_user":
                out.append({
                    "name": k,
                    "value": v,
                    "domain": ".facebook.com",
                    "path": "/",
                })
    return out


class FanpageService:
    """Quản lý danh sách Fanpage nằm trong từng nick Facebook."""

    def __init__(self):
        self._lock = threading.Lock()
        if not os.path.exists(FANPAGES_FILE):
            self._save([])

    def _load(self) -> List[Dict[str, Any]]:
        try:
            if os.path.exists(FANPAGES_FILE):
                with open(FANPAGES_FILE, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    return data if isinstance(data, list) else []
        except Exception as e:
            logger.error(f"Error loading {FANPAGES_FILE}: {e}")
        return []

    def _save(self, data: List[Dict[str, Any]]):
        tmp = f"{FANPAGES_FILE}.tmp"
        try:
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
            os.replace(tmp, FANPAGES_FILE)
        except Exception as e:
            logger.error(f"Error saving {FANPAGES_FILE}: {e}")
            if os.path.exists(tmp):
                os.remove(tmp)

    def list(
        self,
        account_id: Optional[str] = None,
        account_uid: Optional[str] = None,
        search: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        items = self._load()
        target_uid = (account_uid or "").strip()

        if account_id and not target_uid:
            acc = account_service.get(account_id)
            if acc and acc.get("uid"):
                target_uid = str(acc["uid"]).strip()

        if target_uid:
            items = [
                fp for fp in items
                if str(fp.get("account_uid") or "").strip() == target_uid
                or (account_id and fp.get("account_id") == account_id)
            ]
        elif account_id:
            items = [fp for fp in items if fp.get("account_id") == account_id]

        if search and search.strip():
            q = search.strip().lower()
            items = [
                fp for fp in items
                if q in (fp.get("name") or "").lower()
                or q in (fp.get("page_id") or "").lower()
                or q in (fp.get("account_name") or "").lower()
                or q in (fp.get("note") or "").lower()
            ]

        items.sort(key=lambda x: x.get("created_at", 0), reverse=True)
        return items

    def get(self, fp_id: str) -> Optional[Dict[str, Any]]:
        for fp in self._load():
            if fp.get("id") == fp_id or str(fp.get("page_id")) == str(fp_id):
                return fp
        return None

    def create(
        self,
        account_id: str,
        page_input: str,
        name: str = "",
        avatar: str = "",
        note: str = "",
    ) -> Dict[str, Any]:
        acc = account_service.get(account_id)
        if not acc:
            raise ValueError("Không tìm thấy tài khoản Facebook cha.")

        page_id = parse_page_identifier(page_input)
        if not page_id:
            raise ValueError("ID hoặc Link Fanpage không hợp lệ.")

        acc_uid = str(acc.get("uid") or "").strip()
        acc_name = acc.get("name") or f"FB {acc_uid}"
        clean_name = (name or "").strip() or f"Fanpage {page_id}"
        url = build_page_url(page_id)

        with self._lock:
            items = self._load()
            for existing in items:
                if (
                    str(existing.get("page_id")).lower() == page_id.lower()
                    and str(existing.get("account_uid") or "") == acc_uid
                ):
                    existing["name"] = clean_name
                    existing["url"] = url
                    existing["account_id"] = acc["id"]
                    existing["account_name"] = acc_name
                    if avatar:
                        existing["avatar"] = avatar
                    if note is not None:
                        existing["note"] = note.strip()
                    self._save(items)
                    return existing

            new_fp = {
                "id": f"pg_{uuid.uuid4().hex[:8]}",
                "account_id": acc["id"],
                "account_uid": acc_uid,
                "account_name": acc_name,
                "page_id": page_id,
                "name": clean_name,
                "url": url,
                "avatar": avatar or "",
                "note": (note or "").strip(),
                "created_at": int(time.time()),
            }
            items.append(new_fp)
            self._save(items)
            return new_fp

    def update(self, fp_id: str, patch: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        with self._lock:
            items = self._load()
            for fp in items:
                if fp["id"] == fp_id:
                    if patch.get("name") is not None:
                        fp["name"] = str(patch["name"]).strip() or fp["name"]
                    if patch.get("page_input"):
                        pid = parse_page_identifier(str(patch["page_input"]))
                        if pid:
                            fp["page_id"] = pid
                            fp["url"] = build_page_url(pid)
                    elif patch.get("page_id"):
                        pid = parse_page_identifier(str(patch["page_id"]))
                        if pid:
                            fp["page_id"] = pid
                            fp["url"] = build_page_url(pid)
                    if patch.get("account_id"):
                        acc = account_service.get(str(patch["account_id"]))
                        if acc:
                            fp["account_id"] = acc["id"]
                            fp["account_uid"] = str(acc.get("uid") or "")
                            fp["account_name"] = acc.get("name") or f"FB {acc.get('uid')}"
                    if patch.get("avatar") is not None:
                        fp["avatar"] = str(patch["avatar"]).strip()
                    if patch.get("note") is not None:
                        fp["note"] = str(patch["note"]).strip()
                    self._save(items)
                    return fp
            return None

    def delete(self, fp_id: str) -> bool:
        with self._lock:
            items = self._load()
            new_items = [fp for fp in items if fp["id"] != fp_id]
            if len(new_items) < len(items):
                self._save(new_items)
                return True
            return False

    def scan_from_account(self, account_id: str) -> Dict[str, Any]:
        """Tự động dùng cookie của nick Facebook để quét danh sách Fanpage nằm trong nick đó."""
        acc = account_service.get(account_id)
        if not acc:
            raise ValueError("Không tìm thấy tài khoản Facebook.")

        cookie_str = (acc.get("cookie") or "").strip()
        if not cookie_str:
            raise ValueError("Tài khoản chưa có Cookie Facebook để quét Fanpage.")

        cookies = _parse_cookie_str(cookie_str)
        if not cookies:
            raise ValueError("Cookie tài khoản không hợp lệ.")

        acc_uid = str(acc.get("uid") or "").strip()
        discovered: Dict[str, Dict[str, str]] = {}

        def _record_page(pid: str, name: str, avatar: str = ""):
            pid = str(pid or "").strip()
            name = str(name or "").strip()
            if not pid or not pid.isdigit() or len(pid) < 8:
                return
            if pid == acc_uid:
                return
            if not name or len(name) > 120:
                return
            if pid not in discovered:
                discovered[pid] = {"page_id": pid, "name": name, "avatar": avatar or ""}
            else:
                if name and len(name) > len(discovered[pid]["name"]):
                    discovered[pid]["name"] = name
                if avatar and not discovered[pid]["avatar"]:
                    discovered[pid]["avatar"] = avatar

        def _walk_json(obj: Any):
            if isinstance(obj, list):
                for it in obj:
                    _walk_json(it)
                return
            if not isinstance(obj, dict):
                return

            typename = obj.get("__typename") or ""
            # Facebook Profile Switcher & Pages GraphQL nodes
            if typename in ("User", "Page", "AdditionalProfile", "DelegatePage", "ProfilePlus"):
                pid = obj.get("id") or obj.get("profile_id") or obj.get("delegate_page_id")
                name = obj.get("name") or obj.get("profile_name")
                is_page_like = (
                    typename in ("Page", "AdditionalProfile", "DelegatePage", "ProfilePlus")
                    or obj.get("is_profile_plus") is True
                    or obj.get("profile_switcher_eligible") is True
                    or obj.get("delegate_page") is not None
                )
                if is_page_like and pid and name:
                    av = ""
                    pp = obj.get("profile_picture") or obj.get("profile_pic") or obj.get("avatar")
                    if isinstance(pp, dict):
                        av = pp.get("uri") or pp.get("url") or ""
                    elif isinstance(pp, str):
                        av = pp
                    _record_page(str(pid), str(name), av)

            # Nested delegate_page object
            if isinstance(obj.get("delegate_page"), dict):
                dp = obj["delegate_page"]
                dp_id = dp.get("id") or obj.get("id")
                dp_name = dp.get("name") or obj.get("name")
                if dp_id and dp_name:
                    _record_page(str(dp_id), str(dp_name))

            for v in obj.values():
                _walk_json(v)

        proxy_opt = None
        raw_proxy = (acc.get("proxy") or "").strip()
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

        try:
            with sync_playwright() as p:
                browser = p.chromium.launch(
                    headless=True,
                    args=["--disable-notifications", "--disable-gpu", "--no-sandbox"],
                    proxy=proxy_opt,
                )
                context = browser.new_context(
                    user_agent=USER_AGENT_DESKTOP,
                    viewport={"width": 1280, "height": 900},
                    locale="vi-VN",
                )
                context.add_cookies(cookies)
                page = context.new_page()

                def on_resp(resp):
                    if "graphql" in resp.url:
                        try:
                            txt = resp.text()
                            for line in txt.splitlines():
                                line = line.strip()
                                if line.startswith("{") and (
                                    "additional_profile" in line.lower()
                                    or "profile_plus" in line.lower()
                                    or "delegate_page" in line.lower()
                                    or "profile_switcher" in line.lower()
                                    or "your_pages" in line.lower()
                                    or "managed_pages" in line.lower()
                                ):
                                    try:
                                        _walk_json(json.loads(line))
                                    except Exception:
                                        pass
                        except Exception:
                            pass

                page.on("response", on_resp)

                # 1. Mở trang chủ và mở menu chuyển trang cá nhân (Profile Switcher)
                page.goto("https://www.facebook.com/", wait_until="domcontentloaded", timeout=40000)
                page.wait_for_timeout(2500)

                try:
                    acc_btn = page.locator(
                        "div[aria-label='Trang cá nhân của bạn'], "
                        "div[aria-label='Your profile'], "
                        "div[aria-label='Tài khoản'], "
                        "div[aria-label='Account']"
                    ).first
                    if acc_btn.count() > 0:
                        acc_btn.click(timeout=3000)
                        page.wait_for_timeout(1800)
                        see_all = page.locator(
                            "div[role='button']:has-text('Xem tất cả trang cá nhân'), "
                            "div[role='button']:has-text('See all profiles')"
                        ).first
                        if see_all.count() > 0:
                            see_all.click(timeout=2500)
                            page.wait_for_timeout(2000)
                except Exception as e:
                    logger.debug(f"[FanpageScan] Profile switcher click skipped: {e}")

                # 2. Mở trang danh sách Trang bạn quản lý
                try:
                    page.goto("https://www.facebook.com/pages/?category=your_pages", wait_until="domcontentloaded", timeout=35000)
                    page.wait_for_timeout(3000)

                    # Quét thêm từ DOM trên trang your_pages
                    dom_pages = page.evaluate("""() => {
                        const out = [];
                        const links = Array.from(document.querySelectorAll('a[href]'));
                        for (const a of links) {
                            const href = a.getAttribute('href') || '';
                            const txt = (a.innerText || '').trim().split('\\n')[0].trim();
                            if (!txt || txt.length < 2 || txt.length > 100) continue;
                            const mId = href.match(/[?&]id=(\\d{8,})/);
                            const mPages = href.match(/\\/pages\\/[^/?#]+\\/(\\d{8,})/);
                            const pid = mId ? mId[1] : (mPages ? mPages[1] : null);
                            if (pid) {
                                const img = a.querySelector('img') || a.closest('[role="listitem"], [role="article"], div')?.querySelector('img');
                                out.push({ page_id: pid, name: txt, avatar: img ? (img.src || '') : '' });
                            }
                        }
                        return out;
                    }""")
                    for dp in dom_pages or []:
                        _record_page(dp.get("page_id", ""), dp.get("name", ""), dp.get("avatar", ""))
                except Exception as e:
                    logger.warning(f"[FanpageScan] your_pages navigation warning: {e}")

                browser.close()
        except Exception as e:
            logger.error(f"[FanpageScan] Error scanning fanpages for {account_id}: {e}", exc_info=True)
            raise RuntimeError(f"Không thể quét Fanpage từ nick: {e}")

        saved_list = []
        for item in discovered.values():
            saved = self.create(
                account_id=acc["id"],
                page_input=item["page_id"],
                name=item["name"],
                avatar=item.get("avatar", ""),
            )
            saved_list.append(saved)

        return {
            "found": len(saved_list),
            "fanpages": saved_list,
            "message": (
                f"Đã quét và lưu thành công {len(saved_list)} Fanpage từ nick {acc.get('name')}!"
                if saved_list
                else f"Không tìm thấy Fanpage nào tự động trong nick {acc.get('name')}. Bạn có thể bấm '+ Thêm Fanpage' để nhập ID/Link thủ công."
            ),
        }


fanpage_service = FanpageService()
