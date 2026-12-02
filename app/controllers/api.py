"""Controller: JSON API used by the editor page."""
from fastapi import APIRouter

from app.models.shapes import Drawing, TikzResult
from app.services.tikz import generate_tikz

router = APIRouter(prefix="/api")


@router.post("/tikz", response_model=TikzResult)
def make_tikz(drawing: Drawing) -> TikzResult:
    return TikzResult(code=generate_tikz(drawing))
