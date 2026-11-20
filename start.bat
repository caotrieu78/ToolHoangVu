@echo off
chcp 65001 > nul
setlocal enabledelayedexpansion

cd /d "%~dp0"

echo ==========================================================
echo    🚀 KHỞI ĐỘNG TOOL HOÀNG VŨ (FB CLONE VAULT PRO)
echo ==========================================================

:: Nếu chưa cài đặt môi trường ảo, tự động chạy install.bat
if not exist ".venv\Scripts\activate.bat" (
    echo [THÔNG BÁO] Chưa tìm thấy môi trường ảo .venv.
    echo Đang tự động tiến hành cài đặt lần đầu...
    call install.bat
    if not exist ".venv\Scripts\activate.bat" (
        echo [LỖI] Cài đặt không thành công. Vui lòng kiểm tra lại!
        pause
        exit /b 1
    )
)

:: Kích hoạt môi trường ảo
call .venv\Scripts\activate.bat

:: Tự động mở trình duyệt sau 2 giây
start "" http://localhost:8000

echo.
echo 🌐 Máy chủ đang chạy tại: http://localhost:8000
echo 💡 Cửa sổ đen này là máy chủ của Tool.
echo ⚠️  KHÔNG ĐƯỢC TẮT cửa sổ này khi đang dùng Tool (có thể thu nhỏ).
echo    (Để tắt Tool, chỉ cần đóng cửa sổ này hoặc nhấn Ctrl+C).
echo ----------------------------------------------------------

python backend\run.py
pause
