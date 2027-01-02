import assert from "node:assert/strict";
import test from "node:test";
import { countGrid, coordKey, gridEngine, gridField, publicGrid } from "../dist/custom-grid.js";
import { countGuides, projectGuide, paintCounts } from "../dist/count-guide.js";
import { crossCreek, editCount, mineType } from "../dist/puzzle-types.js";
import { hybridCreekExample, typePuzzle } from "../dist/type-library.js";
import { Engine } from "../dist/engine.js";
import { compareGridCount, compareRoom } from "../dist/room-survey.js";
import { validate } from "../dist/model.js";

test("a guide counts the chosen tone at every cell and vertex on either tool order", () => {
  for (const reverse of [false, true]) {
    const d = structuredClone(crossCreek);
    if (reverse) [d.tool, d.extra[0]] = [d.extra[0], d.tool];
    const q = countGrid(d, 3, 2), f = gridField(q);
    for (let mask = 0; mask < 64; mask++) {
      const cells = Array.from({ length: 6 }, (_, i) => mask & (1 << i) ? 1 : 2);
      const at = (i) => +(cells[i] === 1);
      const vertices = [[0], [0, 1], [1, 2], [2], [0, 3], [0, 1, 3, 4], [1, 2, 4, 5], [2, 5], [3], [3, 4], [4, 5], [5]]
        .map((indices) => indices.reduce((n, i) => n + at(i), 0));
      const lights = [[1, 3], [0, 2, 4], [1, 5], [0, 4], [1, 3, 5], [2, 4]]
        .map((indices) => indices.reduce((n, i) => n + 1 - at(i), 0));
      const guide = projectGuide(3, f, cells);
      assert.deepEqual(guide.layout, cells);
      assert.deepEqual(guide.counts, reverse ? lights.concat(vertices) : vertices.concat(lights));
    }
  }
});

test("zero counts, forbidden numbered cells and empty neighborhoods remain distinct", () => {
  const q = countGrid(mineType, 4, 2), f = gridField(q);
  const guide = projectGuide(4, f, [1, 2, 2, 2, 2, 2, 2, 2]);
  assert.deepEqual(guide.counts, [-1, 1, 0, 0, 1, 1, 0, 0]);
  assert.equal(paintCounts(f, guide, [0]), undefined);
  assert.equal(paintCounts(f, guide, [2, 1, 0, 2]), 2);
  assert.deepEqual(f.counts, [-1, 1, 0, -1, -1, -1, -1, -1]);
  assert.ok(gridEngine(q).search(512, 512).samples.some((s) => s.join() === guide.layout.join()));
  assert.equal(paintCounts(f, guide, [1, 2, 3]), 2);
  assert.ok(f.counts.every((v) => v === -1));
  const d = structuredClone(mineType);
  d.tool.spots = [0];
  const corner = gridField(countGrid(d, 2, 2));
  assert.deepEqual(projectGuide(2, corner, [2, 2, 2, 2]).counts, [-1, -1, -1, 0]);
});

test("intended rectangular guides meet every private mark without restricting public counts", () => {
  const q = countGrid(crossCreek, 3, 2);
  q.intentions[coordKey(0, 0)] = 1;
  q.intentions[coordKey(1, 2)] = 2;
  const original = structuredClone(q);
  const choices = countGuides(q, true);
  assert.ok(choices.length > 1);
  for (const guide of choices) {
    assert.equal(guide.layout[0], 1);
    assert.equal(guide.layout[5], 2);
    assert.equal(guide.counts[0], 1);
    assert.equal(guide.counts[11], 0);
  }
  assert.deepEqual(original, q);
  assert.equal(compareGridCount(q, 0, 100)[2].count, 32);
  assert.deepEqual(countGuides(q, false), countGuides(publicGrid(q), false));
  editCount(q.template, 0, 0);
  assert.deepEqual(countGuides(q, true), []);
  assert.ok(countGuides(q, false).length);
  q.givens[coordKey(0, 0)] = 1;
  assert.deepEqual(countGuides(q, false), []);
});

test("hybrid guides use the shading of a joint answer and keep private goals out of the project", () => {
  const p = hybridCreekExample();
  const f = p.field, original = structuredClone(p);
  const choices = countGuides(p, false);
  assert.ok(choices.length);
  const witnesses = new Engine(p).search(100, 100).samples;
  for (const guide of choices) {
    assert.ok(witnesses.some((s) => guide.layout.join() === s.slice(16, 32).join()));
    assert.deepEqual(Object.keys(guide).sort(), ["counts", "layout"]);
    for (const [i, v] of f.counts.entries()) if (v >= 0) assert.equal(guide.counts[i], v);
  }
  assert.deepEqual(p, original);
  const i = f.counts.indexOf(-1), v = choices[0].counts[i];
  const projected = compareRoom(p, i, 100, true, undefined, "layout")[v + 1];
  assert.ok(projected.count > 0);
  paintCounts(f, choices[0], [i]);
  assert.equal(new Engine(validate(p), undefined, ["layout"]).search(100).count, projected.count);
  const hybrid = typePuzzle(crossCreek, 4, "sudoku");
  hybrid.intentions = [{ cells: [0, 1, 4, 5], mask: 1, layer: "layout", mode: "every", count: 0 }];
  const intended = countGuides(hybrid, true);
  assert.ok(intended.length);
  for (const guide of intended) assert.equal(guide.counts[6], 4);
});

test("one stroke paints or erases across touched positions and removes only affected nudges", () => {
  const f = typePuzzle(crossCreek, 4).field;
  const guide = projectGuide(4, f, Array(16).fill(2));
  editCount(f, 2, 0);
  editCount(f, 3, 0);
  const keep = { anchors: [3], text: "Keep" };
  f.tips = [{ anchors: [2, 3], text: "Drop on erase" }, keep];
  assert.equal(paintCounts(f, guide, [0, 1, 2, 1]), 2);
  assert.equal(f.tips.length, 2);
  assert.equal(paintCounts(f, guide, [2, 0, 1, 4]), 3);
  assert.deepEqual(f.tips, [keep]);
  assert.deepEqual(f.counts.slice(0, 5), [-1, -1, -1, 0, -1]);
});
