#!/bin/bash
# ==============================================================================
# ToolHoangVu - Khởi động chuẩn cho macOS & Linux (tự đồng bộ thư viện sau git pull)
# ==============================================================================

set -e
DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$DIR"

# Tự chạy setup.py nếu chưa có .venv hoặc requirements.txt vừa cập nhật sau git pull
NEED_SETUP=0
if [ ! -f ".venv/bin/python" ]; then
    NEED_SETUP=1
elif [ ! -f ".venv/.req_hash" ]; then
    NEED_SETUP=1
else
    CUR_HASH=$(python3 -c "import hashlib; print(hashlib.md5(open('backend/requirements.txt','rb').read()).hexdigest())" 2>/dev/null || echo "")
    SAVED_HASH=$(cat .venv/.req_hash 2>/dev/null || echo "")
    if [ -n "$CUR_HASH" ] && [ "$CUR_HASH" != "$SAVED_HASH" ]; then
        echo "🔄 Phát hiện requirements.txt vừa cập nhật, đang tự đồng bộ thư viện mới..."
        NEED_SETUP=1
    fi
fi

if [ "$NEED_SETUP" -eq 1 ]; then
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
