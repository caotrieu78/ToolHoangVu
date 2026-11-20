#!/bin/bash
# ==============================================================================
# ToolHoangVu - 1-Click Launcher cho macOS (Double-click từ Finder)
# ==============================================================================

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$DIR"

echo "=========================================================="
echo "   🚀 KHỞI ĐỘNG TOOL HOÀNG VŨ (FB CLONE VAULT PRO)"
echo "=========================================================="

if [ ! -d ".venv" ]; then
    echo "⚙️  Lần đầu chạy: Đang tiến hành cài đặt thư viện..."
    ./install.sh
fi

source .venv/bin/activate

# Tự động mở trình duyệt web
(
    sleep 2
    open "http://localhost:8000"
) &

echo "🌐 Trình duyệt sẽ tự động mở tại: http://localhost:8000"
echo "💡 Bạn có thể thu nhỏ cửa sổ Terminal này nhưng ĐỪNG TẮT khi đang sử dụng tool."
echo "----------------------------------------------------------"

exec python3 backend/run.py
