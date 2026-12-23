@echo off
chcp 65001 > nul
setlocal enabledelayedexpansion

cd /d "%~dp0"

echo ==========================================================
echo    🚀 KHỞI ĐỘNG TOOL HOÀNG VŨ (FB CLONE VAULT PRO)
echo ==========================================================

:: Tự động chạy setup.py nếu chưa có .venv hoặc requirements.txt vừa cập nhật sau git pull
set "NEED_SETUP=0"
if not exist ".venv\Scripts\python.exe" (
    set "NEED_SETUP=1"
) else if not exist ".venv\.req_hash" (
    set "NEED_SETUP=1"
) else (
    for /f "delims=" %%H in ('.venv\Scripts\python.exe -c "import hashlib; print(hashlib.md5(open(r'backend\requirements.txt','rb').read()).hexdigest())"') do set "CUR_HASH=%%H"
    set /p SAVED_HASH=<.venv\.req_hash
    if not "!CUR_HASH!"=="!SAVED_HASH!" (
        echo [THÔNG BÁO] Phát hiện requirements.txt vừa cập nhật, đang tự đồng bộ thư viện mới...
        set "NEED_SETUP=1"
    )
)

if "!NEED_SETUP!"=="1" (
    python setup.py
    if !errorlevel! neq 0 (
        echo [LỖI] Cài đặt không thành công. Vui lòng kiểm tra lại!
        pause
        exit /b 1
    )
)

call .venv\Scripts\activate.bat

:: Tự động mở trình duyệt
start "" http://localhost:8000

echo.
echo 🌐 Máy chủ đang chạy tại: http://localhost:8000
echo 💡 Cửa sổ đen này là máy chủ của Tool.
echo ⚠️  KHÔNG ĐƯỢC TẮT cửa sổ này khi đang dùng Tool (có thể thu nhỏ).
echo    (Để tắt Tool, chỉ cần đóng cửa sổ này hoặc nhấn Ctrl+C).
echo ----------------------------------------------------------

python backend\run.py
pause
