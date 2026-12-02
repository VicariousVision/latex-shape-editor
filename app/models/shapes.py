"""Model layer: typed shapes and the drawing sent by the browser."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field, model_validator
from typing_extensions import Annotated

HexColor = Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}$")]
ShapeType = Literal["line", "rect", "circle", "ellipse", "polygon", "text"]

_REQUIRED: dict[str, tuple[str, ...]] = {
    "rect": ("x", "y", "w", "h"),
    "circle": ("cx", "cy", "r"),
    "ellipse": ("cx", "cy", "rx", "ry"),
    "text": ("x", "y"),
}


class Shape(BaseModel):
    id: str = Field(max_length=64)
    type: ShapeType
    # Geometry in canvas pixels, origin top-left (as in the browser).
    x: Optional[float] = None
    y: Optional[float] = None
    w: Optional[float] = None
    h: Optional[float] = None
    cx: Optional[float] = None
    cy: Optional[float] = None
    r: Optional[float] = None
    rx: Optional[float] = None
    ry: Optional[float] = None
    points: Optional[list[float]] = Field(default=None, max_length=4000)
    # Style.
    stroke: Optional[HexColor] = "#000000"
    fill: Optional[HexColor] = None
    stroke_width: float = Field(default=2, ge=0, le=100)
    dash: Literal["solid", "dashed", "dotted"] = "solid"
    opacity: float = Field(default=1, ge=0, le=1)
    corner_radius: float = Field(default=0, ge=0, le=1000)
    arrow: Literal["none", "end", "start", "both"] = "none"
    # Text.
    text: str = Field(default="", max_length=2000)
    raw: bool = False
    font_size: float = Field(default=16, gt=0, le=500)

    @model_validator(mode="after")
    def _check_geometry(self) -> "Shape":
        for name in _REQUIRED.get(self.type, ()):
            if getattr(self, name) is None:
                raise ValueError(f"{self.type} needs '{name}'")
        if self.type in ("line", "polygon"):
            pts = self.points or []
            need = 4 if self.type == "line" else 6
            if len(pts) < need or len(pts) % 2:
                raise ValueError(f"{self.type} needs at least {need // 2} points")
        return self


class Drawing(BaseModel):
    shapes: list[Shape] = Field(default_factory=list, max_length=2000)
    height: float = Field(default=600, gt=0)
    px_per_cm: float = Field(default=40, gt=0)
    mode: Literal["snippet", "document"] = "snippet"


class TikzResult(BaseModel):
    code: str
