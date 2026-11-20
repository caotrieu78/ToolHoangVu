#!/bin/bash
# ==============================================================================
# ToolHoangVu - Khởi động cho macOS & Linux
# ==============================================================================

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$DIR"

# Tự động chạy cài đặt nếu chưa có môi trường ảo
if [ ! -d ".venv" ]; then
    echo "⚠️  Chưa tìm thấy môi trường ảo .venv. Đang tiến hành cài đặt tự động..."
    ./install.sh
fi

source .venv/bin/activate

# Tự động mở trình duyệt sau 2 giây
(
    sleep 2
    if command -v open &>/dev/null; then
        open "http://localhost:8000"
    elif command -v xdg-open &>/dev/null; then
        xdg-open "http://localhost:8000"
    fi
) &

echo "=========================================================="
echo "   🚀 ĐANG CHẠY TOOL HOÀNG VŨ (FB CLONE VAULT PRO)"
echo "   Địa chỉ Web: http://localhost:8000"
echo "   (Nhấn Ctrl+C để dừng tool khi không sử dụng)"
echo "=========================================================="

exec python3 backend/run.py
