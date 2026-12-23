#!/usr/bin/env python3
"""
ToolHoangVu - Script Cài Đặt Chuẩn Đa Nền Tảng (macOS & Windows & Linux)
Chạy:
  - macOS / Linux: python3 setup.py
  - Windows:       python setup.py
"""
import hashlib
import os
import platform
import shutil
import subprocess
import sys

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
VENV_DIR = os.path.join(ROOT_DIR, ".venv")
REQ_FILE = os.path.join(ROOT_DIR, "backend", "requirements.txt")
REQ_HASH_FILE = os.path.join(VENV_DIR, ".req_hash")
IS_WINDOWS = sys.platform == "win32"


def get_venv_python() -> str:
    if IS_WINDOWS:
        return os.path.join(VENV_DIR, "Scripts", "python.exe")
    return os.path.join(VENV_DIR, "bin", "python")


def file_md5(path: str) -> str:
    h = hashlib.md5()
    with open(path, "rb") as f:
        h.update(f.read())
    return h.hexdigest()


def run_step(cmd, cwd=ROOT_DIR, check=True):
    print(f"   $ {' '.join(cmd)}")
    res = subprocess.run(cmd, cwd=cwd)
    if check and res.returncode != 0:
        raise RuntimeError(f"Lệnh thất bại (exit code {res.returncode}): {' '.join(cmd)}")
    return res.returncode


def main():
    os_name = platform.system()
    arch = platform.machine()
    print("==========================================================")
    print("   TOOL HOÀNG VŨ - CÀI ĐẶT CHUẨN ĐA NỀN TẢNG")
    print(f"   Hệ điều hành: {os_name} ({arch}) | Python {sys.version.split()[0]}")
    print("==========================================================")

    # 1. Kiểm tra phiên bản Python
    if sys.version_info < (3, 9):
        print("❌ LỖI: Cần Python 3.9 trở lên (khuyên dùng 3.10 - 3.12).")
        sys.exit(1)

    # 2. Tạo thư mục dữ liệu & lưu trữ mặc định
    for rel in (
        os.path.join("backend", "data"),
        os.path.join("backend", "data", "profiles"),
        os.path.join("backend", "data", "debug_screenshots"),
        os.path.join("backend", "storage", "images"),
        os.path.join("backend", "storage", "videos"),
    ):
        os.makedirs(os.path.join(ROOT_DIR, rel), exist_ok=True)
    print("[1/5] Đã kiểm tra cấu trúc thư mục data & storage.")

    # 3. Tạo môi trường ảo .venv đúng theo hệ điều hành hiện tại
    venv_py = get_venv_python()
    if not os.path.exists(venv_py):
        if os.path.exists(VENV_DIR):
            print("⚠️  Phát hiện thư mục .venv không khớp hệ điều hành, đang tạo lại...")
            shutil.rmtree(VENV_DIR, ignore_errors=True)
        print("[2/5] Đang tạo môi trường ảo Python (.venv)...")
        run_step([sys.executable, "-m", "venv", VENV_DIR])
    else:
        print("[2/5] Môi trường ảo .venv đã sẵn sàng.")

    # 4. Cài đặt / cập nhật toàn bộ thư viện Python từ backend/requirements.txt
    print("[3/5] Đang cài đặt / đồng bộ thư viện Python (FastAPI, Playwright, yt-dlp, Pillow, FFmpeg)...")
    run_step([venv_py, "-m", "pip", "install", "--upgrade", "pip"], check=False)
    run_step([venv_py, "-m", "pip", "install", "-r", REQ_FILE])

    # Lưu hash của requirements.txt để start.bat / start.sh tự biết khi nào cần cập nhật sau git pull
    try:
        with open(REQ_HASH_FILE, "w", encoding="utf-8") as f:
            f.write(file_md5(REQ_FILE))
    except Exception:
        pass

    # 5. Cài đặt trình duyệt Playwright Chromium
    print("[4/5] Đang kiểm tra & cài đặt trình duyệt Playwright Chromium...")
    run_step([venv_py, "-m", "playwright", "install", "chromium"])

    # 6. Kiểm tra thư viện quan trọng + Frontend dist
    print("[5/5] Đang kiểm tra toàn bộ thành phần hệ thống...")
    verify_code = (
        "import fastapi, uvicorn, playwright, yt_dlp, PIL, imageio_ffmpeg; "
        "print('   ✓ FastAPI, Uvicorn, Playwright, yt-dlp, Pillow, FFmpeg:', imageio_ffmpeg.get_ffmpeg_exe())"
    )
    run_step([venv_py, "-c", verify_code])

    frontend_dist = os.path.join(ROOT_DIR, "frontend", "dist", "index.html")
    if not os.path.exists(frontend_dist):
        npm_cmd = shutil.which("npm.cmd" if IS_WINDOWS else "npm")
        if npm_cmd:
            print("⚙️  Chưa có frontend/dist — đang build giao diện React...")
            fe_dir = os.path.join(ROOT_DIR, "frontend")
            run_step([npm_cmd, "install"], cwd=fe_dir)
            run_step([npm_cmd, "run", "build"], cwd=fe_dir)
        else:
            print("⚠️  Chưa có frontend/dist và máy chưa cài Node.js (https://nodejs.org).")
    else:
        print("   ✓ Giao diện Frontend (frontend/dist) đã sẵn sàng.")

    # 7. Cấp quyền chạy script trên macOS / Linux
    if not IS_WINDOWS:
        for script_name in ("install.sh", "start.sh", "start.command", "setup.py"):
            sp = os.path.join(ROOT_DIR, script_name)
            if os.path.exists(sp):
                try:
                    os.chmod(sp, 0o755)
                except Exception:
                    pass

    print("==========================================================")
    print("   🎉 CÀI ĐẶT HOÀN TẤT 100%!")
    if IS_WINDOWS:
        print("   👉 Khởi động Tool: Click đúp file start.bat")
    else:
        print("   👉 Khởi động Tool (macOS): Click đúp start.command hoặc chạy ./start.sh")
    print("==========================================================")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"\n❌ CÀI ĐẶT THẤT BẠI: {exc}")
        sys.exit(1)
