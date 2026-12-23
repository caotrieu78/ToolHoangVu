"""
Media Cleaner & Anti-Duplicate Service
Tự động xóa sạch toàn bộ metadata/EXIF/FBMD của Meta, đổi hoàn toàn MD5,
và biến đổi nhẹ pHash / fingerprint ảnh & video mà vẫn giữ nguyên chất lượng hiển thị.
"""
import os
import random
import shutil
import hashlib
import subprocess
from typing import Optional

from app.core.logger import logger


def get_file_md5(file_path: str) -> str:
    h = hashlib.md5()
    with open(file_path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def get_full_ffmpeg_path() -> Optional[str]:
    """Ưu tiên ffmpeg đầy đủ (libx264 + aac) từ imageio-ffmpeg hoặc hệ thống."""
    try:
        import imageio_ffmpeg
        exe = imageio_ffmpeg.get_ffmpeg_exe()
        if exe and os.path.exists(exe):
            return exe
    except Exception:
        pass

    sys_ff = shutil.which("ffmpeg")
    if sys_ff and os.path.exists(sys_ff):
        return sys_ff
    if os.path.exists("/opt/homebrew/bin/ffmpeg"):
        return "/opt/homebrew/bin/ffmpeg"
    return None


def clean_image(file_path: str) -> bool:
    """
    Làm sạch ảnh:
    - Xóa sạch 100% EXIF / IPTC / XMP / FBMD (Meta tracking tag)
    - Crop nhẹ viền 0.8%–1.8% rồi resize về kích thước chuẩn (lách pHash)
    - Chỉnh nhẹ sáng/tương phản/màu ±1.5% (mắt thường không nhận ra)
    - Re-encode mới hoàn toàn -> đổi 100% MD5
    """
    if not file_path or not os.path.exists(file_path):
        return False

    tmp_path = f"{file_path}.clean_tmp"
    try:
        from PIL import Image, ImageEnhance, ImageOps

        with Image.open(file_path) as raw_img:
            img = ImageOps.exif_transpose(raw_img)
            ext = os.path.splitext(file_path)[1].lower()

            # Chuyển sang buffer pixel mới hoàn toàn -> sạch 100% EXIF/FBMD/metadata
            if ext == ".png" and img.mode in ("RGBA", "LA", "P"):
                img = img.convert("RGBA")
            else:
                img = img.convert("RGB")

            w, h = img.size

            # 1. Crop nhẹ viền 0.8% - 1.8% (nếu ảnh đủ lớn) để đổi pHash/PhotoDNA
            if w >= 120 and h >= 120:
                crop_ratio = random.uniform(0.008, 0.018)
                dx = max(1, int(w * crop_ratio))
                dy = max(1, int(h * crop_ratio))
                # Chọn lệch nhẹ ngẫu nhiên giữa 4 cạnh
                left = random.randint(0, dx)
                top = random.randint(0, dy)
                right = w - (dx - left)
                bottom = h - (dy - top)
                if right - left >= 100 and bottom - top >= 100:
                    img = img.crop((left, top, right, bottom))
                    # Resize về kích thước gốc (hoặc chẵn) bằng Lanczos sắc nét
                    img = img.resize((w, h), Image.Resampling.LANCZOS)

            # 2. Chỉnh nhẹ độ sáng, tương phản, bão hòa ±1.5% (chỉ áp dụng trên RGB để giữ nguyên alpha nếu PNG)
            b_factor = random.uniform(0.985, 1.015)
            c_factor = random.uniform(0.985, 1.015)
            s_factor = random.uniform(0.985, 1.015)

            if img.mode == "RGBA":
                rgb = img.convert("RGB")
                alpha = img.getchannel("A")
                rgb = ImageEnhance.Brightness(rgb).enhance(b_factor)
                rgb = ImageEnhance.Contrast(rgb).enhance(c_factor)
                rgb = ImageEnhance.Color(rgb).enhance(s_factor)
                img = rgb.convert("RGBA")
                img.putalpha(alpha)
            else:
                img = ImageEnhance.Brightness(img).enhance(b_factor)
                img = ImageEnhance.Contrast(img).enhance(c_factor)
                img = ImageEnhance.Color(img).enhance(s_factor)

            # 3. Lưu lại hoàn toàn không gắn exif/info
            if ext == ".png":
                img.save(tmp_path, format="PNG", optimize=True)
            elif ext == ".webp":
                img.save(tmp_path, format="WEBP", quality=random.randint(90, 95), method=4)
            else:
                img.save(tmp_path, format="JPEG", quality=random.randint(91, 95), subsampling=0, optimize=True)

        if os.path.exists(tmp_path) and os.path.getsize(tmp_path) > 1000:
            os.replace(tmp_path, file_path)
            return True
    except Exception as e:
        logger.warning(f"[MediaCleaner] Lỗi làm sạch ảnh {file_path}: {e}")
    finally:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except Exception:
                pass
    return False


def clean_video(file_path: str) -> bool:
    """
    Làm sạch video MP4:
    - Xóa toàn bộ metadata/chapters/Meta tags (-map_metadata -1 -map_chapters -1)
    - Crop nhẹ viền 1%–1.8%, chỉnh nhẹ màu/sáng ±1.2%, tăng tốc nhẹ 1.01x–1.022x (cả hình & tiếng)
      -> đổi hoàn toàn MD5 + lách Video/Audio Fingerprint mà xem gần như y nguyên bản gốc.
    - Chuẩn H.264 yuv420p + AAC + faststart tối ưu đăng Facebook/Reels.
    """
    if not file_path or not os.path.exists(file_path):
        return False

    ffmpeg_exe = get_full_ffmpeg_path()
    if not ffmpeg_exe:
        logger.warning("[MediaCleaner] Không tìm thấy ffmpeg đầy đủ để làm sạch video.")
        return False

    tmp_path = f"{file_path}.clean_tmp.mp4"
    try:
        crop_r = random.uniform(0.010, 0.018)
        scale_keep = 1.0 - 2.0 * crop_r
        brightness = random.uniform(-0.012, 0.012)
        contrast = random.uniform(0.988, 1.012)
        saturation = random.uniform(0.988, 1.012)
        speed = random.uniform(1.010, 1.022)
        pts_factor = 1.0 / speed

        vf = (
            f"crop=iw*{scale_keep:.4f}:ih*{scale_keep:.4f},"
            f"scale=trunc(iw/2)*2:trunc(ih/2)*2,"
            f"eq=brightness={brightness:.4f}:contrast={contrast:.4f}:saturation={saturation:.4f},"
            f"setpts={pts_factor:.5f}*PTS"
        )
        af = f"atempo={speed:.4f}"

        creation_flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)

        # Thử encode kèm âm thanh trước
        cmd = [
            ffmpeg_exe, "-y", "-hide_banner", "-loglevel", "error",
            "-i", file_path,
            "-map", "0:v:0", "-map", "0:a:0?",
            "-map_metadata", "-1", "-map_chapters", "-1",
            "-vf", vf,
            "-af", af,
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "128k",
            "-movflags", "+faststart",
            tmp_path,
        ]
        res = subprocess.run(cmd, capture_output=True, timeout=180, creationflags=creation_flags)

        # Nếu lỗi (thường do video không có track âm thanh khi dùng -af), thử lại bỏ âm thanh
        if res.returncode != 0 or not os.path.exists(tmp_path) or os.path.getsize(tmp_path) < 10000:
            cmd_no_audio = [
                ffmpeg_exe, "-y", "-hide_banner", "-loglevel", "error",
                "-i", file_path,
                "-map", "0:v:0",
                "-map_metadata", "-1", "-map_chapters", "-1",
                "-vf", vf,
                "-an",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p",
                "-movflags", "+faststart",
                tmp_path,
            ]
            res = subprocess.run(cmd_no_audio, capture_output=True, timeout=180, creationflags=creation_flags)

        # Fallback cuối cùng: remux xóa metadata + đổi MD5 siêu nhanh
        if res.returncode != 0 or not os.path.exists(tmp_path) or os.path.getsize(tmp_path) < 10000:
            cmd_remux = [
                ffmpeg_exe, "-y", "-hide_banner", "-loglevel", "error",
                "-i", file_path,
                "-map_metadata", "-1", "-map_chapters", "-1",
                "-c", "copy",
                "-movflags", "+faststart",
                tmp_path,
            ]
            res = subprocess.run(cmd_remux, capture_output=True, timeout=60, creationflags=creation_flags)

        if res.returncode == 0 and os.path.exists(tmp_path) and os.path.getsize(tmp_path) > 10000:
            os.replace(tmp_path, file_path)
            return True
        else:
            err_txt = (res.stderr or b"").decode("utf-8", errors="ignore")[:200]
            logger.warning(f"[MediaCleaner] ffmpeg không thể xử lý video {file_path}: {err_txt}")
    except Exception as e:
        logger.warning(f"[MediaCleaner] Lỗi làm sạch video {file_path}: {e}")
    finally:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except Exception:
                pass
    return False
