"""Controller: HTML pages."""
from pathlib import Path

from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse
from fastapi.templating import Jinja2Templates

router = APIRouter()
templates = Jinja2Templates(directory=str(Path(__file__).resolve().parent.parent / "templates"))


@router.get("/", response_class=HTMLResponse)
def editor(request: Request):
    return templates.TemplateResponse(request, "index.html", {"width": 800, "height": 600, "px_per_cm": 40})
