#!/bin/bash
# ==============================================================================
# ToolHoangVu - Cài đặt tự động cho macOS & Linux
# ==============================================================================

set -e

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$DIR"

echo "=========================================================="
echo "   🚀 CÀI ĐẶT TOOL HOÀNG VŨ (FB CLONE VAULT PRO)"
echo "   Hỗ trợ: macOS & Linux"
echo "=========================================================="

# 1. Kiểm tra Python
if command -v python3 &>/dev/null; then
    PYTHON_CMD="python3"
elif command -v python &>/dev/null; then
    PYTHON_CMD="python"
else
    echo "❌ LỖI: Không tìm thấy Python 3 trên máy của bạn!"
    echo "👉 Vui lòng cài đặt Python 3.9 trở lên tại: https://www.python.org/downloads/"
    exit 1
fi

PY_VER=$($PYTHON_CMD -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")')
echo "✅ Đã tìm thấy Python: $PYTHON_CMD (Phiên bản $PY_VER)"

# 2. Tạo môi trường ảo (Virtualenv)
if [ ! -d ".venv" ]; then
    echo "📦 Đang tạo môi trường ảo Python (.venv)..."
    $PYTHON_CMD -m venv .venv
else
    echo "✅ Môi trường ảo .venv đã tồn tại."
fi

# 3. Kích hoạt môi trường ảo
source .venv/bin/activate

# 4. Nâng cấp pip và cài đặt thư viện Python
echo "📥 Đang cài đặt các thư viện Python (FastAPI, Uvicorn, Playwright, yt-dlp...)..."
python -m pip install --upgrade pip
pip install -r backend/requirements.txt

# 5. Cài đặt trình duyệt Playwright Chromium
echo "🌐 Đang tải trình duyệt Playwright Chromium để cào và đăng bài Facebook..."
python -m playwright install chromium

# 6. Kiểm tra giao diện Frontend
if [ ! -d "frontend/dist" ]; then
    if command -v npm &>/dev/null; then
        echo "⚙️  Đang build giao diện Frontend Production (React + Vite)..."
        (cd frontend && npm install && npm run build)
    else
        echo "⚠️  Chưa tìm thấy frontend/dist và máy chưa có Node.js."
        echo "👉 Bạn có thể cài đặt Node.js tại https://nodejs.org để build frontend."
    fi
else
    echo "✅ Giao diện Frontend Production đã sẵn sàng."
fi

# 7. Phân quyền thực thi các file chạy
chmod +x start.command start.sh install.sh 2>/dev/null || true

echo "=========================================================="
echo "   🎉 CÀI ĐẶT THÀNH CÔNG!"
echo "   Để khởi động Tool:"
echo "   - Cách 1 (macOS): Click đúp chuột vào file: start.command"
echo "   - Cách 2: Mở Terminal gõ: ./start.sh"
echo "=========================================================="
