import test from "node:test";
import assert from "node:assert/strict";
import { blank, validate, range } from "../dist/model.js";
import { spot, locationOf, perimeter, exteriorRay, exteriorCell, variable } from "../dist/exterior.js";
import { Engine } from "../dist/engine.js";
import { alternatives } from "../dist/layout-analysis.js";
import { checkIntentions } from "../dist/intentions.js";
import { emptyChaos } from "../dist/chaos.js";
import { regionOffset } from "../dist/region-plan.js";
import { emptyMarks, enterValue } from "../dist/marks.js";
import { scl } from "../dist/scene.js";
import { board } from "../dist/board.js";

const n = 4,
  top = spot(n, -1, 1),
  left = spot(n, 2, -1);
const grids = new Engine(blank(n)).search(300, 300).samples;
const complete = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
const goal = (mask = 8) => ({ layer: "digits", cells: [top], mask, mode: "every", count: 0 });
const escape = (kind = "room") => ({
  ...blank(n),
  exterior: { cells: [exteriorCell(n, top, kind)], paths: [] },
});
test("ring coordinates and directions round-trip at every supported size", () => {
  for (let size = 4; size <= 16; size++) {
    const slots = perimeter(size);
    assert.equal(slots.length, 4 * (size + 1));
    for (const id of range((size + 2) ** 2)) {
      assert.equal(spot(size, ...locationOf(size, id)), id);
      if (id < size * size) continue;
      const clue = exteriorCell(size, id);
      const ray = exteriorRay(size, id, clue.direction);
      assert.equal(ray.length, size);
      assert.ok(ray.every((i) => i >= 0 && i < size * size));
    }
  }
  assert.deepEqual(exteriorRay(4, top, 4), [1, 5, 9, 13]);
  assert.deepEqual(exteriorRay(4, top, 3), [2, 7]);
  assert.deepEqual(exteriorRay(4, left, 2), [8, 9, 10, 11]);
});
const evaluate = {
  room: (ds) => ds[ds[0] - 1],
  running: (ds) => {
    let length = 1;
    while (length < ds.length && ds[length] > ds[length - 1]) length++;
    return length;
  },
  hiddenSky: (ds) => ds.find((d, i) => d <= ds[i - 1]),
  sky: (ds) => ds.filter((d, i) => ds.slice(0, i).every((v) => v < d)).length,
  xsum: (ds) => ds.slice(0, ds[0]).reduce((a, b) => a + b, 0),
  sandwich: (ds) => {
    const [a, b] = [ds.indexOf(1), ds.indexOf(4)].sort();
    return ds.slice(a + 1, b).reduce((a, b) => a + b, 0);
  },
  little: (ds) => ds.reduce((a, b) => a + b, 0),
};
for (const [kind, fn] of Object.entries(evaluate))
  test(kind + " supports all and only the valid exterior values", () => {
    const p = escape(kind);
    const line = kind === "little" ? [2, 7] : [1, 5, 9, 13];
    if (kind === "little") p.exterior.cells[0].direction = 3;
    const expected = grids.flatMap((a) => {
      const outside = fn(line.map((i) => a[i]));
      return outside >= 1 && outside <= n ? [[...a, outside]] : [];
    });
    assert.ok(expected.length);
    const e = new Engine(validate(p));
    const actual = e.search(500, 500);
    assert.equal(actual.count, expected.length);
    assert.deepEqual(actual.samples.map((a) => a.join()).sort(), expected.map((a) => a.join()).sort());
    const { masks, frequency } = e.trueCandidates(500);
    const idx = variable(p, top);
    for (let d = 1; d <= 4; d++) {
      const count = expected.filter((a) => a[idx] === d).length;
      assert.equal(frequency[idx * 16 + d - 1], count);
      assert.equal(!!(masks[idx] & (1 << (d - 1))), count > 0);
    }
  });
test("a Renban leaves the grid through a shared Numbered Rooms digit", () => {
  const p = escape();
  p.exterior.paths.push({ kind: "renban", cells: [1, top, 2] });
  const expected = grids.flatMap((a) => {
    const d = a[1 + 4 * (a[1] - 1)],
      run = [a[1], a[2], d];
    return new Set(run).size === 3 && Math.max(...run) - Math.min(...run) === 2 ? [[...a, d]] : [];
  });
  const actual = new Engine(validate(p)).search(500, 500);
  assert.ok(expected.length > 0 && expected.length < 288);
  assert.deepEqual(actual.samples.map((a) => a.join()).sort(), expected.map((a) => a.join()).sort());
  p.givens = complete;
  p.intentions = [goal()];
  const check = checkIntentions(validate(p));
  assert.equal(check.tests[0].verdict, "forced");
  assert.equal(check.possible[16], 4);
  const data = scl(p, complete);
  assert.deepEqual(data.lines[0].wayPoints, [
    [0.5, 1.5],
    [-0.5, 1.5],
    [0.5, 2.5],
  ]);
  assert.match(data.metadata.rules, /Numbered Rooms/);
  assert.ok(data.overlays.some((s) => s.text === "R↓"));
  assert.equal(data.metadata.solution, complete.join(""));
  assert.doesNotMatch(JSON.stringify(data), /intentions|mask/);
  p.exterior.cells[0].value = 1;
  assert.equal(new Engine(validate(p)).search().count, 0);
});
test("free outside digits have their own identity, no hidden houses, and private intentions", () => {
  const p = escape("free");
  p.givens = complete;
  p.exterior.cells.push(exteriorCell(4, left, "free"));
  p.intentions = [{ ...goal(), cells: [top, left] }];
  assert.equal(new Engine(validate(p)).search(20).count, 16);
  const other = alternatives(p);
  assert.equal(other.digits.length, 0);
  assert.equal(other.exterior.length, 18);
  const check = checkIntentions(p);
  assert.deepEqual(check.possible.slice(-2), [4, 4]);
  assert.equal(check.tests[0].verdict, "open");
  assert.ok(check.tests[0].counterexample.length);
  p.exterior.paths = [{ kind: "thermo", cells: [left, 0, top] }];
  assert.equal(new Engine(validate(p)).search().count, 0);
});
test("exterior cells coexist with unknown partitions and playtest notes stay private", () => {
  const p = escape();
  p.givens = complete;
  p.chaos = emptyChaos();
  const result = new Engine(validate(p)).search(1000, 1000);
  assert.ok(result.count > 0);
  assert.equal(regionOffset(p), 17);
  for (const a of result.samples) {
    assert.equal(a[16], 4);
    assert.equal(new Set(a.slice(17)).size, 4);
  }
  const notes = emptyMarks(p),
    entries = Array(16).fill(0);
  const opts = { individual: true, discard: false, clean: true };
  for (const mode of ["corner", "center"]) assert.ok(enterValue(p, [top], mode, 3, opts, { entries, notes }));
  const rendered = board(p, { selected: [top], hidden: new Set(), values: entries, notes, play: true });
  assert.match(rendered, /Top 2/);
  assert.equal(notes.center[top], 4);
  assert.equal(notes.corner[top], 4);
  enterValue(p, [top], "digit", 4, opts, { entries, notes });
  assert.equal(entries[top], 4);
  assert.equal(p.exterior.cells[0].value, 0);
  p.exterior.cells[0].value = 4;
  assert.equal(enterValue(p, [top], "digit", 3, opts, { entries, notes }), false);
});
test("exterior imports reject missing references, duplicate slots, invalid directions and unsupported paths", () => {
  const p = escape();
  for (const edit of [
    { id: 0 },
    { id: 99 },
    { kind: "bogus" },
    { direction: 0 },
    { value: 5 },
    { direction: -1 },
  ]) {
    const q = structuredClone(p);
    Object.assign(q.exterior.cells[0], edit);
    assert.throws(() => validate(q));
  }
  for (const path of [
    { kind: "renban", cells: [top, top] },
    { kind: "renban", cells: [top, left] },
    { kind: "group", cells: [0, top] },
    { kind: "thermo", cells: [0, 1] },
  ]) {
    const q = structuredClone(p);
    q.exterior.paths = [path];
    assert.throws(() => validate(q));
  }
  assert.throws(() => validate({ ...p, intentions: [{ ...goal(), cells: [left] }] }));
  p.exterior.cells.push(p.exterior.cells[0]);
  assert.throws(() => validate(p));
});
import { startLogic, trace, applyMove, movesFor } from "../dist/logic.js";
test("the logical trace can finish outside digits without treating inactive slots as blanks", () => {
  const p = escape();
  p.givens = complete;
  p.exterior.paths.push({ kind: "renban", cells: [1, top, 2] });
  const s = startLogic(p),
    r = trace(p, s);
  assert.ok(r.solved);
  assert.equal(r.end.values[top], 4);
  assert.equal(r.steps[0].title, "Numbered Rooms");
  assert.match(r.steps[0].reason, /2 → r2c2/);
  const empty = escape();
  empty.exterior.paths = p.exterior.paths;
  const answers = new Engine(empty).search(500, 500).samples;
  const start = startLogic(empty);
  for (const move of movesFor(empty, start)) {
    const next = applyMove(empty, start, move);
    for (const a of answers) {
      assert.ok(a.slice(0, 16).every((d, i) => next.masks[i] & (1 << (d - 1))));
      assert.ok(next.masks[top] & (1 << (a[16] - 1)));
    }
  }
});
import { outsideSurvey } from "../dist/exterior-survey.js";
test("the placement map counts only vacant Numbered Rooms positions, with caps and exhaustion", () => {
  const p = escape("free");
  p.exterior.cells[0].value = 1;
  const trials = outsideSurvey(p, "room", 1, 500);
  assert.equal(trials.length, 19);
  for (const t of trials) {
    const ray = exteriorRay(4, t.id, exteriorCell(4, t.id).direction);
    assert.equal(t.count, grids.filter((a) => a[ray[a[ray[0]] - 1]] === 1).length);
    assert.equal(t.capped, false);
  }
  assert.ok(outsideSurvey(p, "room", 1, 1).every((t) => t.capped));
  assert.ok(outsideSurvey(p, "room", 1, 100, 0).every((t) => t.count === undefined));
});
