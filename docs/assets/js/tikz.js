/* Service layer: turn a validated drawing into TikZ code. No server needed. */

const PT_PER_CM = 28.4528;
const NAMED = { "#000000": "black", "#ffffff": "white" };
const ESCAPES = {
  "\\": "\\textbackslash{}", "&": "\\&", "%": "\\%", "$": "\\$", "#": "\\#",
  "_": "\\_", "{": "\\{", "}": "\\}", "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
};

export function escapeLatex(value) {
  return [...value].map((ch) => ESCAPES[ch] ?? ch).join("").replace(/\n/g, "\\\\ ");
}

export function num(value) {
  // Python (the old server) rounds exact ties to even. Match it so the
  // static site produces the same TikZ numbers as the Python version did.
  const scaled = value * 100;
  let rounded;
  if (Number.isFinite(scaled) && Math.abs(scaled - Math.trunc(scaled)) === 0.5) {
    const lower = Math.floor(scaled);
    const even = lower % 2 === 0 ? lower : lower + 1;
    rounded = (even / 100).toFixed(2);
  } else {
    rounded = value.toFixed(2);
  }
  const s = rounded.replace(/0+$/, "").replace(/\.$/, "");
  return s === "-0" || s === "" ? "0" : s;
}

class Context {
  constructor(drawing) {
    this.height = drawing.height;
    this.scale = drawing.px_per_cm;
    this.colors = new Map();
    this.usesArrows = false;
  }

  pt(px) { return px * PT_PER_CM / this.scale; }
  cm(px) { return px / this.scale; }

  pos(x, y) {
    return `(${num(x / this.scale)},${num((this.height - y) / this.scale)})`;
  }

  color(value) {
    const key = value.toLowerCase();
    if (NAMED[key]) return NAMED[key];
    if (!this.colors.has(key)) this.colors.set(key, `c${key.slice(1)}`);
    return this.colors.get(key);
  }
}

function options(shape, ctx, { fill, stroke = true }) {
  const opts = [];
  if (stroke && shape.stroke) {
    opts.push(`draw=${ctx.color(shape.stroke)}`);
    opts.push(`line width=${num(ctx.pt(shape.stroke_width))}pt`);
    if (shape.dash !== "solid") opts.push(shape.dash);
  }
  if (fill && shape.fill) opts.push(`fill=${ctx.color(shape.fill)}`);
  if (shape.opacity < 1) opts.push(`opacity=${num(shape.opacity)}`);
  return opts;
}

function arrowOption(shape, ctx) {
  if (shape.arrow === "none") return null;
  ctx.usesArrows = true;
  const head = "{Stealth}";
  return { end: `-${head}`, start: `${head}-`, both: `${head}-${head}` }[shape.arrow];
}

function command(shape, opts, body) {
  const cmd = shape.stroke ? "draw" : "fill";
  return opts.length ? `\\${cmd}[${opts.join(", ")}] ${body};` : `\\${cmd} ${body};`;
}

export function shapeToTikz(shape, ctx) {
  if (shape.type === "text") {
    const nodeOpts = ["anchor=north west", "inner sep=0"];
    if (shape.stroke) nodeOpts.push(`text=${ctx.color(shape.stroke)}`);
    const size = ctx.pt(shape.font_size);
    nodeOpts.push(`font=\\fontsize{${num(size)}pt}{${num(size * 1.2)}pt}\\selectfont`);
    if (shape.opacity < 1) nodeOpts.push(`opacity=${num(shape.opacity)}`);
    const value = shape.raw ? shape.text : escapeLatex(shape.text);
    return `\\node[${nodeOpts.join(", ")}] at ${ctx.pos(shape.x, shape.y)} {${value}};`;
  }

  if (shape.type === "line") {
    const opts = options(shape, ctx, { fill: false });
    const arrow = arrowOption(shape, ctx);
    if (arrow) opts.unshift(arrow);
    if (!shape.stroke) return null;
    const pts = [];
    for (let i = 0; i < shape.points.length; i += 2) {
      pts.push(ctx.pos(shape.points[i], shape.points[i + 1]));
    }
    return command(shape, opts, pts.join(" -- "));
  }

  if (!shape.stroke && !shape.fill) return null;
  const opts = options(shape, ctx, { fill: true });
  let body;
  if (shape.type === "rect") {
    if (shape.corner_radius > 0) opts.push(`rounded corners=${num(ctx.cm(shape.corner_radius))}cm`);
    body = `${ctx.pos(shape.x, shape.y)} rectangle ${ctx.pos(shape.x + shape.w, shape.y + shape.h)}`;
  } else if (shape.type === "circle") {
    body = `${ctx.pos(shape.cx, shape.cy)} circle (${num(ctx.cm(shape.r))})`;
  } else if (shape.type === "ellipse") {
    body = `${ctx.pos(shape.cx, shape.cy)} ellipse (${num(ctx.cm(shape.rx))} and ${num(ctx.cm(shape.ry))})`;
  } else {
    const pts = [];
    for (let i = 0; i < shape.points.length; i += 2) {
      pts.push(ctx.pos(shape.points[i], shape.points[i + 1]));
    }
    if (shape.corner_radius > 0) opts.push(`rounded corners=${num(ctx.cm(shape.corner_radius))}cm`);
    body = `${pts.join(" -- ")} -- cycle`;
  }
  return command(shape, opts, body);
}

export function generateTikz(drawing) {
  const ctx = new Context(drawing);
  const lines = [];
  for (const shape of drawing.shapes) {
    const line = shapeToTikz(shape, ctx);
    if (line) lines.push(line);
  }
  const colorDefs = [...ctx.colors].map(([key, name]) =>
    `\\definecolor{${name}}{HTML}{${key.slice(1).toUpperCase()}}`);
  const body = [...colorDefs, ...lines];
  const inner = body.map((line) => `  ${line}`).join("\n");
  const picture = body.length
    ? `\\begin{tikzpicture}\n${inner}\n\\end{tikzpicture}`
    : "\\begin{tikzpicture}\n\\end{tikzpicture}";
  const lib = ctx.usesArrows ? "\\usetikzlibrary{arrows.meta}" : "";

  if (drawing.mode === "document") {
    const head = ["\\documentclass[tikz,border=5pt]{standalone}"];
    if (lib) head.push(lib);
    return `${head.join("\n")}\n\\begin{document}\n${picture}\n\\end{document}\n`;
  }
  const preamble = `% Preamble: \\usepackage{tikz}${lib ? ` ${lib}` : ""}`;
  return `${preamble}\n${picture}\n`;
}
