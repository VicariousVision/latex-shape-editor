from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app.controllers import api, pages


def create_app() -> FastAPI:
    app = FastAPI(title="LaTeX Shape Editor")
    app.include_router(pages.router)
    app.include_router(api.router)
    static = Path(__file__).resolve().parent / "static"
    app.mount("/static", StaticFiles(directory=static), name="static")
    return app


app = create_app()
