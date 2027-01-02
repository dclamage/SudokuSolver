import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const entry = (name) => readFileSync(new URL("../dist/" + name + ".html", import.meta.url), "utf8");

test("the default entry loads the editor, styles and solver without a module request waterfall", () => {
  const html = entry("index");
  assert.ok(html === entry("Pencilshire"), "the hosted and portable editors must stay in sync");
  assert.ok(html === entry("Sudoform"), "keep the old offline entry working");
  assert.match(html, /<style>/);
  assert.match(html, /dataset\.worker=URL\.createObjectURL/);
  assert.match(html, /run\(modules,"\.\/app\.js"\)/);
  assert.match(entry("modules"), /<script type="module" src="app\.js">/);
});
