import test from "node:test";
import assert from "node:assert/strict";
import { blank, range, validate } from "../dist/model.js";
import { newField } from "../dist/fields.js";
import { rooms, roomMap, tetrominoes } from "../dist/lits.js";
import { Engine } from "../dist/engine.js";
import { tileSurvey } from "../dist/tile-survey.js";
import { survey } from "../dist/layout-analysis.js";
import { scl } from "../dist/scene.js";

function puzzle(digits = false) {
  const p = blank(4);
  p.field = newField(4, "lits", digits);
  if (!digits) {
    p.houses = { rows: false, columns: false, regions: false };
    p.regions.fill(0);
  }
  return p;
}

// Classify with a canonical bounding box under all eight symmetries,
// independent of the solver’s degree and run classification.
function signature(cells) {
  const variants = [];
  for (const x of [1, -1])
    for (const y of [1, -1])
      for (const swap of [true, false]) {
        const a = cells.map((i) => x * (swap ? i % 4 : i >> 2)),
          b = cells.map((i) => y * (swap ? i >> 2 : i % 4));
        const key = a.map((j, k) => (j - Math.min(...a)) * 4 + b[k] - Math.min(...b));
        variants.push(key.sort((i, j) => i - j).join(","));
      }
  return variants.sort()[0];
}
function connected(cells) {
  const seen = new Set([cells[0]]);
  for (const i of seen)
    for (const j of cells) if (Math.abs((i % 4) - (j % 4)) + Math.abs((i >> 2) - (j >> 2)) === 1) seen.add(j);
  return seen.size === cells.length;
}
const all = range(16);
function solutions(areas) {
  const answers = [];
  for (let mask = 0; mask < 65536; mask++) {
    const dark = all.filter((i) => mask & (1 << i));
    if (dark.length !== 8 || !connected(dark)) continue;
    if (dark.some((i) => i % 4 < 3 && [i + 1, i + 4, i + 5].every((j) => dark.includes(j)))) continue;
    const [a, b] = [0, 1].map((k) => dark.filter((i) => areas[i] === k));
    if (a.length !== 4 || !connected(a) || !connected(b) || signature(a) === signature(b)) continue;
    answers.push(all.map((i) => (dark.includes(i) ? 1 : 2)));
  }
  return answers;
}

test("LITS enumerates the 104 nonsquare tetromino placements exactly once", () => {
  const tiles = tetrominoes(4, all);
  const classes = new Map();
  assert.equal(tiles.length, 104);
  for (const t of tiles) {
    assert.ok(connected(t.cells));
    const prev = classes.get(signature(t.cells));
    if (prev) assert.equal(prev, t.kind);
    classes.set(signature(t.cells), t.kind);
  }
  assert.equal(new Set(classes.values()).size, 4);
  assert.equal(classes.size, 4);
  assert.equal(new Set(tiles.map((t) => t.cells.join())).size, 104);
});
test("Compare every 4×4 coloring with the LITS solver and whole-tile impact", () => {
  for (const areas of [
    all.map((i) => +(i >= 8)),
    all.map((i) => +[2, 3, 6, 7, 9, 10, 11, 14, 15].includes(i)),
  ]) {
    const p = puzzle();
    p.field.areas = areas;
    const expected = solutions(areas);
    assert.ok(expected.length > 0);
    const r = new Engine(validate(p)).search(65536, 65536);
    assert.deepEqual(r.samples.map((a) => a.join("")).sort(), expected.map((a) => a.join("")).sort());
    const actual = tileSurvey(p, 0, 1000);
    assert.equal(
      actual.supported.reduce((a, t) => a + t.count, 0),
      expected.length,
    );
    for (const t of actual.supported) {
      assert.equal(t.count, expected.filter((g) => t.cells.every((i) => g[i] === 1)).length);
    }
    const impact = survey(p, 1, 1000);
    for (const i of all) assert.equal(impact.cells[i], expected.filter((g) => g[i] === 1).length);
  }
});
test("Disconnected rooms split by visible boundaries and impossible rooms have no supports", () => {
  const p = puzzle();
  p.field.areas = all.map((i) => (i % 4 === 1 ? 1 : 0));
  assert.equal(rooms(4, p.field.areas).length, 3);
  assert.equal(roomMap(4, p.field.areas)[2], 2);
  assert.equal(new Engine(validate(p)).search().count, 0);
  p.field.areas = blank(4).regions;
  assert.equal(new Engine(p).search().count, 0);
  p.field.areas[1] = 16;
  assert.throws(() => validate(p), /layout/);
});
test("Hybrid layouts respect digit restrictions and export room boundaries without solution shading", () => {
  const p = puzzle(true);
  const grids = new Engine(blank(4)).search(300, 300).samples;
  const expected = solutions(roomMap(4, p.field.areas));
  p.field.allowed = [1, 2, 3];
  const solutionsCount = grids.reduce(
    (sum, g) => sum + expected.filter((l) => g.every((d, i) => d !== 4 || l[i] === 2)).length,
    0,
  );
  assert.ok(solutionsCount);
  assert.equal(new Engine(validate(p)).search(30000).count, solutionsCount);
  const pad = scl(p);
  assert.equal(pad.lines.length, 4);
  assert.match(pad.metadata.rules, /L, I, T or S/);
  assert.equal(pad.underlays.length, 0);
});

test("tile support spans multiple words and resets between repeated candidate probes", () => {
  const p = blank(6);
  p.field = newField(6, "lits", false);
  p.field.areas.fill(0);
  const e = new Engine(p);
  const all = tetrominoes(6, range(36));
  // Two straight orientations and sixteen with a 2×3 or 3×2 bounding box.
  assert.equal(all.length, 2 * 6 * 3 + 16 * 5 * 4);
  for (const id of [31, 32, 33, 127, 128, all.length - 1, 0]) {
    const b = e.root.slice();
    for (const i of all[id].cells) b[i] = 1;
    assert.ok(e.propagate(b));
    assert.deepEqual(
      Array.from(b),
      range(36).map((i) => (all[id].cells.includes(i) ? 1 : 2)),
    );
  }
  assert.equal(e.search(500).count, all.length);
});

test("two rooms cannot join around a blank center with only equal shapes at the seam", () => {
  const p = puzzle();
  p.field.areas = all.map((i) => i >> 3);
  const empty = [5, 6, 9, 10];
  const ref = solutions(p.field.areas);
  assert.ok(ref.length);
  assert.equal(ref.filter((a) => empty.every((i) => a[i] === 2)).length, 0);
  const e = new Engine(p),
    b = e.root.slice();
  for (const i of empty) b[i] = 2;
  assert.equal(e.propagate(b), false);
  assert.equal(e.search(10000).count, ref.length);
});
