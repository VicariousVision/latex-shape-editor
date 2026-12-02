"""Service layer: turn a Drawing into TikZ code (packages: tikz, xcolor, arrows.meta)."""
from __future__ import annotations

from app.models.shapes import Drawing, Shape

PT_PER_CM = 28.4528
_NAMED = {"#000000": "black", "#ffffff": "white"}
_ESCAPES = {
    "\\": r"\textbackslash{}", "&": r"\&", "%": r"\%", "$": r"\$", "#": r"\#",
    "_": r"\_", "{": r"\{", "}": r"\}", "~": r"\textasciitilde{}",
    "^": r"\textasciicircum{}",
}


def escape_latex(text: str) -> str:
    return "".join(_ESCAPES.get(ch, ch) for ch in text).replace("\n", r"\\ ")


def _num(value: float) -> str:
    s = f"{value:.2f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


class _Context:
    def __init__(self, drawing: Drawing) -> None:
        self.h = drawing.height
        self.k = drawing.px_per_cm
        self.colors: dict[str, str] = {}
        self.uses_arrows = False

    def pt(self, px: float) -> float:
        return px * PT_PER_CM / self.k

    def cm(self, px: float) -> float:
        return px / self.k

    def pos(self, x: float, y: float) -> str:
        return f"({_num(x / self.k)},{_num((self.h - y) / self.k)})"

    def color(self, hex_value: str) -> str:
        key = hex_value.lower()
        if key in _NAMED:
            return _NAMED[key]
        if key not in self.colors:
            self.colors[key] = "c" + key[1:]
        return self.colors[key]


def _options(s: Shape, c: _Context, *, fill: bool, stroke: bool = True) -> list[str]:
    opts: list[str] = []
    if stroke and s.stroke:
        opts.append(f"draw={c.color(s.stroke)}")
        opts.append(f"line width={_num(c.pt(s.stroke_width))}pt")
        if s.dash != "solid":
            opts.append(s.dash)
    if fill and s.fill:
        opts.append(f"fill={c.color(s.fill)}")
    if s.opacity < 1:
        opts.append(f"opacity={_num(s.opacity)}")
    return opts


def _arrow_option(s: Shape, c: _Context) -> str | None:
    if s.arrow == "none":
        return None
    c.uses_arrows = True
    head = "{Stealth}"
    return {"end": f"-{head}", "start": f"{head}-", "both": f"{head}-{head}"}[s.arrow]


def _command(s: Shape, c: _Context, opts: list[str], body: str) -> str:
    cmd = "draw" if s.stroke else "fill"
    return f"\\{cmd}[{', '.join(opts)}] {body};" if opts else f"\\{cmd} {body};"


def shape_to_tikz(s: Shape, c: _Context) -> str | None:
    if s.type == "text":
        node_opts = ["anchor=north west", "inner sep=0"]
        if s.stroke:
            node_opts.append(f"text={c.color(s.stroke)}")
        size = c.pt(s.font_size)
        node_opts.append(f"font=\\fontsize{{{_num(size)}pt}}{{{_num(size * 1.2)}pt}}\\selectfont")
        if s.opacity < 1:
            node_opts.append(f"opacity={_num(s.opacity)}")
        text = s.text if s.raw else escape_latex(s.text)
        return f"\\node[{', '.join(node_opts)}] at {c.pos(s.x, s.y)} {{{text}}};"

    if s.type == "line":
        opts = _options(s, c, fill=False)
        arrow = _arrow_option(s, c)
        if arrow:
            opts.insert(0, arrow)
        if not s.stroke:
            return None
        pts = [c.pos(s.points[i], s.points[i + 1]) for i in range(0, len(s.points), 2)]
        return _command(s, c, opts, " -- ".join(pts))

    if not s.stroke and not s.fill:
        return None
    opts = _options(s, c, fill=True)
    if s.type == "rect":
        if s.corner_radius > 0:
            opts.append(f"rounded corners={_num(c.cm(s.corner_radius))}cm")
        body = f"{c.pos(s.x, s.y)} rectangle {c.pos(s.x + s.w, s.y + s.h)}"
    elif s.type == "circle":
        body = f"{c.pos(s.cx, s.cy)} circle ({_num(c.cm(s.r))})"
    elif s.type == "ellipse":
        body = f"{c.pos(s.cx, s.cy)} ellipse ({_num(c.cm(s.rx))} and {_num(c.cm(s.ry))})"
    else:  # polygon
        pts = [c.pos(s.points[i], s.points[i + 1]) for i in range(0, len(s.points), 2)]
        if s.corner_radius > 0:
            opts.append(f"rounded corners={_num(c.cm(s.corner_radius))}cm")
        body = " -- ".join(pts) + " -- cycle"
    return _command(s, c, opts, body)


def generate_tikz(drawing: Drawing) -> str:
    c = _Context(drawing)
    lines = [ln for s in drawing.shapes if (ln := shape_to_tikz(s, c))]
    color_defs = [f"\\definecolor{{{name}}}{{HTML}}{{{key[1:].upper()}}}"
                  for key, name in c.colors.items()]
    body = [*color_defs, *lines]
    inner = "\n".join(f"  {ln}" for ln in body)
    picture = f"\\begin{{tikzpicture}}\n{inner}\n\\end{{tikzpicture}}" if body else \
        "\\begin{tikzpicture}\n\\end{tikzpicture}"

    lib = "\\usetikzlibrary{arrows.meta}" if c.uses_arrows else ""
    if drawing.mode == "document":
        head = ["\\documentclass[tikz,border=5pt]{standalone}"]
        if lib:
            head.append(lib)
        return "\n".join(head) + "\n\\begin{document}\n" + picture + "\n\\end{document}\n"
    need = "% Preamble: \\usepackage{tikz}" + (f" {lib}" if lib else "")
    return f"{need}\n{picture}\n"
