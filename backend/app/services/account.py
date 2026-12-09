import os
import json
import uuid
import time
import re
import requests
from typing import List, Dict, Any, Optional

from app.core.config import DATA_DIR, USER_AGENT_DESKTOP
from app.core.logger import logger
from app.services.scraper import scraper_service
from app.services.vault import vault_service

ACCOUNTS_FILE = os.path.join(DATA_DIR, "accounts.json")

class AccountService:
    def __init__(self):
        self._ensure_file()
        self._sync_active_cookie()

    def _ensure_file(self):
        if not os.path.exists(ACCOUNTS_FILE):
            self._save_json([])

    def _load_json(self) -> List[Dict[str, Any]]:
        try:
            if os.path.exists(ACCOUNTS_FILE):
                with open(ACCOUNTS_FILE, "r", encoding="utf-8") as f:
                    return json.load(f)
        except Exception as e:
            logger.error(f"Error loading {ACCOUNTS_FILE}: {e}")
        return []

    def _save_json(self, data: List[Dict[str, Any]]):
        temp_file = f"{ACCOUNTS_FILE}.tmp"
        try:
            with open(temp_file, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
            os.replace(temp_file, ACCOUNTS_FILE)
        except Exception as e:
            logger.error(f"Error saving {ACCOUNTS_FILE}: {e}")
            if os.path.exists(temp_file):
                os.remove(temp_file)

    def _sync_active_cookie(self):
        # Batch scraping and video download strictly run in guest mode without personal cookies
        # to prevent Facebook rate limiting ("Bạn không thể tạo nhiều phiên").
        # Account cookies are only used when explicitly selected (e.g. for group scanning).
        pass

    def get_accounts(self) -> List[Dict[str, Any]]:
        accs = self._load_json()
        accs.sort(key=lambda a: a.get("created_at", 0))
        return accs

    def get(self, acc_id: str) -> Optional[Dict[str, Any]]:
        accounts = self._load_json()
        by_id = next((a for a in accounts if a.get("id") == acc_id), None)
        if by_id:
            return by_id
        return next((a for a in accounts if str(a.get("uid")) == str(acc_id)), None)

    def duplicate_account(self, acc_id: str) -> Optional[Dict[str, Any]]:
        accounts = self._load_json()
        source = next((a for a in accounts if a.get("id") == acc_id), None)
        if not source:
            return None

        raw_name = (source.get("name") or f"FB {source.get('uid', '')}").strip()
        base_name = re.sub(r"\s*\(Luồng\s+\d+\)\s*$", "", raw_name).strip() or raw_name
        existing_names = {a.get("name", "").strip() for a in accounts}

        stream_num = 2
        while f"{base_name} (Luồng {stream_num})" in existing_names:
            stream_num += 1
        new_name = f"{base_name} (Luồng {stream_num})"

        new_id = f"acc_{uuid.uuid4().hex[:8]}"
        new_acc = {
            "id": new_id,
            "uid": source.get("uid", ""),
            "name": new_name,
            "password": source.get("password", ""),
            "twoFa": source.get("twoFa", ""),
            "cookie": source.get("cookie", ""),
            "token": source.get("token", ""),
            "email": source.get("email", ""),
            "emailPassword": source.get("emailPassword", ""),
            "proxy": source.get("proxy", ""),
            "status": source.get("status", "Chưa kiểm tra"),
            "is_active": False,
            "is_duplicate": True,
            "cloned_from": source.get("id"),
            "profile_dir": new_id,
            "created_at": int(time.time()),
        }
        accounts.append(new_acc)
        self._save_json(accounts)
        return new_acc

    def create_account(
        self, 
        uid: str, 
        name: str = "", 
        cookie: str = "", 
        proxy: str = "",
        password: str = "",
        twoFa: str = "",
        token: str = "",
        email: str = "",
        emailPassword: str = ""
    ) -> Dict[str, Any]:
        accounts = self._load_json()
        
        # Extract UID from cookie if uid not provided
        clean_uid = uid.strip()
        if not clean_uid and "c_user=" in cookie:
            m = re.search(r'c_user=(\d+)', cookie)
            if m:
                clean_uid = m.group(1)
        if not clean_uid:
            clean_uid = f"fb_{uuid.uuid4().hex[:8]}"

        new_acc = {
            "id": f"acc_{uuid.uuid4().hex[:8]}",
            "uid": clean_uid,
            "name": name.strip() or f"FB {clean_uid}",
            "password": password.strip(),
            "twoFa": twoFa.strip(),
            "cookie": cookie.strip(),
            "token": token.strip(),
            "email": email.strip(),
            "emailPassword": emailPassword.strip(),
            "proxy": proxy.strip(),
            "status": "Chưa kiểm tra",
            "is_active": len(accounts) == 0,  # If first account, make it active
            "created_at": int(time.time())
        }
        accounts.append(new_acc)
        self._save_json(accounts)
        if new_acc["is_active"]:
            self._sync_active_cookie()
        return new_acc

    def update_account(self, acc_id: str, patch: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        accounts = self._load_json()
        target = None
        for a in accounts:
            if a["id"] == acc_id:
                for k, v in patch.items():
                    if v is not None:
                        a[k] = v
                target = a
                break
        if target:
            self._save_json(accounts)
            if patch.get("is_active"):
                self.set_active_account(acc_id)
        return target

    def delete_account(self, acc_id: str) -> bool:
        accounts = self._load_json()
        new_list = [a for a in accounts if a["id"] != acc_id]
        if len(new_list) < len(accounts):
            self._save_json(new_list)
            self._sync_active_cookie()
            return True
        return False

    def set_active_account(self, acc_id: str) -> bool:
        accounts = self._load_json()
        found = False
        for a in accounts:
            if a["id"] == acc_id:
                a["is_active"] = True
                scraper_service.set_cookies(a.get("cookie", ""))
                vault_service.update_settings({"fb_cookies": a.get("cookie", "")})
                found = True
            else:
                a["is_active"] = False
        if found:
            self._save_json(accounts)
        return found

    def check_live(self, acc_id: str) -> Dict[str, Any]:
        accounts = self._load_json()
        target = next((a for a in accounts if a["id"] == acc_id), None)
        if not target:
            return {"status": "error", "message": "Không tìm thấy tài khoản"}

        uid = target.get("uid", "").strip()
        cookie = target.get("cookie", "").strip()
        token = target.get("token", "").strip()
        proxy = target.get("proxy", "").strip()

        # Extract UID from cookie if uid is missing or placeholder
        if (not uid or uid.startswith("fb_")) and cookie:
            m = re.search(r'c_user=(\d+)', cookie)
            if m:
                uid = m.group(1)
                target["uid"] = uid

        if not uid:
            target["status"] = "Die"
            self._save_json(accounts)
            return {"status": "error", "is_live": False, "account_status": "Die", "message": "Không tìm thấy UID tài khoản"}

        proxies = None
        if proxy:
            proxies = {"http": f"http://{proxy}", "https": f"http://{proxy}"}

        # BeanTool Standard Check: https://graph.facebook.com/{uid}/picture?redirect=false
        is_live = False
        try:
            url = f"https://graph.facebook.com/{uid}/picture?redirect=false"
            resp = requests.get(url, proxies=proxies, timeout=10)
            if resp.status_code == 200:
                body = resp.json()
                data_obj = body.get("data")
                if isinstance(data_obj, dict) and "height" in data_obj:
                    is_live = True
        except Exception as e:
            logger.warning(f"Graph API check live failed for {uid}: {e}")

        # If token is present and LIVE, fetch name (BeanTool fetchNameFromToken)
        if is_live and token:
            try:
                name_url = f"https://graph.facebook.com/me?access_token={token}"
                n_resp = requests.get(name_url, proxies=proxies, timeout=8)
                if n_resp.status_code == 200:
                    n_body = n_resp.json()
                    if "name" in n_body:
                        target["name"] = n_body["name"]
            except Exception:
                pass

        acc_status = "Live" if is_live else "Die"
        target["status"] = acc_status
        self._save_json(accounts)

        return {
            "status": "success",
            "is_live": is_live,
            "account_status": acc_status,
            "message": "Tài khoản đang Live hoạt động tốt!" if is_live else "Tài khoản Die hoặc Checkpoint!"
        }

    def import_raw_accounts(self, raw_data: str, default_proxy: str = "") -> int:
        lines = [l.strip() for l in raw_data.strip().split("\n") if l.strip()]
        imported_count = 0
        accounts = self._load_json()

        for line in lines:
            parts = [p.strip() for p in line.split("|")]
            uid = ""
            cookie = ""
            name = ""
            proxy = default_proxy.strip()

            # Find cookie in parts (contains c_user)
            for p in parts:
                if "c_user=" in p:
                    cookie = p
                    break

            if not cookie and "c_user=" in line:
                # Line itself might be a raw cookie
                cookie = line

            # Determine UID
            if "c_user=" in cookie:
                m = re.search(r'c_user=(\d+)', cookie)
                if m:
                    uid = m.group(1)

            if not uid and len(parts) >= 1 and parts[0].isdigit():
                uid = parts[0]

            if not uid:
                uid = f"fb_{uuid.uuid4().hex[:8]}"

            name = f"FB {uid}"
            if len(parts) >= 2 and not parts[1].startswith("EAA") and "c_user" not in parts[1]:
                # Maybe name or note
                name = parts[1]

            if cookie:
                # Check if already exists by UID
                existing = next((a for a in accounts if a.get("uid") == uid), None)
                if existing:
                    existing["cookie"] = cookie
                    if proxy:
                        existing["proxy"] = proxy
                else:
                    new_acc = {
                        "id": f"acc_{uuid.uuid4().hex[:8]}",
                        "uid": uid,
                        "name": name,
                        "cookie": cookie,
                        "proxy": proxy,
                        "status": "Chưa kiểm tra",
                        "is_active": len(accounts) == 0,
                        "created_at": int(time.time())
                    }
                    accounts.append(new_acc)
                imported_count += 1

        self._save_json(accounts)
        self._sync_active_cookie()
        return imported_count

account_service = AccountService()
