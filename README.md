# 🚀 Tool Hoàng Vũ - FB Clone Vault & Auto-Post Enterprise

> **Hệ thống tự động cào bài viết, Reels, Video Watch, Album ảnh Facebook & Đặt lịch tự động đăng bài đa nick, đa nhóm chuẩn Clean Architecture dành cho cả macOS và Windows.**

[![GitHub Repo](https://img.shields.io/badge/GitHub-caotrieu78%2FToolHoangVu-blue?logo=github)](https://github.com/caotrieu78/ToolHoangVu)
[![Python](https://img.shields.io/badge/Python-3.9%20%7C%203.10%20%7C%203.11%20%7C%203.12%20%7C%203.13-blue.svg)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688.svg)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-18-61dafb.svg)](https://react.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4-38bdf8.svg)](https://tailwindcss.com/)
[![Playwright](https://img.shields.io/badge/Playwright-Chromium-green.svg)](https://playwright.dev/)

---

## 🌟 Các Tính Năng Chính

1. **Cào Bài Hàng Loạt (Batch Scraper)**:
   - Dán danh sách link (Reels, Watch, Video bài viết, Album nhiều ảnh) để tải về hàng loạt.
   - Bóc tách đầy đủ file media chất lượng cao nhất kèm caption gốc (tự động click *"Xem thêm"*).
   - Thanh tiến trình thời gian thực (SSE), hiển thị chi tiết tiến độ từng link và nút dừng tiến trình bất kỳ lúc nào.

2. **Cào Link Group Facebook**:
   - Quét bài viết trong nhóm theo ngày đăng (hôm nay, hôm qua, khoảng ngày tùy chọn).
   - Tự động lọc từ khóa, chống trùng lặp, tự động gom bài vào kho.

3. **Kho Video & Bài Viết (Media Vault)**:
   - Trình phát video chuyên nghiệp, gallery ảnh độ phân giải cao.
   - Nút **Copy Caption 1-Click** thuận tiện làm affiliate, reup đa kênh.
   - Lọc bài theo danh mục, định dạng, ngày cào hoặc từ khóa tìm kiếm.
   - Mở nhanh thư mục lưu trữ media bằng 1 click trên cả **Finder (Mac)** và **File Explorer (Windows)**.

4. **Đăng Bài & Lên Lịch Tự Động (Auto-Post & Publisher)**:
   - Lên lịch đăng bài tự động theo từng ngày và từng tài khoản Facebook.
   - Đăng lên **Trang cá nhân (Profile)** hoặc **Nhóm Facebook (Group)**.
   - Hỗ trợ cài đặt khoảng cách thời gian giữa các bài (`15p`, `30p`, `45p`, `60p`, `120p` hoặc tùy chỉnh số phút).
   - Đăng ngay lập tức (1-Click) hoặc chạy ngầm theo giờ đã lên lịch.
   - Giao diện chọn bài từ kho dạng popup toàn màn hình (Full width) trực quan, hiển thị 5–6 cột bài cùng lúc.
   - Tự động bắt link bài đăng thật và lưu lại nhật ký đăng bài chi tiết.

5. **Quản Lý Tài Khoản & Nhóm Facebook**:
   - Quản lý danh sách nick Facebook (UID, Cookie, Trạng thái hoạt động Live/Die).
   - Quản lý danh sách nhóm Facebook (ID nhóm, Tên nhóm, link truy cập trực tiếp).
   - Cho phép chỉnh sửa trực tiếp Tên và ID nhóm linh hoạt.

---

## 💻 Hướng Dẫn Cài Đặt & Sử Dụng

### 🍏 Dành Cho macOS

#### Cách 1: Khởi động 1-Click (Dễ nhất)
1. Tải source code về máy hoặc clone:
   ```bash
   git clone https://github.com/caotrieu78/ToolHoangVu.git
   cd ToolHoangVu
   ```
2. Click đúp chuột vào file: **`start.command`**
   - *Lần đầu chạy: Tool sẽ tự động tạo môi trường ảo Python `.venv`, cài đặt đầy đủ thư viện, cài Playwright Chromium và mở trình duyệt web lên.*
   - *Các lần sau: Chỉ cần click đúp `start.command` là tool chạy ngay lập tức.*

#### Cách 2: Chạy từ Terminal
```bash
# Cài đặt (chỉ cần chạy lần đầu)
./install.sh

# Khởi động Tool
./start.sh
```

---

### 🪟 Dành Cho Windows

#### Yêu cầu chuẩn bị:
- Đã cài đặt **Python** (phiên bản 3.9 đến 3.12) từ [python.org](https://www.python.org/downloads/).
  > ⚠️ **Lưu ý quan trọng khi cài Python trên Windows**: Nhớ tích chọn vào ô **`Add Python to PATH`** (hoặc `Add Python.exe to PATH`).

#### Cách 1: Khởi động 1-Click (Dễ nhất)
1. Tải source code về máy hoặc clone:
   ```cmd
   git clone https://github.com/caotrieu78/ToolHoangVu.git
   cd ToolHoangVu
   ```
2. Click đúp chuột vào file: **`start.bat`**
   - *Lần đầu chạy: Hệ thống tự động phát hiện và gọi `install.bat` để tạo môi trường `.venv`, cài thư viện và Playwright Chromium.*
   - *Trình duyệt sẽ tự động mở trang web tại `http://localhost:8000`.*
   - *Cửa sổ dòng lệnh đen là máy chủ chạy ngầm, bạn có thể thu nhỏ xuống nhưng không tắt.*

#### Cách 2: Chạy từ Command Prompt / PowerShell
```cmd
# 1. Chạy cài đặt thư viện
install.bat

# 2. Khởi động Tool
start.bat
```

---

### 🐧 Dành Cho Linux / Ubuntu Server
```bash
git clone https://github.com/caotrieu78/ToolHoangVu.git
cd ToolHoangVu
chmod +x install.sh start.sh
./install.sh
./start.sh
```

---

## 🏗️ Cấu Trúc Dự Án (Clean Architecture)

```text
ToolHoangVu/
├── backend/                        # Toàn bộ mã nguồn & dữ liệu Backend (FastAPI)
│   ├── app/
│   │   ├── core/                   # Cấu hình hệ thống, logging, đường dẫn
│   │   │   ├── config.py
│   │   │   └── logger.py
│   │   ├── models/                 # Kiểu dữ liệu & Schemas Pydantic
│   │   ├── services/               # Tầng xử lý nghiệp vụ chính
│   │   │   ├── scraper.py          # Engine tải video Reels/Watch & Album ảnh
│   │   │   ├── group_scraper.py    # Engine quét bài trong nhóm Facebook
│   │   │   ├── vault.py            # Quản lý kho bài viết, tệp media, dọn rác
│   │   │   ├── queue.py            # Hàng đợi cào bài hàng loạt & SSE Events
│   │   │   ├── account.py          # Quản lý tài khoản Facebook
│   │   │   ├── saved_groups.py     # Quản lý nhóm Facebook đã lưu
│   │   │   ├── schedule.py         # Quản lý lịch đăng bài theo nick & ngày
│   │   │   └── publisher.py        # Engine Playwright tự động đăng bài lên Facebook
│   │   ├── api/                    # Tầng RESTful API Controllers
│   │   │   ├── router.py
│   │   │   └── endpoints/
│   │   └── main.py                 # FastAPI Application & mount Frontend Production
│   ├── data/                       # Dữ liệu JSON (categories, settings, groups...)
│   ├── storage/                    # Thư mục lưu file media
│   │   ├── images/                 # Ảnh tải về
│   │   └── videos/                 # Video MP4 tải về
│   ├── requirements.txt            # Thư viện Python
│   └── run.py                      # File khởi động Backend
├── frontend/                       # Mã nguồn giao diện Frontend (React + TS + Tailwind + Vite)
│   ├── src/                        # Components, hooks, services, types
│   ├── dist/                       # Bundle giao diện đã được build sẵn (chạy ngay)
│   ├── package.json
│   └── vite.config.ts
├── start.command                   # 1-Click Launcher cho macOS (Double-click từ Finder)
├── start.sh                        # Script chạy cho macOS / Linux qua Terminal
├── install.sh                      # Script cài đặt tự động cho macOS / Linux
├── start.bat                       # 1-Click Launcher cho Windows
├── install.bat                     # Script cài đặt tự động cho Windows
├── .gitignore                      # Cấu hình loại trừ file nhạy cảm & cache
└── README.md                       # Tài liệu hướng dẫn sử dụng
```

---

## 🔒 Lưu Ý Về Dữ Liệu & Bảo Mật

- File `.gitignore` đã được thiết lập để tự động loại trừ các file dữ liệu cá nhân (`accounts.json`, `vault.json`, `schedules.json`, cookies, Chromium profiles, thư mục debug) nhằm đảm bảo an toàn tuyệt đối khi bạn đẩy code lên Git công khai.
- Khi cài trên máy mới, Tool sẽ **tự động khởi tạo** các file cấu hình và cơ sở dữ liệu mẫu mà không gặp bất kỳ lỗi thiếu file nào.
- Dữ liệu media tải về được lưu tại `backend/storage/`. Bạn có thể bấm nút **"Mở thư mục"** trên giao diện để mở ngay vị trí lưu file.

---

## 🔄 Cập Nhật Phiên Bản Mới

Khi có bản cập nhật mới từ kho Git, bạn chỉ cần chạy:
```bash
git pull origin main
```
Sau đó khởi động lại Tool bằng `start.bat` (Windows) hoặc `start.command` (macOS).
