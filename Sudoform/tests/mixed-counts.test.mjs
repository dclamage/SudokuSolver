import assert from "node:assert/strict";
import test from "node:test";
import { Engine } from "../dist/engine.js";
import { validate, range } from "../dist/model.js";
import { scl } from "../dist/scene.js";
import { creek, crossCreek, readType, editCount, templateRules } from "../dist/puzzle-types.js";
import { TypeLibrary, remix, crossCreekExample, typePuzzle } from "../dist/type-library.js";
import { compareRoom } from "../dist/room-survey.js";
import { templateMoves, setTip, tipFor } from "../dist/count-logic.js";

// These two clues use different units. Enumerate every 4×4 coloring directly.
const cells = range(16);
const all = range(1 << 16);
const vertex = [0, 1, 4, 5],
  cross = [1, 4, 6, 9];
const dark = (m, area) => area.reduce((s, i) => s + ((m >> i) & 1), 0);
const a = (m) => dark(m, vertex);
const b = (m) => 4 - dark(m, cross);
const maskOf = (answer) => cells.reduce((m, i) => m | (answer[i] === 1 ? 1 << i : 0), 0);

function mixed(reverse = false) {
  const d = structuredClone(crossCreek);
  if (reverse) [d.tool, d.extra[0]] = [d.extra[0], d.tool];
  const p = typePuzzle(d, 4);
  p.field.counts[reverse ? 22 : 6] = 1;
  p.field.counts[reverse ? 5 : 30] = 1;
  return p;
}

test("Both tool orders give exactly the independent colorings and true candidates", () => {
  const valid = all.filter((m) => a(m) === 1 && b(m) === 1);
  assert.equal(valid.length, 2048);
  for (const reverse of [true, false]) {
    const p = mixed(reverse);
    const engine = new Engine(validate(p));
    const answers = engine.search(65537, 65537);
    assert.equal(answers.count, valid.length);
    assert.deepEqual(
      answers.samples.map(maskOf).sort((x, y) => x - y),
      valid,
    );
    const tc = engine.trueCandidates(3);
    for (const i of cells)
      for (const k of [0, 1]) {
        assert.equal(
          tc.frequency[16 * i + k],
          Math.min(3, valid.filter((m) => ((m >> i) & 1) === 1 - k).length),
        );
      }
    const { moves } = templateMoves(4, p.field);
    assert.equal(moves.length, 1);
    assert.deepEqual(moves[0].dark, [6, 9]);
    assert.deepEqual(moves[0].light, [0, 5]);
    assert.deepEqual(moves[0].shared, [1, 4]);
    assert.match(moves[0].reason, /1 light out of 4 open cells, so 3 must be dark/);
    p.field.clues[6] = 1;
    const m = templateMoves(4, p.field).moves[0];
    assert.match(m.reason, /1 light out of 3 open cells, so 2 must be dark/);
    assert.deepEqual(m.dark, [9]);
  }
});

test("Replacing a clue holds the other tool fixed, including repairs, zero, goals and caps", () => {
  const p = mixed();
  p.field.counts[30] = 0;
  p.intentions = [{ cells: [0, 5], mask: 2, layer: "layout", mode: "every", count: 0 }];
  const before = structuredClone(p);
  assert.equal(new Engine(validate(p)).search(1).count, 0);
  assert.deepEqual(templateMoves(4, p.field).conflict, [6, 30]);
  for (const cap of [1, 2048, 10000])
    for (const at of [6, 30]) {
      const rows = compareRoom(p, at, cap, true);
      assert.deepEqual(
        rows.map((r) => r.after),
        [-1, 0, 1, 2, 3, 4],
      );
      for (const { after, count, capped, intended } of rows) {
        const possible = all.filter((m) =>
          at === 6
            ? b(m) === 0 && (after < 0 || a(m) === after)
            : a(m) === 1 && (after < 0 || b(m) === after),
        );
        assert.equal(count, Math.min(cap, possible.length));
        assert.equal(capped, possible.length > cap);
        if (count)
          assert.equal(
            intended,
            possible.some((m) => !dark(m, [0, 5])),
          );
      }
    }
  assert.deepEqual(before, p);
  assert.throws(() => compareRoom(p, 41, 1));
});

test("Cross Creek solves in nine local deductions and exports both badge families", () => {
  const q = crossCreekExample(),
    f = q.field;
  const answer = new Engine(validate(q)).search(2);
  assert.equal(answer.count, 1);
  const m = templateMoves(4, f).moves[0];
  assert.deepEqual(m.anchors, [6, 30]);
  setTip(f, m, "Compare two kinds of one.");
  const scene = scl(validate(q));
  assert.ok(scene.overlays.some((s) => s.text === "1" && s.center.join() === "1,1" && s.rounded));
  assert.ok(scene.overlays.some((s) => s.text === "1" && s.center.join() === "1.35,1.5" && !s.rounded));
  assert.doesNotMatch(JSON.stringify(scene), /two kinds of one/);
  assert.match(templateRules(f.definition), /intersection counts dark.*inside a cell counts light/);
  editCount(f, 31, -1);
  assert.equal(tipFor(f, m), "Compare two kinds of one.");
  editCount(f, 31, 2);
  for (const at of [6, 30]) {
    const copy = structuredClone(f);
    editCount(copy, at, 0);
    assert.deepEqual(copy.tips, []);
  }
  for (let step = 0; step < 9; step++) {
    const next = templateMoves(4, f).moves[0];
    assert.ok(next);
    for (const i of next.dark) f.clues[i] = 1;
    for (const i of next.light) f.clues[i] = 2;
  }
  assert.deepEqual(f.clues, answer.solution);
});

test("A versioned type preserves its two stencils, validates both and excludes private data", () => {
  const d = remix(crossCreek);
  d.creator = "A setter";
  d.extra[0].spots.push(4);
  d.extra[0].tips = "hidden";
  let raw = null;
  const storage = { getItem: () => raw, setItem: (_, v) => (raw = v) };
  new TypeLibrary(storage).add(d, true);
  assert.doesNotMatch(raw, /hidden/);
  const restored = new TypeLibrary(storage).all.find((t) => t.id === d.id);
  assert.deepEqual(restored.extra[0].spots, [1, 3, 4, 5, 7]);
  const q = typePuzzle(restored, 4);
  assert.equal(q.field.counts.length, 41);
  q.field.counts[25] = 3;
  assert.deepEqual(validate(JSON.parse(JSON.stringify(q))).field.definition, restored);
  q.field.counts[25] = 4;
  assert.throws(() => validate(q), /possible count/);
  q.field.counts.length = 25;
  assert.throws(() => validate(q), /possible count/);
  for (const extra of [
    null,
    undefined,
    [],
    [d.tool],
    [...d.extra, d.tool],
    [{ ...d.extra[0], ink: "bad" }],
    [{ ...d.extra[0], spots: [9] }],
  ])
    assert.throws(() => readType({ ...d, extra }));
  assert.throws(() => readType({ ...creek, extra: d.extra }));
  assert.deepEqual(readType(creek), creek);
});
