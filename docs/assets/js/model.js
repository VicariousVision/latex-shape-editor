/* Model layer: validate JSON and fill defaults, like the Pydantic models did. */

export const SHAPE_TYPES = ["line", "rect", "circle", "ellipse", "polygon", "text"];
const DASH_STYLES = ["solid", "dashed", "dotted"];
const ARROW_STYLES = ["none", "end", "start", "both"];
const COLOR = /^#[0-9a-fA-F]{6}$/;
const REQUIRED = {
  rect: ["x", "y", "w", "h"],
  circle: ["cx", "cy", "r"],
  ellipse: ["cx", "cy", "rx", "ry"],
  text: ["x", "y"],
};

export class ValidationError extends Error {
  constructor(path, message) {
    super(`${path}: ${message}`);
    this.name = "ValidationError";
    this.path = path;
  }
}

const fail = (path, message) => { throw new ValidationError(path, message); };
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

function number(value, path, { min = -Infinity, max = Infinity, exclusiveMin = false, fallback } = {}) {
  if (value === undefined || value === null) {
    if (fallback !== undefined) return fallback;
    fail(path, "is required");
  }
  if (typeof value !== "number" || !Number.isFinite(value)) fail(path, "must be a finite number");
  if (exclusiveMin ? value <= min : value < min) fail(path, `must be greater than ${min}`);
  if (value > max) fail(path, `must be at most ${max}`);
  return value;
}

function optionalNumber(value, path) {
  return value === undefined || value === null ? null : number(value, path);
}

function text(value, path, max, fallback) {
  if (value === undefined) return fallback;
  if (typeof value !== "string") fail(path, "must be text");
  if (value.length > max) fail(path, `must be at most ${max} characters`);
  return value;
}

function color(value, path, fallback) {
  if (value === undefined) return fallback;
  if (value === null) return null;
  if (typeof value !== "string" || !COLOR.test(value)) fail(path, "must be a colour like #1a2b3c");
  return value;
}

function choice(value, path, allowed, fallback) {
  if (value === undefined) return fallback;
  if (!allowed.includes(value)) fail(path, `must be one of ${allowed.join(", ")}`);
  return value;
}

function boolean(value, path, fallback) {
  if (value === undefined) return fallback;
  if (typeof value !== "boolean") fail(path, "must be true or false");
  return value;
}

function points(value, path) {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value)) fail(path, "must be a list of numbers");
  if (value.length > 4000) fail(path, "has too many points");
  return value.map((point, index) => number(point, `${path}[${index}]`));
}

export function validateShape(value, path = "shape") {
  if (!isObject(value)) fail(path, "must be an object");
  const id = text(value.id, `${path}.id`, 64, undefined);
  if (id === undefined) fail(`${path}.id`, "is required");
  if (typeof value.type !== "string") fail(`${path}.type`, "is required");
  const type = choice(value.type, `${path}.type`, SHAPE_TYPES, undefined);

  const shape = {
    id,
    type,
    stroke: color(value.stroke, `${path}.stroke`, "#000000"),
    fill: color(value.fill, `${path}.fill`, null),
    stroke_width: number(value.stroke_width, `${path}.stroke_width`, { min: 0, max: 100, fallback: 2 }),
    dash: choice(value.dash, `${path}.dash`, DASH_STYLES, "solid"),
    opacity: number(value.opacity, `${path}.opacity`, { min: 0, max: 1, fallback: 1 }),
    corner_radius: number(value.corner_radius, `${path}.corner_radius`, { min: 0, max: 1000, fallback: 0 }),
    arrow: choice(value.arrow, `${path}.arrow`, ARROW_STYLES, "none"),
    text: text(value.text, `${path}.text`, 2000, ""),
    raw: boolean(value.raw, `${path}.raw`, false),
    font_size: number(value.font_size, `${path}.font_size`, { min: 0, max: 500, exclusiveMin: true, fallback: 16 }),
  };

  for (const key of ["x", "y", "w", "h", "cx", "cy", "r", "rx", "ry"]) {
    const val = optionalNumber(value[key], `${path}.${key}`);
    if (val !== null) shape[key] = val;
  }
  const pts = points(value.points, `${path}.points`);
  if (pts !== null) shape.points = pts;

  for (const key of REQUIRED[type] || []) {
    if (shape[key] === undefined) fail(`${path}.${key}`, "is required");
  }
  if (type === "line" || type === "polygon") {
    const needed = type === "line" ? 4 : 6;
    if (!shape.points || shape.points.length < needed || shape.points.length % 2 !== 0) {
      fail(`${path}.points`, `needs at least ${needed / 2} (x, y) points`);
    }
  }
  return shape;
}

export function validateDrawing(value = {}) {
  if (!isObject(value)) fail("drawing", "must be an object");
  const list = value.shapes === undefined ? [] : value.shapes;
  if (!Array.isArray(list)) fail("drawing.shapes", "must be a list");
  if (list.length > 2000) fail("drawing.shapes", "has too many shapes");
  return {
    shapes: list.map((shape, index) => validateShape(shape, `shapes[${index}]`)),
    height: number(value.height, "drawing.height", { min: 0, exclusiveMin: true, fallback: 600 }),
    px_per_cm: number(value.px_per_cm, "drawing.px_per_cm", { min: 0, exclusiveMin: true, fallback: 40 }),
    mode: choice(value.mode, "drawing.mode", ["snippet", "document"], "snippet"),
  };
}
