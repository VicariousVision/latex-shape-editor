import test from "node:test";
import assert from "node:assert/strict";

import { ValidationError, validateDrawing, validateShape } from "../docs/assets/js/model.js";
import { escapeLatex, generateTikz, num } from "../docs/assets/js/tikz.js";

const drawing = (shapes, extra = {}) => generateTikz(validateDrawing({ shapes, ...extra }));

test("rect converts pixels to cm and flips the y axis", () => {
  const code = drawing([{ id: "a", type: "rect", x: 40, y: 40, w: 80, h: 40, fill: "#ff0000" }]);
  assert.match(code, /\(1,14\) rectangle \(3,13\)/);
  assert.match(code, /fill=cff0000/);
  assert.match(code, /\\definecolor\{cff0000\}\{HTML\}\{FF0000\}/);
  assert.match(code, /draw=black/);
});

test("circle, ellipse and polygon output", () => {
  const code = drawing([
    { id: "c", type: "circle", cx: 400, cy: 300, r: 40 },
    { id: "e", type: "ellipse", cx: 80, cy: 80, rx: 40, ry: 20 },
    { id: "p", type: "polygon", points: [0, 600, 40, 600, 40, 560] },
  ]);
  assert.match(code, /\(10,7\.5\) circle \(1\)/);
  assert.match(code, /ellipse \(1 and 0\.5\)/);
  assert.match(code, /\(0,0\) -- \(1,0\) -- \(1,1\) -- cycle/);
});

test("arrows load arrows.meta and dashed lines", () => {
  const code = drawing([{ id: "l", type: "line", points: [0, 0, 40, 0], arrow: "end", dash: "dashed" }]);
  assert.match(code, /-\{Stealth\}/);
  assert.match(code, /dashed/);
  assert.match(code, /\\usetikzlibrary\{arrows\.meta\}/);
});

test("text is escaped unless raw LaTeX is ticked", () => {
  assert.equal(escapeLatex("50% & a_b"), "50\\% \\& a\\_b");
  assert.match(drawing([{ id: "t", type: "text", x: 0, y: 0, text: "$x^2$", raw: true }]), /\{\$x\^2\$\}/);
  assert.match(drawing([{ id: "t", type: "text", x: 0, y: 0, text: "a_b" }]), /\{a\\_b\}/);
});

test("document mode wraps the picture", () => {
  const code = drawing([{ id: "r", type: "rect", x: 0, y: 0, w: 10, h: 10, stroke: null }], { mode: "document" });
  assert.ok(code.startsWith("\\documentclass"));
  assert.ok(!code.includes("rectangle"));
  assert.ok(code.trimEnd().endsWith("\\end{document}"));
});

test("rounded corners, fill-only and opacity", () => {
  const code = drawing([
    { id: "r", type: "rect", x: 0, y: 0, w: 100, h: 50, corner_radius: 8 },
    { id: "c", type: "circle", cx: 0, cy: 0, r: 10, stroke: null, fill: "#abcdef", opacity: 0.4 },
  ]);
  assert.match(code, /rounded corners=0\.2cm/);
  assert.match(code, /\\fill\[fill=cabcdef, opacity=0\.4\]/);
});

test("empty drawing still produces a tikzpicture", () => {
  assert.equal(drawing([]), "% Preamble: \\usepackage{tikz}\n\\begin{tikzpicture}\n\\end{tikzpicture}\n");
});

test("num trims zeros and avoids negative zero", () => {
  assert.equal(num(1), "1");
  assert.equal(num(1.5), "1.5");
  assert.equal(num(-0.001), "0");
  assert.equal(num(0.125), "0.12");
  assert.equal(num(0.135), "0.14");
});

test("model fills defaults and ignores unknown fields", () => {
  const shape = validateShape({ id: "x", type: "circle", cx: 1, cy: 2, r: 3, extra: "ignored" });
  assert.equal(shape.stroke, "#000000");
  assert.equal(shape.stroke_width, 2);
  assert.equal(shape.fill, null);
  assert.equal(shape.extra, undefined);
  const d = validateDrawing({ shapes: [shape] });
  assert.equal(d.height, 600);
  assert.equal(d.px_per_cm, 40);
  assert.equal(d.mode, "snippet");
});

test("model rejects missing geometry, bad colours and bad points", () => {
  assert.throws(() => validateShape({ id: "a", type: "circle", cx: 1 }), ValidationError);
  assert.throws(() => validateShape({ id: "a", type: "rect", x: 0, y: 0, w: 1, h: 1, stroke: "red" }), /colour/);
  assert.throws(() => validateShape({ id: "a", type: "line", points: [0, 0] }), /points/);
  assert.throws(() => validateShape({ id: "a", type: "polygon", points: [0, 0, 1, 1, 2] }), /points/);
  assert.throws(() => validateDrawing({ shapes: "nope" }), ValidationError);
});

test("complex drawing matches the original Python output", () => {
  const shapes = [
    { id: "r", type: "rect", x: 40, y: 40, w: 80, h: 40, fill: "#ff0000", corner_radius: 8 },
    { id: "c", type: "circle", cx: 400, cy: 300, r: 40, stroke: "#00ff00", stroke_width: 3 },
    { id: "e", type: "ellipse", cx: 80, cy: 80, rx: 40, ry: 20, fill: "#0000ff", opacity: 0.5 },
    { id: "l", type: "line", points: [0, 0, 40, 0], arrow: "both", dash: "dashed" },
    { id: "p", type: "polygon", points: [0, 600, 40, 600, 40, 560], fill: "#123456" },
    { id: "t", type: "text", x: 10, y: 20, text: "50% & $x^2$", font_size: 20 },
  ];
  const expected = "% Preamble: \\usepackage{tikz} \\usetikzlibrary{arrows.meta}\n" +
    "\\begin{tikzpicture}\n" +
    "  \\definecolor{cff0000}{HTML}{FF0000}\n" +
    "  \\definecolor{c00ff00}{HTML}{00FF00}\n" +
    "  \\definecolor{c0000ff}{HTML}{0000FF}\n" +
    "  \\definecolor{c123456}{HTML}{123456}\n" +
    "  \\draw[draw=black, line width=1.42pt, fill=cff0000, rounded corners=0.2cm] (1,14) rectangle (3,13);\n" +
    "  \\draw[draw=c00ff00, line width=2.13pt] (10,7.5) circle (1);\n" +
    "  \\draw[draw=black, line width=1.42pt, fill=c0000ff, opacity=0.5] (2,13) ellipse (1 and 0.5);\n" +
    "  \\draw[{Stealth}-{Stealth}, draw=black, line width=1.42pt, dashed] (0,15) -- (1,15);\n" +
    "  \\draw[draw=black, line width=1.42pt, fill=c123456] (0,0) -- (1,0) -- (1,1) -- cycle;\n" +
    "  \\node[anchor=north west, inner sep=0, text=black, font=\\fontsize{14.23pt}{17.07pt}\\selectfont] at (0.25,14.5) {50\\% \\& \\$x\\textasciicircum{}2\\$};\n" +
    "\\end{tikzpicture}\n";
  assert.equal(drawing(shapes), expected);
});
