@echo off
chcp 65001 > nul
setlocal enabledelayedexpansion

echo ==========================================================
echo    🚀 CÀI ĐẶT TOOL HOÀNG VŨ (FB CLONE VAULT PRO)
echo    Dành cho hệ điều hành Windows
echo ==========================================================

cd /d "%~dp0"

:: 1. Kiểm tra Python
where python >nul 2>nul
if %errorlevel% neq 0 (
    echo [LỖI] Không tìm thấy Python trên máy tính của bạn!
    echo 👉 Vui lòng tải và cài đặt Python (phiên bản 3.9 - 3.12) tại:
    echo    https://www.python.org/downloads/
    echo ⚠️ LƯU Ý QUAN TRỌNG: Khi cài Python, nhớ tích chọn vào ô:
    echo    "[X] Add Python to PATH" (hoặc "Add Python.exe to PATH")
    echo ==========================================================
    pause
    exit /b 1
)

echo [1/4] Kiểm tra Python thành công.
python --version

:: 2. Khởi tạo môi trường ảo .venv
if not exist ".venv" (
    echo [2/4] Đang tạo môi trường ảo Python (.venv)...
    python -m venv .venv
    if %errorlevel% neq 0 (
        echo [LỖI] Không thể tạo môi trường ảo .venv!
        pause
        exit /b 1
    )
) else (
    echo [2/4] Môi trường ảo .venv đã sẵn sàng.
)

:: 3. Kích hoạt môi trường ảo & cài đặt thư viện
echo [3/4] Đang cài đặt các thư viện Backend (FastAPI, Playwright, yt-dlp...)...
call .venv\Scripts\activate.bat
python -m pip install --upgrade pip
pip install -r backend\requirements.txt
if %errorlevel% neq 0 (
    echo [CẢNH BÁO] Có lỗi xảy ra trong quá trình cài đặt thư viện!
    pause
    exit /b 1
)

:: 4. Cài đặt trình duyệt Playwright Chromium
echo [4/4] Đang tải trình duyệt Playwright Chromium để cào và đăng bài Facebook...
python -m playwright install chromium
if %errorlevel% neq 0 (
    echo [CẢNH BÁO] Chưa thể tải Chromium. Bạn có thể chạy lại lệnh sau.
)

:: Kiểm tra Frontend Dist (Nếu chưa có và có npm thì build)
if not exist "frontend\dist" (
    where npm >nul 2>nul
    if %errorlevel% equ 0 (
        echo Đang build giao diện Frontend...
        cd frontend
        call npm install
        call npm run build
        cd ..
    )
)

echo ==========================================================
echo    🎉 CÀI ĐẶT THÀNH CÔNG TRÊN WINDOWS!
echo.
echo    👉 Để khởi động Tool:
echo       Chỉ cần click đúp chuột vào file: start.bat
echo ==========================================================
pause
