/* Konva adapter: build canvas nodes from model JSON and read them back. */

const STYLE_KEYS = ["stroke", "fill", "stroke_width", "dash", "opacity",
                    "corner_radius", "arrow", "text", "raw", "font_size"];
const DASH = { solid: [], dashed: [10, 6], dotted: [2, 5] };
const K = () => globalThis.Konva;

export function defaultStyle() {
  return { stroke: "#000000", fill: null, stroke_width: 2, dash: "solid", opacity: 1,
           corner_radius: 0, arrow: "none", text: "Text", raw: false, font_size: 16 };
}

export function applyStyle(node, style) {
  node.setAttr("meta", style);
  node.opacity(style.opacity);
  const type = node.getAttr("stype");
  if (type === "text") {
    node.fill(style.stroke || "#000000");
    node.text(style.text || " ");
    node.fontSize(style.font_size);
    return;
  }
  node.stroke(style.stroke || null);
  node.strokeWidth(style.stroke_width);
  node.dash(DASH[style.dash] || []);
  if (type === "line") {
    node.fill(style.stroke || "#000000");
    const head = style.arrow !== "none" ? 8 + style.stroke_width : 0;
    node.pointerLength(head);
    node.pointerWidth(head);
    node.pointerAtEnding(style.arrow === "end" || style.arrow === "both");
    node.pointerAtBeginning(style.arrow === "start" || style.arrow === "both");
  } else {
    node.fill(style.fill || null);
    if (type === "rect") node.cornerRadius(style.corner_radius);
    if (type === "polygon") node.lineJoin(style.corner_radius > 0 ? "round" : "miter");
  }
}

export function create(json) {
  const Konva = K();
  const common = { strokeScaleEnabled: false, hitStrokeWidth: 12 };
  let node;
  switch (json.type) {
    case "rect":
      node = new Konva.Rect({ ...common, x: json.x, y: json.y, width: json.w, height: json.h }); break;
    case "circle":
      node = new Konva.Circle({ ...common, x: json.cx, y: json.cy, radius: json.r }); break;
    case "ellipse":
      node = new Konva.Ellipse({ ...common, x: json.cx, y: json.cy, radiusX: json.rx, radiusY: json.ry }); break;
    case "line":
      node = new Konva.Arrow({ ...common, points: json.points.slice() }); break;
    case "polygon":
      node = new Konva.Line({ ...common, points: json.points.slice(), closed: true }); break;
    case "text":
      node = new Konva.Text({ x: json.x, y: json.y }); break;
    default: throw new Error("unknown shape " + json.type);
  }
  node.setAttr("uid", json.id);
  node.setAttr("stype", json.type);
  const defaults = defaultStyle();
  const style = {};
  for (const key of STYLE_KEYS) style[key] = json[key] !== undefined ? json[key] : defaults[key];
  applyStyle(node, style);
  return node;
}

/* Fold drag offsets and scale handles into the geometry. */
export function bake(node) {
  const type = node.getAttr("stype");
  const sx = node.scaleX();
  const sy = node.scaleY();
  if (type === "rect") node.setAttrs({ width: node.width() * sx, height: node.height() * sy });
  else if (type === "circle") node.radius(node.radius() * sx);
  else if (type === "ellipse") node.setAttrs({ radiusX: node.radiusX() * sx, radiusY: node.radiusY() * sy });
  else if (type === "text") node.fontSize(node.fontSize() * sy);
  else if (type === "line" || type === "polygon") {
    const pts = node.points().slice();
    for (let i = 0; i < pts.length; i += 2) {
      pts[i] = node.x() + pts[i] * sx;
      pts[i + 1] = node.y() + pts[i + 1] * sy;
    }
    node.points(pts);
    node.position({ x: 0, y: 0 });
  }
  node.scale({ x: 1, y: 1 });
  if (type === "text") node.getAttr("meta").font_size = node.fontSize();
}

export function serialize(node) {
  bake(node);
  const type = node.getAttr("stype");
  const out = { id: node.getAttr("uid"), type, ...node.getAttr("meta") };
  if (type === "rect") Object.assign(out, { x: node.x(), y: node.y(), w: node.width(), h: node.height() });
  else if (type === "circle") Object.assign(out, { cx: node.x(), cy: node.y(), r: node.radius() });
  else if (type === "ellipse") Object.assign(out, { cx: node.x(), cy: node.y(), rx: node.radiusX(), ry: node.radiusY() });
  else if (type === "text") Object.assign(out, { x: node.x(), y: node.y() });
  else out.points = node.points().slice();
  return out;
}
