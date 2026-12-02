from fastapi.testclient import TestClient

from app.main import app
from app.models.shapes import Drawing
from app.services.tikz import escape_latex, generate_tikz

client = TestClient(app)


def draw(shapes, **kw):
    return generate_tikz(Drawing(shapes=shapes, height=600, px_per_cm=40, **kw))


def test_rect_flips_y_and_converts_to_cm():
    code = draw([{"id": "a", "type": "rect", "x": 40, "y": 40, "w": 80, "h": 40, "fill": "#ff0000"}])
    assert "(1,14) rectangle (3,13)" in code
    assert "fill=cff0000" in code and "\\definecolor{cff0000}{HTML}{FF0000}" in code
    assert "draw=black" in code


def test_circle_ellipse_polygon():
    code = draw([
        {"id": "c", "type": "circle", "cx": 400, "cy": 300, "r": 40},
        {"id": "e", "type": "ellipse", "cx": 80, "cy": 80, "rx": 40, "ry": 20},
        {"id": "p", "type": "polygon", "points": [0, 600, 40, 600, 40, 560]},
    ])
    assert "(10,7.5) circle (1)" in code
    assert "ellipse (1 and 0.5)" in code
    assert "(0,0) -- (1,0) -- (1,1) -- cycle" in code


def test_arrow_loads_library_and_dash():
    code = draw([{"id": "l", "type": "line", "points": [0, 0, 40, 0], "arrow": "end", "dash": "dashed"}])
    assert "-{Stealth}" in code and "dashed" in code
    assert "\\usetikzlibrary{arrows.meta}" in code


def test_text_is_escaped_unless_raw():
    assert escape_latex("50% & a_b") == r"50\% \& a\_b"
    code = draw([{"id": "t", "type": "text", "x": 0, "y": 0, "text": "$x^2$", "raw": True}])
    assert "{$x^2$}" in code
    code = draw([{"id": "t", "type": "text", "x": 0, "y": 0, "text": "a_b"}])
    assert r"{a\_b}" in code


def test_document_mode_and_no_outline_no_fill_skipped():
    code = draw([{"id": "r", "type": "rect", "x": 0, "y": 0, "w": 10, "h": 10, "stroke": None}], mode="document")
    assert code.startswith("\\documentclass") and "rectangle" not in code
    assert code.rstrip().endswith("\\end{document}")


def test_api_and_validation():
    ok = client.post("/api/tikz", json={"shapes": [{"id": "a", "type": "circle", "cx": 1, "cy": 1, "r": 2}]})
    assert ok.status_code == 200 and "circle" in ok.json()["code"]
    bad = client.post("/api/tikz", json={"shapes": [{"id": "a", "type": "circle", "cx": 1}]})
    assert bad.status_code == 422
    bad = client.post("/api/tikz", json={"shapes": [{"id": "a", "type": "line", "points": [0, 0, 1, 1], "stroke": "red}"}]})
    assert bad.status_code == 422


def test_page_and_static_served():
    assert "LaTeX code" in client.get("/").text
    assert client.get("/static/vendor/konva.min.js").status_code == 200
