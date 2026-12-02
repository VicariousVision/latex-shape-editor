/* Controller: tools, selection, history and the TikZ preview. */

import { validateDrawing } from "./model.js";
import { generateTikz } from "./tikz.js";
import * as Shapes from "./shapes.js";

const cfg = { width: 800, height: 600, pxPerCm: 40 };
const GRID = cfg.pxPerCm / 2;
const $ = (id) => document.getElementById(id);

const stage = new Konva.Stage({ container: "stage", width: cfg.width, height: cfg.height });
const gridLayer = new Konva.Layer({ listening: false });
const layer = new Konva.Layer();
stage.add(gridLayer, layer);
const transformer = new Konva.Transformer({ rotateEnabled: false, ignoreStroke: true });
layer.add(transformer);

for (let x = 0; x <= cfg.width; x += GRID) {
  const major = x % cfg.pxPerCm === 0;
  gridLayer.add(new Konva.Line({ points: [x, 0, x, cfg.height], stroke: major ? "#d1d5db" : "#eef0f3", strokeWidth: 1 }));
}
for (let y = 0; y <= cfg.height; y += GRID) {
  const major = y % cfg.pxPerCm === 0;
  gridLayer.add(new Konva.Line({ points: [0, y, cfg.width, y], stroke: major ? "#d1d5db" : "#eef0f3", strokeWidth: 1 }));
}

let tool = "select";
let selected = null;
let drawing = null;
let uidCounter = 0;
let history = [];
let hIndex = -1;

const snapOn = () => $("o-snap").checked;
const snap = (value) => (snapOn() ? Math.round(value / GRID) * GRID : value);
const pointer = () => {
  const p = stage.getPointerPosition();
  return { x: snap(p.x), y: snap(p.y) };
};
const nodes = () => layer.getChildren((node) => node !== transformer);
const mode = () => document.querySelector("input[name=mode]:checked").value;
const status = (message) => { $("status").textContent = message; };

/* ---- panel <-> style ---- */
function readPanel() {
  return {
    stroke: $("p-stroke-on").checked ? $("p-stroke").value : null,
    fill: $("p-fill-on").checked ? $("p-fill").value : null,
    stroke_width: parseFloat($("p-width").value),
    dash: $("p-dash").value,
    arrow: $("p-arrow").value,
    opacity: parseFloat($("p-opacity").value),
    corner_radius: parseFloat($("p-corner").value),
    text: $("p-text").value,
    raw: $("p-raw").checked,
    font_size: parseFloat($("p-font").value),
  };
}

function writePanel(style) {
  $("p-stroke-on").checked = !!style.stroke;
  if (style.stroke) $("p-stroke").value = style.stroke;
  $("p-fill-on").checked = !!style.fill;
  if (style.fill) $("p-fill").value = style.fill;
  $("p-width").value = style.stroke_width;
  $("p-dash").value = style.dash;
  $("p-arrow").value = style.arrow;
  $("p-opacity").value = style.opacity;
  $("p-corner").value = style.corner_radius;
  $("p-text").value = style.text;
  $("p-raw").checked = style.raw;
  $("p-font").value = style.font_size;
}

/* ---- selection ---- */
function select(node) {
  selected = node;
  if (!node) {
    transformer.nodes([]);
    return;
  }
  const type = node.getAttr("stype");
  transformer.nodes([node]);
  transformer.keepRatio(type === "circle" || type === "text");
  transformer.enabledAnchors(type === "circle" || type === "text"
    ? ["top-left", "top-right", "bottom-left", "bottom-right"]
    : ["top-left", "top-center", "top-right", "middle-left", "middle-right", "bottom-left", "bottom-center", "bottom-right"]);
  if (type === "line" || type === "polygon") transformer.enabledAnchors([]);
  writePanel(node.getAttr("meta"));
}

function wire(node) {
  node.on("mousedown touchstart", (event) => {
    if (tool !== "select") return;
    event.cancelBubble = true;
    select(node);
  });
  node.on("dragmove", () => {
    if (!snapOn()) return;
    node.position({ x: snap(node.x()), y: snap(node.y()) });
  });
  node.on("dragend transformend", () => { Shapes.bake(node); commit(); });
  node.draggable(tool === "select");
}

function setTool(name) {
  if (drawing && drawing.type === "polygon") cancelDrawing();
  tool = name;
  document.querySelectorAll(".tool").forEach((button) =>
    button.classList.toggle("active", button.dataset.tool === name));
  nodes().forEach((node) => node.draggable(name === "select"));
  stage.container().style.cursor = name === "select" ? "default" : "crosshair";
  if (name !== "select") select(null);
  if (name === "arrow") $("p-arrow").value = "end";
  else if (name === "line") $("p-arrow").value = "none";
}

/* ---- creating shapes ---- */
function newShape(type, geometry) {
  const style = readPanel();
  if (type === "line") style.fill = null;
  if (type === "text") {
    style.fill = null;
    style.text = style.text || "Text";
  }
  const node = Shapes.create({ id: "s" + ++uidCounter, type, ...style, ...geometry });
  wire(node);
  layer.add(node);
  transformer.moveToTop();
  return node;
}

function cancelDrawing() {
  if (drawing) drawing.node.destroy();
  drawing = null;
}

function finishPolygon() {
  if (!drawing || drawing.type !== "polygon") return;
  const pts = drawing.node.points().slice(0, -2);
  drawing.node.destroy();
  drawing = null;
  if (pts.length >= 6) {
    const node = newShape("polygon", { points: pts });
    commit();
    setTool("select");
    select(node);
  }
}

stage.on("mousedown touchstart", (event) => {
  if (event.target.getParent() && event.target.getParent().className === "Transformer") return;
  if (tool === "select") {
    if (event.target === stage || !event.target.getAttr("uid")) select(null);
    return;
  }
  const p = pointer();
  if (tool === "text") {
    const node = newShape("text", { x: p.x, y: p.y });
    commit();
    setTool("select");
    select(node);
    $("p-text").focus();
    $("p-text").select();
    return;
  }
  if (tool === "polygon") {
    if (!drawing) {
      const node = newShape("polygon", { points: [p.x, p.y, p.x, p.y] });
      node.closed(false);
      drawing = { node, type: "polygon" };
    } else {
      drawing.node.points([...drawing.node.points(), p.x, p.y]);
    }
    return;
  }
  const type = tool === "arrow" ? "line" : tool;
  const geometry = {
    line: { points: [p.x, p.y, p.x, p.y] },
    rect: { x: p.x, y: p.y, w: 0, h: 0 },
    circle: { cx: p.x, cy: p.y, r: 0 },
    ellipse: { cx: p.x, cy: p.y, rx: 0, ry: 0 },
  }[type];
  const node = newShape(type, geometry);
  if (tool === "arrow") {
    const style = node.getAttr("meta");
    style.arrow = "end";
    Shapes.applyStyle(node, style);
  }
  drawing = { node, type, start: p };
});

stage.on("mousemove touchmove", () => {
  if (!drawing) return;
  const p = pointer();
  const { node, type, start } = drawing;
  if (type === "polygon") {
    const pts = node.points().slice(0, -2);
    node.points([...pts, p.x, p.y]);
  } else if (type === "line") node.points([start.x, start.y, p.x, p.y]);
  else if (type === "rect") {
    node.setAttrs({
      x: Math.min(start.x, p.x), y: Math.min(start.y, p.y),
      width: Math.abs(p.x - start.x), height: Math.abs(p.y - start.y),
    });
  } else if (type === "circle") node.radius(Math.hypot(p.x - start.x, p.y - start.y));
  else if (type === "ellipse") {
    node.setAttrs({ radiusX: Math.abs(p.x - start.x), radiusY: Math.abs(p.y - start.y) });
  }
});

stage.on("mouseup touchend", () => {
  if (!drawing || drawing.type === "polygon") return;
  const { node, type } = drawing;
  drawing = null;
  const tiny = (type === "line" && Math.hypot(
    node.points()[2] - node.points()[0], node.points()[3] - node.points()[1]) < 3)
    || (type === "rect" && (node.width() < 3 || node.height() < 3))
    || (type === "circle" && node.radius() < 3)
    || (type === "ellipse" && (node.radiusX() < 3 || node.radiusY() < 3));
  if (tiny) {
    node.destroy();
    return;
  }
  commit();
  setTool("select");
  select(node);
});
stage.on("dblclick dbltap", finishPolygon);

/* ---- history and TikZ ---- */
const snapshot = () => JSON.stringify(nodes().map(Shapes.serialize));

function currentDrawing(shapes = nodes().map(Shapes.serialize)) {
  return validateDrawing({ shapes, height: cfg.height, px_per_cm: cfg.pxPerCm, mode: mode() });
}

function commit() {
  const snap = snapshot();
  if (history[hIndex] !== snap) {
    history = history.slice(0, hIndex + 1);
    history.push(snap);
    hIndex = history.length - 1;
  }
  refreshCode();
}

function restore(snap) {
  const parsed = JSON.parse(snap);
  const valid = validateDrawing({ shapes: parsed, height: cfg.height, px_per_cm: cfg.pxPerCm });
  drawing = null;
  select(null);
  nodes().forEach((node) => node.destroy());
  for (const shape of valid.shapes) {
    const node = Shapes.create(shape);
    wire(node);
    layer.add(node);
    const n = parseInt(String(shape.id).replace(/\D/g, ""), 10);
    if (n > uidCounter) uidCounter = n;
  }
  transformer.moveToTop();
  refreshCode();
}

const undo = () => { if (hIndex > 0) restore(history[--hIndex]); };
const redo = () => { if (hIndex < history.length - 1) restore(history[++hIndex]); };

function refreshCode() {
  try {
    $("code").value = generateTikz(currentDrawing());
    status("");
  } catch (error) {
    status("Could not make code: " + error.message);
  }
}

/* ---- UI wiring ---- */
document.querySelectorAll(".tool").forEach((button) =>
  button.addEventListener("click", () => setTool(button.dataset.tool)));

document.querySelectorAll("#tools input, #tools select").forEach((element) => {
  if (element.id === "o-snap") return;
  element.addEventListener("input", () => {
    if (!selected) return;
    const type = selected.getAttr("stype");
    const next = readPanel();
    const meta = { ...selected.getAttr("meta") };
    for (const key of Object.keys(next)) {
      if (["text", "raw", "font_size"].includes(key) && type !== "text") continue;
      if (key === "arrow" && type !== "line") continue;
      if (key === "corner_radius" && type !== "rect" && type !== "polygon") continue;
      if (key === "fill" && (type === "line" || type === "text")) continue;
      meta[key] = next[key];
    }
    Shapes.applyStyle(selected, meta);
    commit();
  });
});

$("b-undo").onclick = undo;
$("b-redo").onclick = redo;
$("b-front").onclick = () => {
  if (selected) {
    selected.moveToTop();
    transformer.moveToTop();
    commit();
  }
};
$("b-back").onclick = () => {
  if (selected) {
    selected.moveToBottom();
    commit();
  }
};
$("b-delete").onclick = deleteSelected;
$("b-clear").onclick = () => {
  drawing = null;
  select(null);
  nodes().forEach((node) => node.destroy());
  commit();
};
document.querySelectorAll("input[name=mode]").forEach((radio) =>
  radio.addEventListener("change", refreshCode));

function deleteSelected() {
  if (!selected) return;
  const node = selected;
  select(null);
  node.destroy();
  commit();
}

$("b-copy").onclick = async () => {
  const text = $("code").value;
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    $("code").select();
    document.execCommand("copy");
  }
  status("Copied.");
};

function download(name, text, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

$("b-download").onclick = () => download("drawing.tex", $("code").value, "text/x-tex");
$("b-save").onclick = () => download("drawing.json", JSON.stringify({
  version: 1,
  height: cfg.height,
  px_per_cm: cfg.pxPerCm,
  shapes: JSON.parse(snapshot()),
}, null, 2), "application/json");
$("b-load").onclick = () => $("f-load").click();
$("f-load").onchange = async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data || !Array.isArray(data.shapes)) throw new Error("the file has no shapes list");
    restore(JSON.stringify(data.shapes));
    commit();
    status("Drawing loaded.");
  } catch (error) {
    status("Could not load file: " + error.message);
  }
};

window.addEventListener("keydown", (event) => {
  const active = document.activeElement;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)
    && active.type !== "checkbox" && active.type !== "range";
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
    event.preventDefault();
    if (event.shiftKey) redo(); else undo();
    return;
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
    event.preventDefault();
    redo();
    return;
  }
  if (typing) return;
  if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();
    deleteSelected();
  } else if (event.key === "Enter") finishPolygon();
  else if (event.key === "Escape") {
    cancelDrawing();
    setTool("select");
    select(null);
  } else {
    const keys = { v: "select", l: "line", a: "arrow", r: "rect", c: "circle", e: "ellipse", p: "polygon", t: "text" };
    const next = keys[event.key.toLowerCase()];
    if (!event.ctrlKey && !event.metaKey && next) setTool(next);
  }
});

commit();
window.__editor = { nodes, snapshot, restore, getCode: () => $("code").value };
