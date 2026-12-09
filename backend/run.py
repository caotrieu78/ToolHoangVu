#!/usr/bin/env python3
"""
Application Entrypoint for FB Clone Vault Backend
"""
import asyncio
import os
import sys
import uvicorn

# Ensure backend root is on sys.path
backend_dir = os.path.dirname(os.path.abspath(__file__))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

if __name__ == "__main__":
    is_windows = sys.platform == "win32"
    if is_windows:
        # Windows requires ProactorEventLoop for Playwright async subprocesses.
        # Uvicorn forces SelectorEventLoop on Windows when reload=True.
        asyncio.set_event_loop_policy(asyncio.WindowsProactorEventLoopPolicy())

    run_kwargs = {
        "host": "0.0.0.0",
        "port": 8000,
        "reload": not is_windows,
        "timeout_graceful_shutdown": 2,
    }
    if not is_windows:
        run_kwargs["reload_dirs"] = [backend_dir]

    uvicorn.run("app.main:app", **run_kwargs)
