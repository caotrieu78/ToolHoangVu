@echo off
chcp 65001 > nul
setlocal

cd /d "%~dp0"

where python >nul 2>nul
if %errorlevel% neq 0 (
    echo [LOI] Khong tim thay Python tren may tinh cua ban!
    echo Vui long cai dat Python 3.10 - 3.12 tai: https://www.python.org/downloads/
    echo LUU Y: Nho tich chon "[X] Add Python to PATH" khi cai dat!
    pause
    exit /b 1
)

python setup.py
if %errorlevel% neq 0 (
    echo [LOI] Cai dat that bai. Vui long kiem tra lai thong bao ben tren!
    pause
    exit /b 1
)

pause
