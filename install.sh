#!/bin/bash
# ==============================================================================
# ToolHoangVu - Cài đặt chuẩn cho macOS & Linux (gọi setup.py đa nền tảng)
# ==============================================================================

set -e
DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$DIR"

if command -v python3 &>/dev/null; then
    PYTHON_CMD="python3"
elif command -v python &>/dev/null; then
    PYTHON_CMD="python"
else
    echo "❌ LỖI: Không tìm thấy Python 3 trên máy của bạn!"
    echo "👉 Vui lòng cài Python 3.10 - 3.12 tại: https://www.python.org/downloads/"
    exit 1
fi

"$PYTHON_CMD" setup.py
