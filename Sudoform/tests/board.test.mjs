import test from "node:test";
import assert from "node:assert/strict";
import { board } from "../dist/board.js";
import { blank } from "../dist/model.js";
import { scl } from "../dist/scene.js";

test("line artwork leaves givens, pending and proved candidates and notes legible without changing export", () => {
  const p = blank(4);
  p.givens[0] = 1;
  p.elements.push({ kind: "renban", cells: [0, 1, 2], color: "#233454" });
  const published = scl(p);
  const view = { selected: [], hidden: new Set() };
  const mask = p.givens.map((_, i) => i === 1 ? 6 : 0);
  const pending = mask.map((m) => m & 4);
  const rendered = board(p, { ...view, mask, pending });
  const labels = (svg) => svg.match(/<text [^>]*>[123]<\/text>/g);
  const digits = labels(rendered);
  assert.equal(digits.length, 3);
  assert.ok(digits.every((text) => text.includes('paint-order="stroke" stroke="white"')));
  assert.match(digits[1], /fill="#363554">2/);
  assert.match(digits[2], /fill="#9293a5">3/);
  const noted = board(p, { ...view, notes: { center: pending, corner: mask.map((m) => m & 2) } });
  assert.equal(labels(noted).filter((text) => text.includes('stroke="white"')).length, 3);
  assert.deepEqual(scl(p), published);
  p.elements.length = 0;
  assert.doesNotMatch(board(p, { ...view, mask, pending }), /paint-order/);
});
