import os
import re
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

    @classmethod
    def is_valid_url(cls, url: str) -> bool:
        if not url:
            return False
        cleaned = url.strip()
        return any(re.match(pattern, cleaned, re.IGNORECASE) for pattern in cls.FACEBOOK_PATTERNS)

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
        Main entry point for scraping Facebook video, reel, post, photo, or album.
        Dual engine:
        - Strategy 1 (yt-dlp): For explicit video/reel URLs (DASH merging + FFmpeg).
        - Strategy 2 (Playwright): Headless browser for posts, albums, photos, and groups (captures caption, author, media).
        """
        await self._emit_progress(progress_callback, 10, "Bắt đầu phân tích link Facebook...")
        url = self.resolve_url(raw_url)
        await self._emit_log(log_callback, f"Bắt đầu phân tích link: {url}")
        await self._emit_progress(progress_callback, 20, f"Đã giải mã URL: {url[:55]}...")

        result: Dict[str, Any] = {
            "id": f"fb_{uuid.uuid4().hex[:10]}",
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
            await self._emit_log(log_callback, f"Hoàn tất! Tổng cộng {len(result['media_files'])} file media đã được lưu.")
            await self._emit_progress(progress_callback, 100, f"Tải xuống hoàn tất ({len(result['media_files'])} tệp)!")

        return result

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


scraper_service = FacebookScraper()
