import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const docs = join(root, "docs");
const read = (path) => readFileSync(join(root, path), "utf8");

test("the static page uses relative assets that exist", () => {
  const html = read("docs/index.html");
  assert.ok(!html.includes("{{"));
  assert.ok(!html.includes("/api/"));
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const url = match[1];
    if (/^https?:/.test(url)) continue;
    assert.ok(existsSync(join(docs, url)), `missing ${url}`);
  }
});

test("the browser code has no server calls", () => {
  for (const file of ["model.js", "tikz.js", "shapes.js", "editor.js"]) {
    const source = read(`docs/assets/js/${file}`);
    assert.ok(!source.includes("fetch("), `${file} still calls fetch`);
    assert.ok(!source.includes("/api/"), `${file} still uses the API`);
  }
});

test("GitHub Pages and the local starter point at docs", () => {
  assert.ok(existsSync(join(docs, ".nojekyll")));
  assert.ok(read("start.command").includes("--directory docs"));
  assert.ok(read("docs/assets/vendor/konva.min.js").includes("Konva JavaScript Framework v9.3.22"));
});

test("shape adapter imports without a browser", async () => {
  const shapes = await import("../docs/assets/js/shapes.js");
  assert.deepEqual(Object.keys(shapes).sort(), ["applyStyle", "bake", "create", "defaultStyle", "serialize"]);
  assert.equal(shapes.defaultStyle().stroke, "#000000");
});
