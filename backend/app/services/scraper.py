import os
import re
import json
import html as html_lib
import uuid
import time
import shutil
import asyncio
import requests
from urllib.parse import urlparse
from typing import Dict, Any, List, Optional
import yt_dlp
from playwright.async_api import async_playwright

from app.core.config import VIDEOS_DIR, IMAGES_DIR, USER_AGENT_DESKTOP
from app.core.logger import logger
from app.services.media_cleaner import clean_image, clean_video, get_full_ffmpeg_path


class URLValidator:
    """Validator & normalizer inspired by sh13y/Facebook-Video-Download-API"""
    
    FACEBOOK_PATTERNS = [
        r'https?://(?:www\.|web\.|m\.)?facebook\.com/watch/?\?v=\d+',
        r'https?://(?:www\.|web\.|m\.)?facebook\.com/.*?/videos/\d+',
        r'https?://(?:www\.|web\.|m\.)?facebook\.com/video\.php\?v=\d+',
        r'https?://fb\.watch/[a-zA-Z0-9_-]+/?',
        r'https?://(?:www\.|web\.|m\.)?facebook\.com/reel/\d+',
        r'https?://(?:www\.|web\.|m\.)?facebook\.com/share/[a-zA-Z0-9_/-]+/?',
        r'https?://(?:www\.|web\.|m\.)?facebook\.com/groups/\d+/permalink/\d+/?',
        r'https?://(?:www\.|web\.|m\.)?facebook\.com/groups/[^/]+/posts/\d+/?',
        r'https?://(?:www\.|web\.|m\.)?facebook\.com/.+/posts/\d+/?',
        r'https?://(?:www\.|web\.|m\.)?facebook\.com/.*',
    ]

    THREADS_PATTERNS = [
        r'https?://(?:www\.)?threads\.(?:net|com)/share/[a-zA-Z0-9_-]+/?',
        r'https?://(?:www\.)?threads\.(?:net|com)/@[^/]+/post/[a-zA-Z0-9_-]+/?',
        r'https?://(?:www\.)?threads\.(?:net|com)/t/[a-zA-Z0-9_-]+/?',
        r'https?://(?:www\.)?threads\.(?:net|com)/.*',
    ]

    @classmethod
    def is_threads_url(cls, url: str) -> bool:
        if not url:
            return False
        cleaned = url.strip()
        return any(re.match(pattern, cleaned, re.IGNORECASE) for pattern in cls.THREADS_PATTERNS)

    @classmethod
    def is_valid_url(cls, url: str) -> bool:
        if not url:
            return False
        cleaned = url.strip()
        return (
            any(re.match(pattern, cleaned, re.IGNORECASE) for pattern in cls.FACEBOOK_PATTERNS)
            or any(re.match(pattern, cleaned, re.IGNORECASE) for pattern in cls.THREADS_PATTERNS)
        )

    @classmethod
    def normalize_url(cls, url: str) -> str:
        """Strip trailing dots, commas, slashes, whitespace and tracking parameters"""
        cleaned = url.strip()
        # Clean trailing punctuation, dots, commas, slashes from copy-paste
        cleaned = re.sub(r'[\s.,/;]+$', '', cleaned)
        if not cleaned.startswith("http"):
            cleaned = "https://" + cleaned

        if 'facebook.com' in cleaned or 'fb.watch' in cleaned:
            # Remove tracking parameters
            cleaned = re.sub(r'[&?](fbclid|ref|source|__tn__|__cft__|hash)=[^&]*', '', cleaned)
            cleaned = re.sub(r'[&?]$', '', cleaned)
            cleaned = cleaned.replace('https://facebook.com', 'https://www.facebook.com')
            cleaned = cleaned.replace('http://facebook.com', 'https://www.facebook.com')
            cleaned = cleaned.replace('web.facebook.com', 'www.facebook.com')
            cleaned = cleaned.replace('m.facebook.com', 'www.facebook.com')
        elif 'threads.com' in cleaned or 'threads.net' in cleaned:
            cleaned = re.sub(r'[&?](xmt|slof|igshid|fbclid)=[^&]*', '', cleaned)
            cleaned = re.sub(r'[&?]$', '', cleaned)
            cleaned = cleaned.replace('https://threads.com', 'https://www.threads.com')
            cleaned = cleaned.replace('http://threads.com', 'https://www.threads.com')
            cleaned = cleaned.replace('https://threads.net', 'https://www.threads.net')
            cleaned = cleaned.replace('http://threads.net', 'https://www.threads.net')

        return cleaned


class FacebookScraper:
    def __init__(self, cookies: str = ""):
        self.cookies = cookies.strip()

    def set_cookies(self, cookies: str):
        self.cookies = cookies.strip()

    def resolve_url(self, raw_url: str) -> str:
        """Resolve short/share URLs (fb.watch, share/p, share/r, share/v) to canonical direct URL"""
        url = URLValidator.normalize_url(raw_url)

        try:
            if any(k in url for k in ["fb.watch", "share/r", "share/p", "share/v"]):
                # Using GET with stream=True to accurately follow fb.watch and share redirects
                resp = requests.get(
                    url, 
                    allow_redirects=True, 
                    stream=True,
                    timeout=12, 
                    headers={"User-Agent": USER_AGENT_DESKTOP}
                )
                if resp.url and resp.url != url:
                    resolved = URLValidator.normalize_url(resp.url)
                    logger.info(f"Resolved short URL {url} -> {resolved}")
                    return resolved
        except Exception as e:
            logger.warning(f"Error resolving redirect for {url}: {e}")
        return url

    def parse_cookie_string(self, cookie_str: str) -> List[Dict[str, Any]]:
        cookies = []
        if not cookie_str:
            return cookies
        pairs = cookie_str.split(";")
        for p in pairs:
            if "=" in p:
                k, v = p.strip().split("=", 1)
                cookies.append({
                    "name": k.strip(),
                    "value": v.strip(),
                    "domain": ".facebook.com",
                    "path": "/"
                })
        return cookies

    async def _emit_log(self, callback, message: str):
        if callback:
            try:
                if asyncio.iscoroutinefunction(callback):
                    await callback(message)
                else:
                    callback(message)
            except Exception:
                pass

    async def _emit_progress(self, callback, percent: int, message: str):
        if callback:
            try:
                if asyncio.iscoroutinefunction(callback):
                    await callback(percent, message)
                else:
                    callback(percent, message)
            except Exception:
                pass

    def is_explicit_video_url(self, url: str) -> bool:
        u = url.lower()
        return any(k in u for k in ["/watch", "/reel/", "/videos/", "video.php", "fb.watch", "share/r", "share/v"])

    async def scrape(self, raw_url: str, log_callback=None, progress_callback=None) -> Dict[str, Any]:
        """
        Main entry point for scraping Facebook & Threads video, reel, post, photo, or album.
        """
        norm_raw = URLValidator.normalize_url(raw_url)
        if URLValidator.is_threads_url(norm_raw):
            return await self._scrape_threads(raw_url, log_callback=log_callback, progress_callback=progress_callback)

        await self._emit_progress(progress_callback, 10, "Bắt đầu phân tích link Facebook...")
        url = self.resolve_url(raw_url)
        await self._emit_log(log_callback, f"Bắt đầu phân tích link: {url}")
        await self._emit_progress(progress_callback, 20, f"Đã giải mã URL: {url[:55]}...")

        result: Dict[str, Any] = {
            "id": f"fb_{uuid.uuid4().hex[:10]}",
            "source": "facebook",
            "original_url": raw_url,
            "canonical_url": url,
            "title": "",
            "caption": "",
            "author": "Facebook Creator",
            "type": "post",
            "thumbnail": "",
            "media_files": [],
            "created_at": int(time.time()),
            "status": "success"
        }

        is_video_link = self.is_explicit_video_url(url)

        # Strategy 1: yt-dlp (Only for explicit video/reel URLs to avoid downloading random ads on photo posts)
        ytdlp_success = False
        if is_video_link:
            try:
                await self._emit_log(log_callback, "Link video: Thử trích xuất qua engine yt-dlp...")
                await self._emit_progress(progress_callback, 30, "Đang kết nối trích xuất video HD qua yt-dlp...")
                ytdlp_data = await self._scrape_with_ytdlp(url, result["id"], log_callback)
                if ytdlp_data and ytdlp_data.get("media_files"):
                    result.update(ytdlp_data)
                    ytdlp_success = True
                    await self._emit_log(log_callback, f"Đã tải thành công video ({len(result['media_files'])} file)!")
                    await self._emit_progress(progress_callback, 90, "Đã tải xong tệp video HD!")
            except Exception as e:
                logger.info(f"yt-dlp did not extract video: {e}")
                await self._emit_log(log_callback, "Chuyển sang bóc tách bài viết & hình ảnh bằng Playwright...")

        # Strategy 2: Playwright (Posts, albums, photos, group posts, and fallback for videos)
        if not ytdlp_success or not result.get("media_files"):
            await self._emit_log(log_callback, "Khởi chạy Playwright để bóc tách bài viết, hình ảnh và caption...")
            await self._emit_progress(progress_callback, 40, "Đang mở trình duyệt Playwright để bóc tách...")
            playwright_data = await self._scrape_with_playwright(url, result["id"], log_callback, progress_callback)
            if playwright_data:
                if playwright_data.get("caption") and not result.get("caption"):
                    result["caption"] = playwright_data["caption"]
                if playwright_data.get("author") and result.get("author") in ["Facebook Creator", "Facebook", ""]:
                    result["author"] = playwright_data["author"]
                if playwright_data.get("media_files"):
                    result["media_files"] = playwright_data["media_files"]
                if playwright_data.get("type"):
                    result["type"] = playwright_data["type"]
                if playwright_data.get("thumbnail") and not result.get("thumbnail"):
                    result["thumbnail"] = playwright_data["thumbnail"]

        if not result["caption"] and result.get("title"):
            result["caption"] = result["title"]
        if not result["caption"]:
            author = result.get("author") or ""
            if author and author not in ["Facebook Creator", "Facebook", "Chưa đặt tên", ""]:
                result["caption"] = f"Bài viết của {author}"
            else:
                result["caption"] = f"Bài viết Facebook ngày {time.strftime('%d/%m/%Y %H:%M')}"

        if not result["media_files"]:
            result["status"] = "warning_no_media"
            await self._emit_log(log_callback, "Đã lấy được nội dung nhưng bài viết không chứa video/ảnh công khai.")
            await self._emit_progress(progress_callback, 100, "Hoàn tất nhưng không có media công khai.")
        else:
            await self._clean_scraped_media(result, log_callback, progress_callback)
            await self._emit_log(log_callback, f"Hoàn tất! Tổng cộng {len(result['media_files'])} file media đã được làm sạch & lưu.")
            await self._emit_progress(progress_callback, 100, f"Tải xuống & làm sạch hoàn tất ({len(result['media_files'])} tệp)!")

        return result

    async def _clean_scraped_media(self, result: Dict[str, Any], log_callback=None, progress_callback=None):
        """Tự động xóa toàn bộ metadata/EXIF/FBMD, đổi MD5 và lách nhẹ pHash/fingerprint cho mọi ảnh & video vừa cào."""
        media_files = result.get("media_files") or []
        if not media_files:
            return

        total = len(media_files)
        await self._emit_log(log_callback, f"Đang xóa metadata, đổi MD5 & lách nhẹ fingerprint cho {total} file media...")
        cleaned_paths = set()
        cleaned_count = 0

        for idx, mf in enumerate(media_files, start=1):
            fname = mf.get("filename") or ""
            m_type = mf.get("type") or ""
            if not fname:
                continue
            abs_path = os.path.join(VIDEOS_DIR if m_type == "video" else IMAGES_DIR, fname)
            if not os.path.exists(abs_path):
                continue

            await self._emit_progress(
                progress_callback,
                min(99, 92 + int((idx / max(1, total)) * 7)),
                f"Đang xóa metadata & đổi MD5 ({idx}/{total})...",
            )
            if m_type == "video":
                ok = await asyncio.to_thread(clean_video, abs_path)
            else:
                ok = await asyncio.to_thread(clean_image, abs_path)

            if ok:
                cleaned_count += 1
                cleaned_paths.add(os.path.abspath(abs_path))
                try:
                    mf["size"] = os.path.getsize(abs_path)
                except Exception:
                    pass

        # Làm sạch thêm file thumbnail riêng (nếu là video có _thumb.jpg)
        thumb = result.get("thumbnail") or ""
        if thumb.startswith("/storage/images/"):
            t_path = os.path.join(IMAGES_DIR, os.path.basename(thumb))
            if os.path.exists(t_path) and os.path.abspath(t_path) not in cleaned_paths:
                await asyncio.to_thread(clean_image, t_path)

        result["media_cleaned"] = True
        await self._emit_log(log_callback, f"Đã làm sạch & đổi MD5 thành công {cleaned_count}/{total} file media!")

    async def _scrape_with_ytdlp(self, url: str, item_id: str, log_callback=None) -> Optional[Dict[str, Any]]:
        """yt-dlp engine with DASH merging and FFmpeg converter per sh13y specification"""
        loop = asyncio.get_event_loop()

        def _run_ytdlp(use_cookies: bool = False):
            outtmpl = os.path.join(VIDEOS_DIR, f"{item_id}_%(id)s.%(ext)s")
            ydl_opts = {
                'outtmpl': outtmpl,
                'format': 'best[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best',
                'merge_output_format': 'mp4',
                'postprocessors': [{
                    'key': 'FFmpegVideoConvertor',
                    'preferedformat': 'mp4',
                }],
                'retries': 5,
                'fragment_retries': 5,
                'no_check_certificate': True,
                'user_agent': USER_AGENT_DESKTOP,
                'quiet': True,
                'no_warnings': True,
                'noplaylist': True,
                'socket_timeout': 25,
            }

            ffmpeg_path = shutil.which("ffmpeg")
            if not ffmpeg_path and os.path.exists("/opt/homebrew/bin/ffmpeg"):
                ffmpeg_path = "/opt/homebrew/bin/ffmpeg"
            if not ffmpeg_path and os.name == "nt":
                import glob
                pw_base = os.path.join(os.environ.get("LOCALAPPDATA", ""), "ms-playwright")
                pw_ffmpegs = glob.glob(os.path.join(pw_base, "ffmpeg-*", "ffmpeg-win64.exe"))
                if pw_ffmpegs:
                    ffmpeg_path = pw_ffmpegs[-1]
            if ffmpeg_path and os.path.exists(ffmpeg_path):
                ydl_opts['ffmpeg_location'] = ffmpeg_path

            tmp_cookie_file = None
            if use_cookies and self.cookies and "2%3Aabc" not in self.cookies:
                try:
                    import tempfile
                    lines = ["# Netscape HTTP Cookie File"]
                    for pair in self.cookies.split(";"):
                        if "=" in pair:
                            k, v = pair.strip().split("=", 1)
                            lines.append(f".facebook.com\tTRUE\t/\tTRUE\t2147483647\t{k}\t{v}")
                    tmp = tempfile.NamedTemporaryFile("w", delete=False, suffix=".txt")
                    tmp.write("\n".join(lines))
                    tmp.close()
                    tmp_cookie_file = tmp.name
                    ydl_opts['cookiefile'] = tmp_cookie_file
                except Exception:
                    pass

            try:
                with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                    return ydl.extract_info(url, download=True)
            finally:
                if tmp_cookie_file and os.path.exists(tmp_cookie_file):
                    try:
                        os.remove(tmp_cookie_file)
                    except Exception:
                        pass

        info = None
        has_cookies = bool(self.cookies and "2%3Aabc" not in self.cookies)
        try:
            # First try without cookies (clean, fast, exactly as sh13y specification)
            info = await loop.run_in_executor(None, lambda: _run_ytdlp(False))
        except Exception as e:
            if has_cookies:
                logger.info(f"yt-dlp without cookies failed ({e}), trying with cookies...")
                try:
                    info = await loop.run_in_executor(None, lambda: _run_ytdlp(True))
                except Exception as e2:
                    logger.warning(f"yt-dlp with cookies failed: {e2}")
                    return None
            else:
                logger.warning(f"yt-dlp extraction failed: {e}")
                return None

        if not info:
            return None

        caption = info.get("description") or info.get("title") or ""
        author = info.get("uploader") or info.get("channel") or "Facebook Creator"
        thumb_url = info.get("thumbnail") or ""

        media_files = []
        for fname in os.listdir(VIDEOS_DIR):
            if fname.startswith(item_id) and not fname.endswith(('.part', '.ytdl', '.tmp')):
                fpath = os.path.join(VIDEOS_DIR, fname)
                if os.path.isfile(fpath):
                    fsize = os.path.getsize(fpath)
                    media_files.append({
                        "type": "video",
                        "filename": fname,
                        "path": f"/storage/videos/{fname}",
                        "url": f"/api/media/videos/{fname}",
                        "size": fsize
                    })

        local_thumb = ""
        if thumb_url and thumb_url.startswith("http"):
            thumb_fname = f"{item_id}_thumb.jpg"
            thumb_path = os.path.join(IMAGES_DIR, thumb_fname)
            try:
                r = requests.get(thumb_url, timeout=10, headers={"User-Agent": USER_AGENT_DESKTOP})
                if r.status_code == 200:
                    with open(thumb_path, "wb") as f:
                        f.write(r.content)
                    local_thumb = f"/storage/images/{thumb_fname}"
            except Exception:
                pass

        is_reel = "reel" in url.lower()
        return {
            "title": (info.get("title") or "")[:150],
            "caption": caption.strip(),
            "author": author.strip(),
            "type": "reel" if is_reel else "video",
            "thumbnail": local_thumb or (media_files[0]["url"] if media_files else ""),
            "media_files": media_files
        }

    async def _scrape_with_playwright(self, url: str, item_id: str, log_callback=None, progress_callback=None) -> Dict[str, Any]:
        """Playwright engine for posts with photo albums, single photos, or long captions"""
        media_files = []
        caption = ""
        author = "Facebook Creator"
        post_type = "post"
        local_thumb = ""

        async with async_playwright() as p:
            browser = await p.chromium.launch(
                headless=True,
                args=["--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage"]
            )
            context = await browser.new_context(
                user_agent=USER_AGENT_DESKTOP,
                viewport={"width": 1280, "height": 900},
                locale="vi-VN"
            )

            if self.cookies and "2%3Aabc" not in self.cookies:
                cookie_objs = self.parse_cookie_string(self.cookies)
                if cookie_objs:
                    try:
                        await context.add_cookies(cookie_objs)
                    except Exception as e:
                        logger.warning(f"Could not add cookies: {e}")

            page = await context.new_page()

            captured_videos: List[str] = []
            page.on("request", lambda req: (
                captured_videos.append(req.url) 
                if (("fbcdn.net" in req.url or "cdninstagram.com" in req.url) 
                    and ".mp4" in req.url 
                    and not "_n.mp4" in req.url 
                    and req.url not in captured_videos) 
                else None
            ))

            try:
                await self._emit_log(log_callback, "Đang mở trang bài viết...")
                await self._emit_progress(progress_callback, 45, "Đang mở trang bài viết Facebook...")
                await page.goto(url, wait_until="domcontentloaded", timeout=30000)
                await page.wait_for_timeout(2000)

                # Auto dismiss any login modal in Guest mode
                try:
                    close_btn = page.locator('div[aria-label="Đóng"], div[aria-label="Close"], [aria-label="Đóng"]').first
                    if await close_btn.count() > 0:
                        await close_btn.click(timeout=1200)
                        await page.wait_for_timeout(300)
                except Exception:
                    pass

                await self._emit_progress(progress_callback, 60, "Đang phân tích caption & bóc tách media...")

                # Expand "Xem thêm" / "See more" to uncover full caption
                try:
                    for s in ['div[role="button"]:has-text("Xem thêm")', 'div[role="button"]:has-text("See more")', 'span:has-text("Xem thêm")']:
                        btns = await page.query_selector_all(s)
                        for b in btns:
                            try:
                                await b.click(timeout=800)
                                await page.wait_for_timeout(200)
                            except Exception:
                                pass
                except Exception:
                    pass

                # Robust evaluation: Container scoped to post (modal or main article), Author, Caption, Images & Videos
                post_data_eval = await page.evaluate("""() => {
                    // 1. Locate Container
                    // When logged in, Facebook displays clicked single posts in a modal dialog with role="dialog"
                    let container = null;
                    const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
                    for (const d of dialogs) {
                        const aria = (d.getAttribute('aria-label') || '').toLowerCase();
                        if (aria.includes('thông báo') || aria.includes('tin nhắn') || aria.includes('xem thêm trên facebook') || aria.includes('chỉnh sửa')) continue;
                        if (d.querySelector('div[data-ad-preview="message"], div[data-ad-comet-preview="message"], a[href*="/photo"], div.xu06os2, div[dir="auto"]')) {
                            container = d;
                            break;
                        }
                    }

                    if (!container) {
                        const articles = Array.from(document.querySelectorAll('[role="article"]'));
                        container = articles.find(a => {
                            const l = (a.getAttribute("aria-label") || "").toLowerCase();
                            return !l.includes("bình luận") && !l.includes("comment");
                        }) || document.querySelector('[role="main"]') || document.body;
                    }

                    const isComment = (el) => {
                        return !!el.closest('[role="article"][aria-label*="Bình luận" i], [aria-label*="Bình luận" i], ul[class*="comment" i], form');
                    };

                    // Action bar check
                    let actionBar = null;
                    const buttons = container.querySelectorAll('[role="button"], [role="toolbar"], div[aria-label*="Thích" i], div[aria-label*="Like" i]');
                    for (const b of buttons) {
                        const txt = (b.innerText || "").trim().toLowerCase();
                        const label = (b.getAttribute("aria-label") || "").toLowerCase();
                        if (txt === "thích" || txt === "like" || label === "thích" || label === "like" || txt.includes("tất cả cảm xúc")) {
                            actionBar = b.closest('[role="toolbar"]') || b.parentElement;
                            break;
                        }
                    }

                    const isAfterActionBar = (el) => {
                        if (!actionBar) return false;
                        try {
                            const pos = actionBar.compareDocumentPosition(el);
                            return !!(pos & Node.DOCUMENT_POSITION_FOLLOWING);
                        } catch (e) {
                            return false;
                        }
                    };

                    // 2. CAPTION
                    let postCaption = "";
                    const adPreview = container.querySelector('div[data-ad-preview="message"], div[data-ad-comet-preview="message"]');
                    if (adPreview && !isComment(adPreview) && !isAfterActionBar(adPreview)) {
                        postCaption = adPreview.innerText.trim();
                    }

                    if (!postCaption) {
                        const textDivs = Array.from(container.querySelectorAll('div[dir="auto"]'));
                        for (const td of textDivs) {
                            if (isComment(td) || isAfterActionBar(td)) continue;
                            const txt = (td.innerText || "").trim();
                            if (!txt || txt.length < 5) continue;
                            if (txt.includes("Thích") || txt.includes("Bình luận") || txt.includes("Chia sẻ") || txt.startsWith("Tham gia")) continue;
                            if (txt.includes("Tiêu đề do AI của Meta tạo")) continue;
                            if (txt.includes("Tất cả cảm xúc")) continue;
                            postCaption = txt;
                            break;
                        }
                    }

                    if (!postCaption) {
                        const ogDesc = document.querySelector('meta[property="og:description"]');
                        if (ogDesc && ogDesc.content) postCaption = ogDesc.content.trim();
                    }

                    // 3. AUTHOR
                    let postAuthor = "";
                    const heading = container.querySelector('h1, h2, h3, h4');
                    if (heading) {
                        const hTxt = (heading.innerText || '').trim();
                        if (hTxt.startsWith('Bài viết của ')) {
                            postAuthor = hTxt.replace('Bài viết của ', '').trim();
                        }
                    }

                    if (!postAuthor) {
                        const allXu = Array.from(container.querySelectorAll('div.xu06os2')).map(d => d.innerText.trim());
                        if (allXu.length > 1) {
                            const line0 = allXu[1].split('·')[0].split('\\n')[0].trim();
                            if (line0 && !line0.includes('Tham gia')) {
                                postAuthor = line0;
                            }
                        }
                        if (!postAuthor && allXu.length > 0) {
                            const line0 = allXu[0].split('·')[0].split('\\n')[0].trim();
                            if (line0 && !line0.includes('Tham gia')) {
                                postAuthor = line0;
                            }
                        }
                    }

                    if (!postAuthor) {
                        const authorLinks = Array.from(container.querySelectorAll('a[role="link"], strong'));
                        for (const al of authorLinks) {
                            if (isComment(al) || isAfterActionBar(al)) continue;
                            const t = (al.innerText || '').trim();
                            if (t && t.length > 2 && t.length < 40 && !t.includes('Tham gia') && !t.includes('CHÓ XẤU') && !t.includes('Thích') && !t.includes('Bình luận') && !t.includes('Đăng nhập')) {
                                postAuthor = t;
                                break;
                            }
                        }
                    }

                    if (postAuthor) {
                        postAuthor = postAuthor.replace(/^Bài viết của /i, '').replace(/·.*/, '').trim();
                    }

                    // 4. IMAGES
                    const postImgs = [];
                    const imgEls = Array.from(container.querySelectorAll('img'));
                    for (const img of imgEls) {
                        if (isComment(img) || isAfterActionBar(img)) continue;
                        const src = img.src || "";
                        if (!src || (!src.includes('fbcdn.net') && !src.includes('scontent'))) continue;
                        if (src.includes('/emoji.php')) continue;
                        const alt = (img.alt || "").toLowerCase();
                        if (alt.includes('avatar') || alt.includes('đại diện') || alt.includes('profile')) continue;
                        const w = img.naturalWidth || img.clientWidth || 0;
                        const h = img.naturalHeight || img.clientHeight || 0;
                        if (w > 0 && w < 180 && h > 0 && h < 180) continue;
                        if (!postImgs.includes(src)) postImgs.push(src);
                    }

                    if (postImgs.length === 0) {
                        const ogImg = document.querySelector('meta[property="og:image"]');
                        if (ogImg && ogImg.content && ogImg.content.startsWith('http')) {
                            postImgs.push(ogImg.content);
                        }
                    }

                    const hasVideo = !!container.querySelector('video');

                    return {
                        caption: postCaption,
                        author: postAuthor,
                        hasVideo: hasVideo,
                        images: postImgs
                    };
                }""")

                if post_data_eval:
                    if post_data_eval.get("caption"):
                        caption = post_data_eval["caption"]
                    if post_data_eval.get("author"):
                        author = post_data_eval["author"]

                has_video_in_post = post_data_eval.get("hasVideo", False) if post_data_eval else False

                # If post container really has video
                if has_video_in_post:
                    await self._emit_log(log_callback, "Phát hiện video trong bài viết, đang trích xuất video HD...")
                    try:
                        target_url = page.url or url
                        ytdlp_res = await self._scrape_with_ytdlp(target_url, item_id, log_callback)
                        if ytdlp_res and ytdlp_res.get("media_files"):
                            media_files.extend(ytdlp_res["media_files"])
                            post_type = "video"
                            if ytdlp_res.get("thumbnail") and not local_thumb:
                                local_thumb = ytdlp_res["thumbnail"]
                    except Exception as e:
                        logger.info(f"yt-dlp in post failed: {e}, fallback to stream capture")

                    if not media_files and captured_videos:
                        await self._emit_log(log_callback, f"Bắt được video network ({len(captured_videos)} luồng)...")
                        v_url = captured_videos[0]
                        v_fname = f"{item_id}_stream.mp4"
                        v_path = os.path.join(VIDEOS_DIR, v_fname)
                        
                        try:
                            r = requests.get(v_url, stream=True, timeout=30, headers={"User-Agent": USER_AGENT_DESKTOP})
                            if r.status_code == 200:
                                with open(v_path, "wb") as f:
                                    for chunk in r.iter_content(chunk_size=1024*1024):
                                        if chunk:
                                            f.write(chunk)
                                fsize = os.path.getsize(v_path)
                                if fsize > 100000:
                                    post_type = "video"
                                    media_files.append({
                                        "type": "video",
                                        "filename": v_fname,
                                        "path": f"/storage/videos/{v_fname}",
                                        "url": f"/api/media/videos/{v_fname}",
                                        "size": fsize
                                    })
                                else:
                                    if os.path.exists(v_path):
                                        os.remove(v_path)
                        except Exception as e:
                            logger.warning(f"Error downloading captured video: {e}")
                            if os.path.exists(v_path):
                                os.remove(v_path)

                # Collect high-resolution photos inside post container
                if not media_files:
                    image_urls = (post_data_eval.get("images") if post_data_eval else []) or []
                    if image_urls:
                        await self._emit_log(log_callback, f"Đang tải {len(image_urls)} ảnh chất lượng cao của bài viết...")
                        await self._emit_progress(progress_callback, 75, f"Đang tải {len(image_urls)} ảnh chất lượng cao...")

                    idx = 1
                    total_imgs = len(image_urls)
                    for img_url in image_urls[:20]:
                        try:
                            ext = "png" if ".png" in img_url else "webp" if ".webp" in img_url else "jpg"
                            img_fname = f"{item_id}_img_{idx}.{ext}"
                            img_path = os.path.join(IMAGES_DIR, img_fname)
                            
                            r = requests.get(img_url, timeout=15, headers={"User-Agent": USER_AGENT_DESKTOP})
                            if r.status_code == 200 and len(r.content) > 5000:
                                with open(img_path, "wb") as f:
                                    f.write(r.content)
                                fsize = os.path.getsize(img_path)
                                media_files.append({
                                    "type": "image",
                                    "filename": img_fname,
                                    "path": f"/storage/images/{img_fname}",
                                    "url": f"/api/media/images/{img_fname}",
                                    "size": fsize
                                })
                                if not local_thumb:
                                    local_thumb = f"/storage/images/{img_fname}"
                                
                                img_pct = min(95, int(75 + (idx / max(1, total_imgs)) * 20))
                                await self._emit_progress(progress_callback, img_pct, f"Đang tải ảnh chất lượng cao ({idx}/{total_imgs})...")
                                idx += 1
                        except Exception as e:
                            logger.warning(f"Error downloading image {img_url}: {e}")

                    if len(media_files) > 1:
                        post_type = "album"
                    elif len(media_files) == 1:
                        post_type = "photo"
                    else:
                        post_type = "text"

            except Exception as e:
                logger.error(f"Playwright error during scraping: {e}")
                await self._emit_log(log_callback, f"Lỗi trình duyệt: {str(e)[:100]}")
            finally:
                await context.close()
                await browser.close()

        return {
            "caption": caption.strip(),
            "author": author.strip(),
            "type": post_type,
            "thumbnail": local_thumb or (media_files[0]["url"] if media_files else ""),
            "media_files": media_files
        }

    # ════════════════════════════════════════════════════════════════════
    # THREADS SCRAPER (threads.com & threads.net — /share/, /@user/post/)
    # ════════════════════════════════════════════════════════════════════

    async def _scrape_threads(self, raw_url: str, log_callback=None, progress_callback=None) -> Dict[str, Any]:
        """Scrape bài viết Threads (ảnh, album, video, carousel hỗn hợp, caption, tác giả)."""
        item_id = f"th_{uuid.uuid4().hex[:10]}"
        norm_url = URLValidator.normalize_url(raw_url)
        await self._emit_progress(progress_callback, 10, "Bắt đầu phân tích link Threads...")
        await self._emit_log(log_callback, f"Đang tải trang Threads: {norm_url}")

        nav_headers = {
            "User-Agent": USER_AGENT_DESKTOP,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
            "Accept-Language": "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7",
            "Sec-Fetch-Dest": "document",
            "Sec-Fetch-Mode": "navigate",
            "Sec-Fetch-Site": "none",
            "Upgrade-Insecure-Requests": "1",
        }
        media_headers = {
            "User-Agent": USER_AGENT_DESKTOP,
            "Referer": "https://www.threads.com/",
        }

        def _fetch_html(target_u: str):
            r = requests.get(target_u, headers=nav_headers, allow_redirects=True, timeout=20)
            r.raise_for_status()
            return r.url, r.text

        final_url, page_html = await asyncio.to_thread(_fetch_html, norm_url)
        canonical_url = URLValidator.normalize_url(final_url)
        await self._emit_progress(progress_callback, 25, f"Đã giải mã link Threads: {canonical_url[:55]}...")
        await self._emit_log(log_callback, f"URL đích Threads: {canonical_url}")

        m_code = re.search(r"/(?:post|t)/([A-Za-z0-9_-]+)", canonical_url)
        target_code = m_code.group(1) if m_code else None

        def _find_by_code(obj: Any, code_val: str, out: List[Dict[str, Any]]):
            if isinstance(obj, dict):
                if obj.get("code") == code_val and any(
                    k in obj for k in ("caption", "image_versions2", "video_versions", "carousel_media", "user")
                ):
                    out.append(obj)
                for v in obj.values():
                    _find_by_code(v, code_val, out)
            elif isinstance(obj, list):
                for entry in obj:
                    _find_by_code(entry, code_val, out)

        post_obj: Optional[Dict[str, Any]] = None
        if target_code:
            scripts = re.findall(r'<script[^>]*type="application/json"[^>]*>(.*?)</script>', page_html, re.DOTALL)
            matches: List[Dict[str, Any]] = []
            for sc in scripts:
                if target_code in sc:
                    try:
                        _find_by_code(json.loads(sc), target_code, matches)
                    except Exception:
                        continue
            if matches:
                post_obj = max(matches, key=lambda d: len(d))

        author = "Threads Creator"
        caption = ""
        # List of tuples: (media_kind: 'video'|'image', media_url: str, thumb_url: str)
        media_targets: List[tuple] = []

        def _pick_best_image(img_v2: Any) -> str:
            cands = (img_v2 or {}).get("candidates") if isinstance(img_v2, dict) else None
            if not cands or not isinstance(cands, list):
                return ""
            best = max(
                [c for c in cands if isinstance(c, dict) and c.get("url")],
                key=lambda c: (int(c.get("width") or 0) * int(c.get("height") or 0)),
                default=None,
            )
            return best["url"] if best else ""

        def _pick_best_video(vid_versions: Any) -> str:
            if not vid_versions or not isinstance(vid_versions, list):
                return ""
            valid = [v for v in vid_versions if isinstance(v, dict) and v.get("url")]
            if not valid:
                return ""
            best = max(
                valid,
                key=lambda v: (int(v.get("width") or 0) * int(v.get("height") or 0)),
                default=valid[0],
            )
            return best["url"]

        if post_obj:
            user_obj = post_obj.get("user") or {}
            full_name = (user_obj.get("full_name") or "").strip()
            username = (user_obj.get("username") or "").strip()
            if full_name and username and full_name.lower() != username.lower():
                author = f"{full_name} (@{username})"
            elif full_name or username:
                author = full_name or f"@{username}"

            cap_field = post_obj.get("caption")
            if isinstance(cap_field, dict):
                caption = (cap_field.get("text") or "").strip()
            elif isinstance(cap_field, str):
                caption = cap_field.strip()

            carousel = post_obj.get("carousel_media") or []
            if isinstance(carousel, list) and len(carousel) > 0:
                for cm in carousel[:20]:
                    if not isinstance(cm, dict):
                        continue
                    v_url = _pick_best_video(cm.get("video_versions"))
                    i_url = _pick_best_image(cm.get("image_versions2"))
                    if v_url:
                        media_targets.append(("video", v_url, i_url))
                    elif i_url:
                        media_targets.append(("image", i_url, i_url))
            else:
                v_url = _pick_best_video(post_obj.get("video_versions"))
                i_url = _pick_best_image(post_obj.get("image_versions2"))
                if v_url:
                    media_targets.append(("video", v_url, i_url))
                elif i_url:
                    media_targets.append(("image", i_url, i_url))
        else:
            # Fallback meta og:* nếu Threads không nhúng JSON cho bài này
            await self._emit_log(log_callback, "Không tìm thấy JSON trực tiếp, dùng dự phòng từ thẻ meta Threads...")
            m_title = re.search(r'<meta[^>]+property="og:title"[^>]+content="([^"]*)"', page_html)
            m_desc = re.search(r'<meta[^>]+property="og:description"[^>]+content="([^"]*)"', page_html)
            m_img = re.search(r'<meta[^>]+property="og:image"[^>]+content="([^"]*)"', page_html)
            m_vid = re.search(r'<meta[^>]+property="og:video"[^>]+content="([^"]*)"', page_html)
            if m_title:
                raw_t = html_lib.unescape(m_title.group(1))
                author = re.sub(r"\s+on Threads\s*$", "", raw_t, flags=re.IGNORECASE).strip() or author
            if m_desc:
                caption = html_lib.unescape(m_desc.group(1)).strip()
            og_img = html_lib.unescape(m_img.group(1)) if m_img else ""
            og_vid = html_lib.unescape(m_vid.group(1)) if m_vid else ""
            if og_vid:
                media_targets.append(("video", og_vid, og_img))
            elif og_img:
                media_targets.append(("image", og_img, og_img))

        await self._emit_progress(progress_callback, 40, f"Tìm thấy {len(media_targets)} file media từ Threads...")
        await self._emit_log(log_callback, f"Tác giả: {author} | Media: {len(media_targets)} file")

        media_files: List[Dict[str, Any]] = []
        local_thumb = ""

        def _download_binary(m_url: str, dest_path: str, is_video: bool) -> int:
            r = requests.get(m_url, headers=media_headers, stream=is_video, timeout=45 if is_video else 20)
            r.raise_for_status()
            if is_video:
                with open(dest_path, "wb") as f:
                    for chunk in r.iter_content(chunk_size=1024 * 512):
                        if chunk:
                            f.write(chunk)
            else:
                with open(dest_path, "wb") as f:
                    f.write(r.content)
            return os.path.getsize(dest_path)

        total_m = len(media_targets)
        img_idx = 1
        vid_idx = 1
        for i, (m_kind, m_url, thumb_url) in enumerate(media_targets, start=1):
            try:
                if m_kind == "video":
                    v_fname = f"{item_id}_vid_{vid_idx}.mp4"
                    v_path = os.path.join(VIDEOS_DIR, v_fname)
                    fsize = await asyncio.to_thread(_download_binary, m_url, v_path, True)
                    if fsize > 10000:
                        media_files.append({
                            "type": "video",
                            "filename": v_fname,
                            "path": f"/storage/videos/{v_fname}",
                            "url": f"/api/media/videos/{v_fname}",
                            "size": fsize,
                        })
                        vid_idx += 1
                        # Lưu thumbnail cho video nếu chưa có
                        if not local_thumb and thumb_url:
                            try:
                                t_fname = f"{item_id}_thumb.jpg"
                                t_path = os.path.join(IMAGES_DIR, t_fname)
                                t_size = await asyncio.to_thread(_download_binary, thumb_url, t_path, False)
                                if t_size > 2000:
                                    local_thumb = f"/storage/images/{t_fname}"
                                elif os.path.exists(t_path):
                                    os.remove(t_path)
                            except Exception:
                                pass
                    else:
                        if os.path.exists(v_path):
                            os.remove(v_path)
                else:
                    ext = "png" if ".png" in m_url.lower() else "webp" if ".webp" in m_url.lower() else "jpg"
                    i_fname = f"{item_id}_img_{img_idx}.{ext}"
                    i_path = os.path.join(IMAGES_DIR, i_fname)
                    fsize = await asyncio.to_thread(_download_binary, m_url, i_path, False)
                    if fsize > 2000:
                        media_files.append({
                            "type": "image",
                            "filename": i_fname,
                            "path": f"/storage/images/{i_fname}",
                            "url": f"/api/media/images/{i_fname}",
                            "size": fsize,
                        })
                        if not local_thumb:
                            local_thumb = f"/storage/images/{i_fname}"
                        img_idx += 1
                    else:
                        if os.path.exists(i_path):
                            os.remove(i_path)

                pct = min(95, int(40 + (i / max(1, total_m)) * 55))
                await self._emit_progress(progress_callback, pct, f"Đang tải media Threads ({i}/{total_m})...")
            except Exception as dl_err:
                logger.warning(f"[ThreadsScraper] Lỗi tải media #{i} ({m_kind}): {dl_err}")
                await self._emit_log(log_callback, f"Cảnh báo lỗi tải media #{i}: {str(dl_err)[:80]}")

        if not media_files and not caption:
            raise RuntimeError("Không trích xuất được nội dung hoặc media từ link Threads này (bài có thể bị xóa hoặc riêng tư).")

        if len(media_files) == 1 and media_files[0]["type"] == "video":
            post_type = "video"
        elif len(media_files) > 1:
            post_type = "album"
        elif len(media_files) == 1:
            post_type = "photo"
        else:
            post_type = "text"

        title = (caption.splitlines()[0][:80] if caption else f"Threads của {author}")

        result: Dict[str, Any] = {
            "id": item_id,
            "source": "threads",
            "original_url": raw_url,
            "canonical_url": canonical_url,
            "title": title,
            "caption": caption,
            "author": author,
            "type": post_type,
            "thumbnail": local_thumb or (media_files[0]["url"] if media_files else ""),
            "media_files": media_files,
            "created_at": int(time.time()),
            "status": "success",
        }

        await self._clean_scraped_media(result, log_callback, progress_callback)
        await self._emit_progress(progress_callback, 100, "Hoàn tất cào & làm sạch bài Threads!")
        await self._emit_log(log_callback, f"Hoàn tất! Đã tải & đổi MD5 thành công {len(media_files)} file media từ Threads.")
        return result


scraper_service = FacebookScraper()
