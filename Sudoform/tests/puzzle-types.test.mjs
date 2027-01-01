import assert from "node:assert/strict";
import test from "node:test";
import { Engine } from "../dist/engine.js";
import { validate, range } from "../dist/model.js";
import { scl } from "../dist/scene.js";
import { creek, starterTypes, scopeAt, editCount, readType, countScopes } from "../dist/puzzle-types.js";
import { TypeLibrary, remix, creekExample, typePuzzle } from "../dist/type-library.js";
import { compareRoom } from "../dist/room-survey.js";
import { templateMoves, countMoves, setTip, tipFor } from "../dist/count-logic.js";

const cells = range(16);
const bits = (mask, indices) => indices.reduce((sum, i) => sum + ((mask >> i) & 1), 0);
const maskOf = (answer) => cells.reduce((m, i) => m | (answer[i] === 1 ? 1 << i : 0), 0);
const first = [4, 5, 8, 9],
  second = [5, 6, 9, 10];
const all = range(65536);
function connected(mask) {
  if (!mask) return false;
  let seen = mask & -mask;
  for (;;) {
    const reach =
      seen | (mask & ((seen << 4) | (seen >> 4) | ((seen & 0x7777) << 1) | ((seen & 0xeeee) >> 1)));
    if (reach === seen) return seen === mask;
    seen = reach;
  }
}
const creekMasks = all.filter((m) => connected(m ^ 65535) && bits(m, first) === 1);
function pair(v = 3) {
  const p = typePuzzle(creek, 4);
  p.field.counts[11] = 1;
  p.field.counts[12] = v;
  return p;
}
function agree(p, masks) {
  const solver = new Engine(validate(p));
  const answers = solver.search(65537, 65537);
  assert.equal(answers.count, masks.length);
  assert.deepEqual(answers.samples.map(maskOf).sort(), masks.slice().sort());
  const tc = solver.trueCandidates(2);
  for (const i of cells)
    for (const k of [0, 1]) {
      assert.equal(
        tc.frequency[16 * i + k],
        Math.min(2, masks.filter((m) => ((m >> i) & 1) === 1 - k).length),
      );
    }
}

test("A pair of vertex counts and every forced shade agree with independent 4×4 connectivity", () => {
  for (const v of [2, 3]) {
    const masks = creekMasks.filter((m) => bits(m, second) === v);
    assert.equal(masks.length, v === 3 ? 184 : 1096);
    agree(pair(v), masks);
  }
  const p = pair();
  assert.deepEqual(scopeAt(4, creek.tool, 0), [0]);
  assert.deepEqual(scopeAt(4, creek.tool, 24), [15]);
  p.field.counts[0] = 0;
  p.field.counts[24] = 1;
  agree(
    p,
    creekMasks.filter((m) => bits(m, second) === 3 && !(m & 1) && m & 32768),
  );
  p.field.counts[0] = 2;
  assert.throws(() => validate(p), /possible count/);
});

test("Count options lift the old clue, prove repairs and check intentions separately, even at cap 1", () => {
  const p = pair(4);
  p.intentions = [{ cells: [6, 10], mask: 2, layer: "layout", mode: "every", count: 0 }];
  const before = structuredClone(p);
  assert.equal(new Engine(validate(p)).search(2).count, 0);
  for (const cap of [1, 184, 10000]) {
    const rows = compareRoom(p, 12, cap, true);
    assert.deepEqual(
      rows.map((r) => r.after),
      [-1, 0, 1, 2, 3, 4],
    );
    for (const row of rows) {
      const exact = creekMasks.filter((m) => row.after < 0 || bits(m, second) === row.after);
      assert.equal(row.count, Math.min(cap, exact.length));
      assert.equal(row.capped, exact.length > cap);
      if (row.count)
        assert.equal(
          row.intended,
          exact.some((m) => !bits(m, [6, 10])),
        );
    }
  }
  assert.deepEqual(p, before);
  assert.throws(() => compareRoom(p, 25, 2));
  assert.throws(() => compareRoom(p, 1, 0));
});

test("A remixed cell tool counts light neighbors, including at the edges, with different global rules", () => {
  const d = remix(starterTypes[1]);
  d.creator = "Setter";
  d.tool.spots.push(4);
  const p = typePuzzle(d, 4);
  p.field.counts[0] = 1;
  p.field.counts[6] = 2;
  assert.deepEqual(
    countScopes(4, p.field).map((s) => s.total),
    [2, 3],
  );
  const possible = all.filter(
    (m) =>
      connected(m) &&
      [0, 1, 2, 4, 5, 6, 8, 9, 10].every((i) => (m & (51 << i)) !== 51 << i) &&
      bits(m, [0, 1, 4]) === 2,
  );
  agree(
    p,
    possible.filter((m) => bits(m, [2, 5, 6, 7, 10]) === 3),
  );
  for (const r of compareRoom(p, 6, 10000, true)) {
    assert.equal(
      r.count,
      possible.filter((m) => r.after < 0 || bits(m, [2, 5, 6, 7, 10]) === 5 - r.after).length,
    );
  }
  d.connected = d.noSquare = 0;
  d.tool.spots = [0];
  const sparse = typePuzzle(d, 4);
  sparse.field.counts[0] = 0;
  assert.throws(() => validate(sparse));
  assert.throws(() => compareRoom(sparse, 0, 1));
  sparse.field.counts[0] = -1;
  sparse.field.counts[5] = 0;
  assert.deepEqual(templateMoves(4, sparse.field).moves[0].dark, [0]);
  assert.equal(new Engine(validate(sparse)).search(65536, 0).count, 32768);
});

test("Every partial assignment and every pair of clues on a six-cell overlap gives only locally forced steps", () => {
  // Compare with completions of these two counts alone, without the connectivity rule.
  const left = [0, 1, 3, 4],
    right = [1, 2, 4, 5];
  const complete = range(64).map((m) => ({ m, a: bits(m, left), b: bits(m, right) }));
  for (let state = 0; state < 729; state++) {
    const known = range(6).map((i) => Math.floor(state / 3 ** i) % 3);
    const consistent = complete.filter(({ m }) => known.every((v, i) => !v || v === 2 - ((m >> i) & 1)));
    for (let a = 0; a <= 4; a++)
      for (let b = 0; b <= 4; b++) {
        const valid = consistent.filter((v) => a === v.a && b === v.b);
        const { moves, conflict } = countMoves(
          [
            { anchor: 11, cells: left, total: a },
            { anchor: 12, cells: right, total: b },
          ],
          known,
        );
        assert.equal(conflict.length > 0, !valid.length);
        if (!valid.length) {
          assert.equal(moves.length, 0);
          continue;
        }
        const forced = known.map((v, i) =>
          !v && valid.every((x) => (((x.m ^ valid[0].m) >> i) & 1) === 0) ? 2 - ((valid[0].m >> i) & 1) : 0,
        );
        assert.equal(!!moves.length, forced.some(Boolean));
        for (const m of moves) {
          assert.ok(m.dark.length + m.light.length > 0);
          for (const i of m.dark) assert.equal(forced[i], 1);
          for (const i of m.light) assert.equal(forced[i], 2);
        }
        if (moves.length) {
          const inverse = countMoves(
            [
              { anchor: 11, cells: left, total: a },
              { anchor: 12, cells: right, total: b },
            ],
            known,
            2,
          );
          assert.equal(inverse.moves.length, moves.length);
          for (const m of inverse.moves) {
            assert.match(m.reason, /light/);
            for (const i of m.dark) assert.equal(forced[i], 1);
            for (const i of m.light) assert.equal(forced[i], 2);
          }
        }
      }
  }
});

test("The example solves from counts alone and nudges follow their local premises", () => {
  const p = creekExample(),
    f = p.field;
  const answer = new Engine(validate(p)).search(2);
  assert.equal(answer.count, 1);
  const move = templateMoves(4, f).moves[0];
  assert.deepEqual(move.anchors, [11, 12]);
  assert.deepEqual(move.dark, [6, 10]);
  assert.deepEqual(move.light, [4, 8]);
  assert.deepEqual(move.shared, [5, 9]);
  setTip(f, move, "A private nudge");
  const share = scl(validate(p));
  assert.doesNotMatch(JSON.stringify(share), /private nudge/);
  assert.ok(share.overlays.some((s) => s.text === "1" && s.center.join() === "3,0" && s.rounded));
  f.clues[0] = 2;
  const current = templateMoves(4, f).moves.find((m) => m.anchors.join() === "11,12");
  assert.equal(tipFor(f, current), "A private nudge");
  f.clues[4] = 2;
  const partial = templateMoves(4, f).moves.find((m) => m.anchors.join() === "11,12");
  assert.equal(tipFor(f, partial), undefined);
  assert.deepEqual(partial.light, [8]);
  f.clues.fill(0);
  for (let i = 0; f.clues.includes(0); i++) {
    assert.ok(i < 16);
    const next = templateMoves(4, f).moves[0];
    for (const j of next.dark) f.clues[j] = 1;
    for (const j of next.light) f.clues[j] = 2;
  }
  assert.deepEqual(f.clues, answer.solution);
  editCount(f, 12, 2);
  assert.deepEqual(f.tips, []);
  assert.equal(new Engine(validate(p)).boundedSearch(0, 0, 12000).capped, false);
  assert.deepEqual(templateMoves(4, pair(2).field).moves, []);
});

test("Library pins are independent of embedded types, reject collisions and avoid private data", () => {
  let raw = null;
  const storage = { getItem: () => raw, setItem: (_, v) => (raw = v) };
  const lib = new TypeLibrary(storage),
    stale = new TypeLibrary(storage);
  assert.ok(lib.pinned(creek));
  lib.unpin(creek);
  assert.throws(() => stale.unpin(creek), /another tab/);
  const d = remix(creek);
  d.creator = "My name";
  d.source.payload = "private";
  lib.add({ ...d, tips: ["private"], solution: [1], intentions: [{}] }, true);
  assert.doesNotMatch(raw, /solution|private|intentions/);
  const restored = new TypeLibrary(storage);
  assert.equal(restored.pinned(creek), false);
  assert.ok(restored.created(d));
  assert.ok(restored.pinned(d));
  assert.throws(() => restored.add({ ...d, noSquare: 2 }), /different rules/);
  const p = typePuzzle(d, 4);
  d.tool.spots.splice(0);
  assert.deepEqual(p.field.definition.tool.spots, [5, 6, 9, 10]);
  const copy = JSON.parse(JSON.stringify(p));
  raw = null;
  assert.equal(new TypeLibrary(storage).pinned(copy.field.definition), false);
  assert.deepEqual(validate(copy).field.definition, p.field.definition);
  for (const spots of [[], [1, 1], [5, 19], [-1], [3.5], ["1"]])
    assert.throws(() => readType({ ...creek, tool: { ...creek.tool, spots } }));
  assert.throws(() => readType({ ...creek, tool: { ...creek.tool, ink: '" onclick="' } }));
  assert.throws(() => readType({ ...creek, connected: 8 }));
  assert.throws(() => readType({ ...creek, source: {} }));
});
