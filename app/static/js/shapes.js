/* Shape factory: builds Konva nodes from model JSON and reads them back.
 * The JSON matches app/models/shapes.py (snake_case, pixel units). */
(function () {
  const STYLE_KEYS = ["stroke", "fill", "stroke_width", "dash", "opacity",
                      "corner_radius", "arrow", "text", "raw", "font_size"];
  const DASH = { solid: [], dashed: [10, 6], dotted: [2, 5] };

  function defaultStyle() {
    return { stroke: "#000000", fill: null, stroke_width: 2, dash: "solid", opacity: 1,
             corner_radius: 0, arrow: "none", text: "Text", raw: false, font_size: 16 };
  }

  function applyStyle(node, s) {
    node.setAttr("meta", s);
    node.opacity(s.opacity);
    const t = node.getAttr("stype");
    if (t === "text") {
      node.fill(s.stroke || "#000000");
      node.text(s.text || " ");
      node.fontSize(s.font_size);
      return;
    }
    node.stroke(s.stroke || null);
    node.strokeWidth(s.stroke_width);
    node.dash(DASH[s.dash] || []);
    if (t === "line") {
      node.fill(s.stroke || "#000000"); // arrow head colour
      const head = s.arrow !== "none" ? 8 + s.stroke_width : 0;
      node.pointerLength(head);
      node.pointerWidth(head);
      node.pointerAtEnding(s.arrow === "end" || s.arrow === "both");
      node.pointerAtBeginning(s.arrow === "start" || s.arrow === "both");
    } else {
      node.fill(s.fill || null);
      if (t === "rect") node.cornerRadius(s.corner_radius);
      if (t === "polygon") node.lineJoin(s.corner_radius > 0 ? "round" : "miter");
    }
  }

  function create(json) {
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
    const style = {};
    STYLE_KEYS.forEach((k) => { style[k] = json[k] !== undefined ? json[k] : defaultStyle()[k]; });
    applyStyle(node, style);
    return node;
  }

  /* Fold scale (and drag offset for point shapes) into the geometry. */
  function bake(node) {
    const t = node.getAttr("stype");
    const sx = node.scaleX(), sy = node.scaleY();
    if (t === "rect") node.setAttrs({ width: node.width() * sx, height: node.height() * sy });
    else if (t === "circle") node.radius(node.radius() * sx);
    else if (t === "ellipse") node.setAttrs({ radiusX: node.radiusX() * sx, radiusY: node.radiusY() * sy });
    else if (t === "text") node.fontSize(node.fontSize() * sy);
    else if (t === "line" || t === "polygon") {
      const p = node.points().slice();
      for (let i = 0; i < p.length; i += 2) { p[i] = node.x() + p[i] * sx; p[i + 1] = node.y() + p[i + 1] * sy; }
      node.points(p);
      node.position({ x: 0, y: 0 });
    }
    node.scale({ x: 1, y: 1 });
    if (t === "text") node.getAttr("meta").font_size = node.fontSize();
  }

  function serialize(node) {
    bake(node);
    const t = node.getAttr("stype");
    const out = { id: node.getAttr("uid"), type: t, ...node.getAttr("meta") };
    if (t === "rect") Object.assign(out, { x: node.x(), y: node.y(), w: node.width(), h: node.height() });
    else if (t === "circle") Object.assign(out, { cx: node.x(), cy: node.y(), r: node.radius() });
    else if (t === "ellipse") Object.assign(out, { cx: node.x(), cy: node.y(), rx: node.radiusX(), ry: node.radiusY() });
    else if (t === "text") Object.assign(out, { x: node.x(), y: node.y() });
    else out.points = node.points().slice();
    return out;
  }

  window.Shapes = { create, serialize, applyStyle, defaultStyle, bake };
})();
