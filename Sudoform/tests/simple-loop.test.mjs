import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { newLoop, toggleBlock, surveyBlocks } from "../dist/loop-analysis.js";
import { validate } from "../dist/model.js";
import { review } from "../dist/review.js";
import { analyzeRoute } from "../dist/route-analysis.js";
import { scl } from "../dist/scene.js";
import { balance, loopCounts, simpleLoop } from "../dist/simple-loop.js";

test("a corner block restores some odd boards and breaks even ones", () => {
  for (const [n, count] of [
    [4, 6],
    [5, 20],
    [6, 1072],
    [7, 12324],
  ]) {
    const p = newLoop(n);
    const q = toggleBlock(p, 0);
    const possible = n % 2 ? q : p;
    const impossible = n % 2 ? p : q;
    assert.equal(balance(possible), 0);
    assert.equal(Math.abs(balance(impossible)), 1);
    assert.equal(loopCounts(impossible, 1, "count").count, 0);
    const result = loopCounts(possible, count, "edges", 5);
    assert.equal(result.capped, false);
    assert.equal(result.count, count);
    assert.equal(new Set(result.samples.map(String)).size, 5);
    const e = new Engine(possible);
    for (const sample of result.samples) assert.ok(e.propagate(Uint16Array.from(sample)));
  }
});

test("an edge can be optional even when it occurs in every example", () => {
  const p = newLoop(4);
  const loops = new Engine(p).search(100, 100).samples;
  const result = analyzeRoute(p, 1, false);
  assert.equal(result.capped, true);
  assert.equal(result.examples.length, 1);
  assert.equal(result.exact, true);
  assert.ok(result.masks.includes(3));
  for (let i = 0; i < result.masks.length; i++) {
    assert.equal(
      result.masks[i],
      loops.reduce((m, v) => m | v[i], 0),
    );
    for (const d of [1, 2]) assert.equal(result.frequency[i * 16 + d - 1], +loops.some((v) => v[i] === d));
  }
});

test("pair map, relocations and dead drafts use the changed visitation requirements", () => {
  const p = newLoop(4);
  const survey = (p, first) => surveyBlocks(p, { cap: 8, map: "pairs", first, protect: false });
  const starts = survey(p);
  for (let i = 0; i < 16; i++) {
    const list = survey(p, i);
    let best = "none";
    for (let j = 0; j < 16; j++)
      if (i !== j) {
        const q = toggleBlock(toggleBlock(p, i), j);
        const expected = new Engine(q).search(8);
        const row = list.options.find((v) => v.cell === j);
        assert.equal(row?.total?.count ?? 0, expected.count);
        if (expected.count === 1) best = "unique";
        else if (expected.count > 1 && best === "none") best = "multiple";
      }
    assert.equal(starts.options.find((r) => r.cell === i)?.status ?? "none", best);
  }
  const q = toggleBlock(p, 0),
    r = toggleBlock(q, 3);
  assert.equal(
    surveyBlocks(q, { cap: 2, map: "repair", protect: false }).options.find((v) => v.cell === 3).status,
    "unique",
  );
  const moves = survey(r, 3).options;
  assert.equal(moves.find((v) => v.cell === 6).status, "unique");
  assert.equal(moves.find((v) => v.cell === 0).total.count, 6);
  assert.equal(
    moves.some((v) => v.cell === 3),
    false,
  );
  assert.ok(review(r, -1).rows.every((row) => row.verdict === "changed"));
  assert.ok(p.route.cells.every((v) => !v));
});

test("private steps and visited cells filter the map without changing the public count", () => {
  const p = newLoop(4);
  const intent = (layer, cells) => ({ layer, cells, mask: 1, mode: "every", count: 0 });
  p.intentions = [intent("route", [3]), intent("steps", [1, 2])];
  const map = (protect) => surveyBlocks(validate(p), { cap: 10, protect, map: "pairs", first: 0 });
  const open = map(false),
    protectedMap = map(true);
  assert.deepEqual(open.current.public, { count: 6, capped: false });
  assert.ok(protectedMap.current.jointAnswer.length);
  for (const v of [open, protectedMap]) {
    assert.equal(v.options.find((v) => v.cell === 6).status, "unique");
    assert.equal(v.options.find((v) => v.cell === 3).total.count, 1);
  }
  assert.equal(protectedMap.options.find((v) => v.cell === 3).status, "conflict");
  assert.equal(open.options.find((v) => v.cell === 3).status, "unique");
  assert.equal(protectedMap.current.joint.count, open.current.joint.count);
});

test("merging paths must leave exactly one closed cycle, including across the high two slots", () => {
  for (const n of [4, 8, 15, 16]) {
    const p = newLoop(n);
    p.route.cells = p.route.cells.map((_, i) =>
      i < n || i >= n * (n - 1) || i % n === 0 || i % n === n - 1 ? 0 : 2,
    );
    const result = loopCounts(p, 2, "edges");
    assert.equal(result.count, 1);
    assert.ok(new Engine(p).propagate(Uint16Array.from(result.solution)));
    p.route.walls = [[n - 2, n - 1]];
    assert.equal(loopCounts(p, 2, "edges").count, 0);
    p.route.cells.fill(2);
    assert.equal(loopCounts(p, 2, "count").count, 0);
  }
  const p = newLoop(6);
  p.route.cells.fill(2);
  for (const i of [0, 1, 6, 7, 28, 29, 34, 35]) p.route.cells[i] = 0;
  assert.equal(loopCounts(p, 2, "edges").count, 0);
  assert.equal(new Engine(p).search().count, 0);
});

test("loop masks include only editable open cells and respect required and prohibited steps", () => {
  const p = toggleBlock(newLoop(4), 0);
  p.route.links = [[1, 2]];
  p.route.blocked = [[4, 5]];
  p.route.cells[3] = 1;
  assert.throws(() => toggleBlock(p, 3), /open cell/);
  const r = loopCounts(p, 2, "edits");
  for (let i = 0; i < 16; i++)
    assert.equal(r.edits[i], i === 3 ? 0 : new Engine(toggleBlock(p, i)).search(3).count);
  const q = toggleBlock(p, 0);
  assert.equal(loopCounts(q, 1, "edges", 0, 0), undefined);
  q.route.diagonal = true;
  assert.ok(!simpleLoop(q));
  assert.equal(loopCounts(q, 2, "count"), undefined);
  q.route.diagonal = false;
  q.route.cover = "all";
  assert.ok(!simpleLoop(q));
  q.route.cells[0] = 2;
  assert.equal(new Engine(q).search().count, 0);
});

test("editable round trip and SudokuPad show blocks and public rules without drawing the answer", () => {
  const p = toggleBlock(toggleBlock(newLoop(4), 0), 3);
  assert.deepEqual(validate(JSON.parse(JSON.stringify(p))).route, p.route);
  const pad = scl(p, new Engine(p).search().solution);
  assert.match(pad.metadata.rules, /every unblocked cell/);
  assert.doesNotMatch(pad.metadata.rules, /checkpoint|red cross/);
  assert.equal(pad.metadata.solution, undefined);
  assert.equal(pad.lines.length, 0);
  assert.deepEqual(
    pad.underlays.filter((x) => x.backgroundColor === "#30374a").map((x) => x.center),
    [
      [0.5, 0.5],
      [0.5, 3.5],
    ],
  );
});
