import assert from "node:assert/strict";
import test from "node:test";
import { countGrid, checkGrid, gridEngine, publicGrid, gridField, coordKey } from "../dist/custom-grid.js";
import {
  countLayers,
  scopeAt,
  countMarks,
  mineType,
  crossCreek,
  playerCreek,
  editCount,
} from "../dist/puzzle-types.js";
import { templateMoves, setTip, tipFor } from "../dist/count-logic.js";
import { analyzeGrid } from "../dist/grid-analysis.js";
import { gridBox, gridSVG } from "../dist/grid-svg.js";
import { readPuzzLink, writeGridLink, playerExport } from "../dist/puzzlink.js";
import { compareGridCount } from "../dist/room-survey.js";
import { range } from "../dist/model.js";

const samples = ["mines/5/3/g3g3h314g1102g", "creek/3/5/6ci522ai372c"];
const url = (data) => "https://puzz.link/p?" + data;
const read = (data) => readPuzzLink(url(data)).grid;
const masks = (v) => v.reduce((m, d, i) => m | ((d === 1) << i), 0);

test("Two rectangular puzzles replay to completion with only locally justified count steps", () => {
  for (const [i, data] of samples.entries()) {
    const q = read(data),
      g = checkGrid(q);
    assert.equal(g.active.length, 15);
    const { count, solution } = gridEngine(q).search(2);
    assert.equal(count, 1);
    assert.equal(solution.length, 15);
    assert.equal(writeGridLink(q), url(data));
    assert.deepEqual(readPuzzLink(writeGridLink(publicGrid(q))).grid, q);
    const f = gridField(q);
    let steps = 0;
    while (countMarks(g.width, f).includes(0)) {
      const { moves, conflict } = templateMoves(g.width, f);
      assert.deepEqual(conflict, []);
      assert.ok(moves.length);
      for (const m of moves) {
        for (const id of m.dark) assert.equal(solution[id], 1);
        for (const id of m.light) assert.equal(solution[id], 2);
      }
      setTip(q.template, moves[0], "Private nudge");
      assert.equal(tipFor(q.template, moves[0]), "Private nudge");
      for (const id of moves[0].dark) f.clues[id] = 1;
      for (const id of moves[0].light) f.clues[id] = 2;
      assert.ok(++steps <= 15);
    }
    assert.equal(steps, i ? 9 : 3);
    assert.deepEqual(countMarks(g.width, f), solution);
    assert.equal(gridEngine(q).root.length, 15);
    assert.doesNotMatch(JSON.stringify(publicGrid(q)), /Private nudge/);
    assert.equal(q.template.tips.length, steps);
    assert.equal(writeGridLink(q), url(data));
    checkGrid(JSON.parse(JSON.stringify(q)));
  }
});

test("Rectangular addressing preserves both anchor families at all four boundaries in both orientations", () => {
  for (const [w, h] of [
    [2, 2],
    [2, 16],
    [16, 2],
    [6, 10],
    [10, 6],
    [16, 16],
  ]) {
    const q = countGrid(crossCreek, w, h),
      g = checkGrid(q);
    const [vertex, cell] = countLayers(w, crossCreek, h);
    assert.equal(vertex.end, (w + 1) * (h + 1));
    assert.equal(cell.start, vertex.end);
    assert.equal(cell.end, vertex.end + w * h);
    assert.equal(q.template.counts.length, cell.end);
    assert.equal(g.index.get(coordKey(h - 1, w - 1)), w * h - 1);
    assert.deepEqual(scopeAt(w, vertex.tool, 0, h), [0]);
    assert.deepEqual(scopeAt(w, vertex.tool, w, h), [w - 1]);
    assert.deepEqual(scopeAt(w, vertex.tool, h * (w + 1), h), [w * (h - 1)]);
    assert.deepEqual(scopeAt(w, vertex.tool, vertex.end - 1, h), [w * h - 1]);
    assert.deepEqual(scopeAt(w, cell.tool, w * h - 1, h), [w * h - w - 1, w * h - 2]);
    assert.throws(() => scopeAt(w, cell.tool, w * h, h));
    editCount(q.template, vertex.end - 1, 0);
    editCount(q.template, cell.end - 1, 1);
    assert.equal(gridEngine(q).root.length, w * h);
    const { solution } = gridEngine(q).search(1);
    assert.equal(solution.at(-1), 2);
    assert.equal(solution.at(-2) + solution.at(-1 - w), 3);
    assert.ok(gridBox(g).startsWith("-0.34 -0.34 "));
    const svg = gridSVG(q, g);
    assert.ok(svg.includes(`cx="${w}" cy="${h}"`));
    assert.ok(svg.includes(`x="${w - 0.5}"`));
    assert.match(playerExport(q).reason, /single/);
  }
});

test("Every edit, capped color frequency and private goal on a two-layer rectangle agrees with direct enumeration", () => {
  for (const [w, h] of [
    [3, 4],
    [4, 3],
  ]) {
    const q = countGrid(crossCreek, w, h),
      size = w * h;
    q.intentions[coordKey(1, 1)] = 1;
    q.givens[coordKey(h - 1, w - 1)] = 2;
    const anchor = (w + 1) * (h + 1);
    editCount(q.template, w + 2, 1);
    editCount(q.template, anchor + size - 1, 1);
    const all = range(1 << size).filter((m) => !((m >> (size - 1)) & 1));
    // Deliberately independent of the offset tables and normalizer.
    function total(m, i) {
      const cell = i >= anchor;
      const x = cell ? (i - anchor) % w : i % (w + 1);
      const y = Math.floor(cell ? (i - anchor) / w : i / (w + 1));
      let n = 0;
      for (let j = 0; j < size; j++) {
        const dx = (j % w) - x,
          dy = Math.floor(j / w) - y,
          dark = (m >> j) & 1;
        if (cell ? Math.abs(dx) + Math.abs(dy) === 1 : [0, -1].includes(dx) && [0, -1].includes(dy))
          n += cell ? 1 - dark : dark;
      }
      return n;
    }
    const valid = (m, skip) =>
      (skip === w + 2 || total(m, w + 2) === 1) &&
      (skip === anchor + size - 1 || total(m, anchor + size - 1) === 1);
    const possible = all.filter((m) => valid(m));
    const expected = new Set(possible);
    const answer = gridEngine(q).search(1 << size, 1 << size);
    assert.deepEqual(new Set(answer.samples.map(masks)), expected);
    const report = analyzeGrid({ grid: q, candidates: true, cap: 7 });
    const desired = (m) => !!((m >> (w + 1)) & 1);
    assert.ok(desired(masks(report.privateAnswer)));
    assert.equal(report.goals[0].status, "open");
    assert.equal(desired(masks(report.goals[0].witness)), false);
    for (let i = 0; i < size; i++) {
      const dark = possible.filter((m) => (m >> i) & 1).length,
        light = possible.length - dark;
      assert.equal(report.masks[i], Number(dark > 0) + 2 * Number(light > 0));
      assert.deepEqual(Array.from(report.frequency.slice(16 * i, 16 * i + 2)), [
        Math.min(7, dark),
        Math.min(7, light),
      ]);
    }
    const original = structuredClone(q);
    for (let i = 0; i < q.template.counts.length; i++) {
      const lifted = all.filter((m) => valid(m, i));
      for (const cap of [1, 1000])
        for (const r of compareGridCount(q, i, cap, true)) {
          const expected = lifted.filter((m) => r.after < 0 || total(m, i) === r.after);
          assert.equal(r.count, Math.min(cap, expected.length));
          assert.equal(r.capped, expected.length > cap);
          if (r.count) assert.equal(r.intended, expected.some(desired));
        }
    }
    assert.deepEqual(q, original);
    assert.deepEqual(publicGrid(q).intentions, {});
    assert.equal(gridEngine(publicGrid(q)).search(4096, 0).count, expected.size);
  }
});

test("A printed mine zero is light, while its blank alternative restores every color and private witness", () => {
  const q = read("mines/3/2/0k");
  const link = writeGridLink(q);
  assert.equal(gridEngine(q).search(65).count, 4);
  q.intentions[0] = 1;
  const report = analyzeGrid({ grid: q, cap: 8, candidates: true });
  assert.equal(report.goals[0].status, "impossible");
  assert.equal(report.count, 4);
  assert.equal(writeGridLink(q), link);
  assert.deepEqual(
    compareGridCount(q, 0, 100, true).map((r) => [r.count, r.intended]),
    [
      [64, true],
      [4, false],
      [12, false],
      [12, false],
      [4, false],
    ],
  );
  q.givens[0] = 1;
  assert.equal(gridEngine(q).search(2).count, 0);
  assert.equal(compareGridCount(q, 0, 100, true)[0].count, 32);
  assert.match(playerExport(q).reason, /fixed/);
});

test("Custom count rectangles reject old readers, malformed arrays, extra rules and incomplete URLs", () => {
  const q = countGrid(playerCreek, 3, 4);
  for (const change of [
    { format: "sudoform-grid-1" },
    { rows: true },
    { columns: true },
    { holes: [1] },
    { symbols: 3 },
    { template: { ...q.template, counts: [] } },
    { runs: { walls: [] } },
    { template: { ...q.template, allowed: [1, 2] } },
    { clues: [{ kind: "unique", cells: [0, 1] }] },
  ])
    assert.throws(() => checkGrid({ ...q, ...change }));
  assert.throws(() => compareGridCount(q, 20, 4));
  assert.throws(() => compareGridCount(q, 0, 0));
  for (const data of [
    "mines/3/2/.k",
    "mines/3/2/9k",
    "mines/3/2/m",
    "mines/3/2/l0",
    "creek/2/3/x",
    "creek/d/2/3/r",
    "creek/2/17/r",
  ])
    assert.throws(() => read(data));
  const d = countGrid(mineType, 6, 4);
  assert.equal(writeGridLink(d), url("mines/6/4/zj"));
});
