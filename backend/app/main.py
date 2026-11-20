import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

from app.core.config import STATIC_DIR, STORAGE_DIR, FRONTEND_DIST_DIR
from app.api.router import api_router
from app.api.endpoints.downloader import router as downloader_router

def create_app() -> FastAPI:
    app = FastAPI(
        title="FB Clone Vault Enterprise",
        description="Tool Cào Bài & Kho Video Facebook Chuẩn Cấu Trúc Lớn",
        version="2.0.0"
    )

    # CORS configuration
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Include modular API routers
    app.include_router(api_router)
    app.include_router(downloader_router)

    # Static assets and media storage serving
    assets_dir = os.path.join(FRONTEND_DIST_DIR, "assets")
    if os.path.isdir(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    if os.path.isdir(STATIC_DIR):
        app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
    app.mount("/storage", StaticFiles(directory=STORAGE_DIR), name="storage")

    def serve_frontend_index():
        prod_index = os.path.join(FRONTEND_DIST_DIR, "index.html")
        if os.path.exists(prod_index):
            return FileResponse(prod_index)
        return {"message": "FB Clone Vault API is running. Vui lòng build frontend bằng 'cd frontend && npm run build'."}

    @app.api_route("/", methods=["GET", "HEAD"])
    def index():
        return serve_frontend_index()

    # Explicit SPA page routes for tabs
    @app.api_route("/batch", methods=["GET", "HEAD"])
    @app.api_route("/vault", methods=["GET", "HEAD"])
    @app.api_route("/publish", methods=["GET", "HEAD"])
    @app.api_route("/accounts", methods=["GET", "HEAD"])
    @app.api_route("/group", methods=["GET", "HEAD"])
    def spa_tab_pages():
        return serve_frontend_index()

    # Catch-all fallback for other sub-routes
    @app.api_route("/{full_path:path}", methods=["GET", "HEAD"])
    def spa_fallback(full_path: str):
        if full_path.startswith(("api/", "storage/", "assets/", "static/")):
            return {"detail": "Not Found"}
        return serve_frontend_index()

    return app

app = create_app()
