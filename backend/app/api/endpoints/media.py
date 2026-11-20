import os
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse, StreamingResponse
from app.core.config import STORAGE_DIR

router = APIRouter(prefix="/media", tags=["Media"])

@router.get("/{folder}/{filename}")
async def get_media_file(folder: str, filename: str, request: Request):
    if folder not in ["videos", "images"]:
        raise HTTPException(status_code=400, detail="Thư mục media không hợp lệ")

    file_path = os.path.join(STORAGE_DIR, folder, filename)
    if not os.path.exists(file_path) or not os.path.isfile(file_path):
        raise HTTPException(status_code=404, detail="Không tìm thấy tệp tin")

    # If download is requested, force attachment download header
    is_download = request.query_params.get("download") in ["1", "true"] or request.query_params.get("dl") in ["1", "true"]

    # Support HTTP Range requests for video seeking (when not forcing download)
    if not is_download and folder == "videos" and filename.endswith(".mp4"):
        stat = os.stat(file_path)
        file_size = stat.st_size
        range_header = request.headers.get("range")

        if range_header:
            range_match = range_header.replace("bytes=", "").split("-")
            start = int(range_match[0])
            end = int(range_match[1]) if len(range_match) > 1 and range_match[1] else file_size - 1
            if start >= file_size:
                raise HTTPException(status_code=416, detail="Range not satisfiable")
            chunk_size = (end - start) + 1

            def iter_file():
                with open(file_path, "rb") as f:
                    f.seek(start)
                    bytes_left = chunk_size
                    while bytes_left > 0:
                        read_size = min(64 * 1024, bytes_left)
                        data = f.read(read_size)
                        if not data:
                            break
                        bytes_left -= len(data)
                        yield data

            headers = {
                "Content-Range": f"bytes {start}-{end}/{file_size}",
                "Accept-Ranges": "bytes",
                "Content-Length": str(chunk_size),
                "Content-Type": "video/mp4",
            }
            return StreamingResponse(iter_file(), status_code=206, headers=headers)

    media_type = "video/mp4" if filename.endswith(".mp4") else "image/jpeg"
    if filename.endswith(".png"):
        media_type = "image/png"
    elif filename.endswith(".webp"):
        media_type = "image/webp"

    return FileResponse(
        file_path, 
        media_type=media_type,
        filename=filename if is_download else None,
        content_disposition_type="attachment" if is_download else "inline"
    )
