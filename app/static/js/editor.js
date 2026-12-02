/* Editor controller: tools, selection, history and the call to the Python API. */
(function () {
  const cfg = window.EDITOR_CONFIG;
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
  let drawing = null; // {node, type, start}
  let uidCounter = 0;
  let history = [], hIndex = -1;
  let codeSeq = 0, codeTimer = null;

  const snapOn = () => $("o-snap").checked;
  const snap = (v) => (snapOn() ? Math.round(v / GRID) * GRID : v);
  const pointer = () => { const p = stage.getPointerPosition(); return { x: snap(p.x), y: snap(p.y) }; };
  const nodes = () => layer.getChildren((n) => n !== transformer);
  const mode = () => document.querySelector("input[name=mode]:checked").value;
  const status = (msg) => { $("status").textContent = msg; };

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
  function writePanel(s) {
    $("p-stroke-on").checked = !!s.stroke;
    if (s.stroke) $("p-stroke").value = s.stroke;
    $("p-fill-on").checked = !!s.fill;
    if (s.fill) $("p-fill").value = s.fill;
    $("p-width").value = s.stroke_width;
    $("p-dash").value = s.dash;
    $("p-arrow").value = s.arrow;
    $("p-opacity").value = s.opacity;
    $("p-corner").value = s.corner_radius;
    $("p-text").value = s.text;
    $("p-raw").checked = s.raw;
    $("p-font").value = s.font_size;
  }

  /* ---- selection ---- */
  function select(node) {
    selected = node;
    if (!node) { transformer.nodes([]); return; }
    const t = node.getAttr("stype");
    transformer.nodes([node]);
    transformer.keepRatio(t === "circle" || t === "text");
    transformer.enabledAnchors(t === "circle" || t === "text"
      ? ["top-left", "top-right", "bottom-left", "bottom-right"]
      : ["top-left", "top-center", "top-right", "middle-left", "middle-right", "bottom-left", "bottom-center", "bottom-right"]);
    if (t === "line" || t === "polygon") transformer.enabledAnchors([]);
    writePanel(node.getAttr("meta"));
  }

  function wire(node) {
    node.on("mousedown touchstart", (e) => {
      if (tool !== "select") return;
      e.cancelBubble = true;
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
    document.querySelectorAll(".tool").forEach((b) => b.classList.toggle("active", b.dataset.tool === name));
    nodes().forEach((n) => n.draggable(name === "select"));
    stage.container().style.cursor = name === "select" ? "default" : "crosshair";
    if (name !== "select") select(null);
    if (name === "arrow") { $("p-arrow").value = "end"; } else if (name === "line") { $("p-arrow").value = "none"; }
  }

  /* ---- creating shapes ---- */
  function newShape(type, geom) {
    const style = readPanel();
    if (type === "line") { style.fill = null; }
    if (type === "text") { style.fill = null; style.text = style.text || "Text"; }
    const node = Shapes.create({ id: "s" + ++uidCounter, type, ...style, ...geom });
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
    const p = drawing.node.points().slice(0, -2); // drop the live cursor point
    drawing.node.destroy();
    drawing = null;
    if (p.length >= 6) {
      const node = newShape("polygon", { points: p });
      commit();
      setTool("select");
      select(node);
    }
  }

  stage.on("mousedown touchstart", (e) => {
    if (e.target.getParent() && e.target.getParent().className === "Transformer") return;
    if (tool === "select") { if (e.target === stage || !e.target.getAttr("uid")) select(null); return; }
    const p = pointer();
    if (tool === "text") {
      const node = newShape("text", { x: p.x, y: p.y });
      commit();
      setTool("select");
      select(node);
      $("p-text").focus(); $("p-text").select();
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
    const geom = {
      line: { points: [p.x, p.y, p.x, p.y] },
      rect: { x: p.x, y: p.y, w: 0, h: 0 },
      circle: { cx: p.x, cy: p.y, r: 0 },
      ellipse: { cx: p.x, cy: p.y, rx: 0, ry: 0 },
    }[type];
    const node = newShape(type, geom);
    if (tool === "arrow") { const s = node.getAttr("meta"); s.arrow = "end"; Shapes.applyStyle(node, s); }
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
    else if (type === "rect") node.setAttrs({ x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), width: Math.abs(p.x - start.x), height: Math.abs(p.y - start.y) });
    else if (type === "circle") node.radius(Math.hypot(p.x - start.x, p.y - start.y));
    else if (type === "ellipse") node.setAttrs({ radiusX: Math.abs(p.x - start.x), radiusY: Math.abs(p.y - start.y) });
  });

  stage.on("mouseup touchend", () => {
    if (!drawing || drawing.type === "polygon") return;
    const { node, type } = drawing;
    drawing = null;
    const tiny = (type === "line" && Math.hypot(...[0, 1].map((i) => node.points()[i + 2] - node.points()[i])) < 3)
      || (type === "rect" && (node.width() < 3 || node.height() < 3))
      || (type === "circle" && node.radius() < 3)
      || (type === "ellipse" && (node.radiusX() < 3 || node.radiusY() < 3));
    if (tiny) { node.destroy(); return; }
    commit();
    setTool("select");
    select(node);
  });
  stage.on("dblclick dbltap", finishPolygon);

  /* ---- history and code ---- */
  const snapshot = () => JSON.stringify(nodes().map(Shapes.serialize));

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
    select(null);
    nodes().forEach((n) => n.destroy());
    JSON.parse(snap).forEach((j) => {
      const node = Shapes.create(j);
      wire(node);
      layer.add(node);
      const n = parseInt(String(j.id).replace(/\D/g, ""), 10);
      if (n > uidCounter) uidCounter = n;
    });
    transformer.moveToTop();
    refreshCode();
  }
  const undo = () => { if (hIndex > 0) restore(history[--hIndex]); };
  const redo = () => { if (hIndex < history.length - 1) restore(history[++hIndex]); };

  function refreshCode() {
    clearTimeout(codeTimer);
    codeTimer = setTimeout(async () => {
      const seq = ++codeSeq;
      try {
        const res = await fetch("/api/tikz", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ shapes: nodes().map(Shapes.serialize), height: cfg.height, px_per_cm: cfg.pxPerCm, mode: mode() }),
        });
        if (!res.ok) throw new Error("server said " + res.status);
        const data = await res.json();
        if (seq === codeSeq) { $("code").value = data.code; status(""); }
      } catch (err) {
        if (seq === codeSeq) status("Could not make code: " + err.message);
      }
    }, 100);
  }

  /* ---- UI wiring ---- */
  document.querySelectorAll(".tool").forEach((b) => b.addEventListener("click", () => setTool(b.dataset.tool)));

  document.querySelectorAll("#tools input, #tools select").forEach((el) => {
    if (el.id === "o-snap") return;
    el.addEventListener("input", () => {
      if (!selected) return;
      const t = selected.getAttr("stype");
      const next = readPanel();
      const meta = { ...selected.getAttr("meta") };
      Object.keys(next).forEach((k) => {
        if ((k === "text" || k === "raw" || k === "font_size") && t !== "text") return;
        if (k === "arrow" && t !== "line") return;
        if (k === "corner_radius" && t !== "rect" && t !== "polygon") return;
        if (k === "fill" && (t === "line" || t === "text")) return;
        meta[k] = next[k];
      });
      Shapes.applyStyle(selected, meta);
      commit();
    });
  });

  $("b-undo").onclick = undo;
  $("b-redo").onclick = redo;
  $("b-front").onclick = () => { if (selected) { selected.moveToTop(); transformer.moveToTop(); commit(); } };
  $("b-back").onclick = () => { if (selected) { selected.moveToBottom(); commit(); } };
  $("b-delete").onclick = deleteSelected;
  $("b-clear").onclick = () => { select(null); nodes().forEach((n) => n.destroy()); commit(); };
  document.querySelectorAll("input[name=mode]").forEach((r) => r.addEventListener("change", refreshCode));

  function deleteSelected() {
    if (!selected) return;
    const n = selected;
    select(null);
    n.destroy();
    commit();
  }

  $("b-copy").onclick = async () => {
    const text = $("code").value;
    try { await navigator.clipboard.writeText(text); }
    catch (e) { $("code").select(); document.execCommand("copy"); }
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
  $("b-save").onclick = () => download("drawing.json", JSON.stringify({ version: 1, shapes: JSON.parse(snapshot()) }, null, 2), "application/json");
  $("b-load").onclick = () => $("f-load").click();
  $("f-load").onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      restore(JSON.stringify(data.shapes));
      commit();
    } catch (err) { status("Could not load file: " + err.message); }
  };

  window.addEventListener("keydown", (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && document.activeElement.type !== "checkbox" && document.activeElement.type !== "range";
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
    if (typing) return;
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); deleteSelected(); }
    else if (e.key === "Enter") finishPolygon();
    else if (e.key === "Escape") { cancelDrawing(); setTool("select"); select(null); }
    else {
      const map = { v: "select", l: "line", a: "arrow", r: "rect", c: "circle", e: "ellipse", p: "polygon", t: "text" };
      if (!e.ctrlKey && !e.metaKey && map[e.key.toLowerCase()]) setTool(map[e.key.toLowerCase()]);
    }
  });

  commit();
  window.__editor = { nodes, snapshot, restore }; // handy for debugging in the console
})();
