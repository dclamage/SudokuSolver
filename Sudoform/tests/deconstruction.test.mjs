import assert from "node:assert/strict";
import test from "node:test";
import { newGrid, checkGrid, gridEngine, publicGrid } from "../dist/custom-grid.js";
import { analyzeGrid } from "../dist/grid-analysis.js";
import { range } from "../dist/model.js";
import { bit } from "../dist/rules.js";

// Enumerate unordered choices of four disjoint 2x2 boxes on 25 cells,
// then assign digits directly. No slot, anchor or solver data involved.
function exhaustive() {
  const answers = [],
    board = Array(25).fill(5),
    rows = Array(5).fill(0),
    cols = Array(5).fill(0);
  function fill(cells, k, used, starts) {
    if (k === 16) {
      answers.push({ digits: board.slice(), starts });
      return;
    }
    const i = cells[k],
      r = Math.floor(i / 5),
      c = i % 5;
    for (let d = 1; d <= 4; d++) {
      const m = 1 << d;
      if (m & (used | rows[r] | cols[c])) continue;
      board[i] = d;
      rows[r] |= m;
      cols[c] |= m;
      fill(cells, k + 1, k % 4 === 3 ? 0 : used | m, starts);
      board[i] = 5;
      rows[r] ^= m;
      cols[c] ^= m;
    }
  }
  function boxes(low, chosen, cells) {
    if (chosen.length === 4) {
      fill(cells, 0, 0, chosen);
      return;
    }
    for (let i = low; i < 19; i++) {
      if (i % 5 === 4) continue;
      const box = [i, i + 1, i + 5, i + 6];
      if (!box.some((j) => cells.includes(j))) boxes(i + 1, [...chosen, i], [...cells, ...box]);
    }
  }
  boxes(0, [], []);
  return answers;
}
const oracle = exhaustive();
const id = (i) => Math.floor(i / 5) * 64 + (i % 5);
const fromKey = (i) => Math.floor(i / 64) * 5 + (i % 64);
function compare(p, answers) {
  const g = checkGrid(p),
    engine = gridEngine(p),
    s = engine.search(20000, 20000);
  assert.equal(s.capped, false);
  const key = (digits, starts) =>
    digits.join("") +
    "/" +
    starts
      .slice()
      .sort((a, b) => a - b)
      .join(",");
  assert.equal(s.count, answers.length);
  assert.deepEqual(
    s.samples
      .map((a) =>
        key(
          a.slice(0, 25),
          g.packing.slots.map((slot, k) => fromKey(slot[a[25 + k] - 1].start)),
        ),
      )
      .sort(),
    answers.map((a) => key(a.digits, a.starts)).sort(),
  );
  return engine;
}
test("5x5 box placements, optional digits, blank support and all 16,848 answers equal direct enumeration", () => {
  const p = newGrid("deconstruction", 4);
  assert.equal(oracle.length, 16848);
  const e = compare(p, oracle),
    tc = e.trueCandidates(10000);
  for (let i = 0; i < 25; i++)
    for (let d = 1; d <= 5; d++)
      assert.equal(
        tc.frequency[16 * i + d - 1],
        Math.min(10000, oracle.filter((a) => a.digits[i] === d).length),
      );
  for (const { start, index, mask } of checkGrid(p).packing.byStart.values()) {
    const offset = Math.log2(mask);
    assert.equal(
      tc.frequency[index * 16 + offset],
      Math.min(10000, oracle.filter((a) => a.starts.includes(fromKey(start))).length),
    );
  }
  p.deconstruction.fixed = [id(0)];
  p.deconstruction.excluded = [id(3)];
  p.givens[id(8)] = 6;
  p.givens[id(11)] = 5;
  compare(
    p,
    oracle.filter(
      (a) => a.starts.includes(0) && !a.starts.includes(3) && a.digits[8] !== 5 && a.digits[11] === 5,
    ),
  );
});
test("Empty cells are skipped by line and cage rules without creating extra solutions", () => {
  const p = newGrid("deconstruction", 4),
    path = [0, 1, 2, 7, 12];
  for (const [kind, value, valid] of [
    ["rellik", 5, (row) => new Set(row).size === row.length && !row.some((d) => row.includes(5 - d))],
    ["killer", 6, (row) => new Set(row).size === row.length && row.reduce((s, x) => s + x, 0) === 6],
    ["sum", 8, (row) => row.reduce((s, x) => s + x, 0) === 8],
    ["unique", undefined, (row) => new Set(row).size === row.length],
    ["thermo", undefined, (row) => row.every((d, i) => !i || row[i - 1] < d)],
    ["whispers", 2, (row) => row.every((d, i) => !i || Math.abs(row[i - 1] - d) >= 2)],
    [
      "renban",
      undefined,
      (row) =>
        !row.length ||
        (new Set(row).size === row.length && Math.max(...row) - Math.min(...row) === row.length - 1),
    ],
    ["palindrome", undefined, (row) => row.every((d, i) => d === row.at(-1 - i))],
    ["arrow", undefined, (_, row) => row[0] === row.slice(1).reduce((s, x) => s + x, 0)],
    ["dot", undefined, (row) => row.length === 2 && Math.abs(row[0] - row[1]) === 1],
    ["ratio", undefined, ([a, b]) => a === 2 * b || b === 2 * a],
  ]) {
    const cells = ["dot", "ratio"].includes(kind) ? path.slice(0, 2) : path;
    p.clues = [{ kind, value, cells: cells.map(id) }];
    const answers = oracle.filter((a) => {
      const values = cells.map((i) => (a.digits[i] === 5 ? 0 : a.digits[i]));
      return valid(values.filter(Boolean), values);
    });
    assert.ok(answers.length > 0, kind);
    compare(p, answers);
  }
});
test("Box intentions can be open, forced or contradictory independently of the public grid", () => {
  const grid = newGrid("deconstruction", 4),
    d = grid.deconstruction;
  d.goals = [0];
  grid.intentions[0] = bit(5);
  let r = analyzeGrid({ grid, cap: 5, candidates: true, boxesOnly: true });
  assert.equal(r.privateAnswer.length, 0);
  assert.deepEqual(
    r.goals.map((g) => g.status),
    ["open", "open"],
  );
  assert.equal(r.otherPacking.length, 29);
  d.fixed = [0, 2, 128, 130];
  r = analyzeGrid({ grid, cap: 5, candidates: true, boxesOnly: true });
  assert.deepEqual(
    r.goals.map((g) => g.status),
    ["impossible", "forced"],
  );
  assert.equal(r.otherPacking.length, 0);
  assert.ok(r.capped);
  const q = publicGrid(grid);
  assert.deepEqual(q.deconstruction.goals, []);
  assert.deepEqual(q.intentions, {});
  d.fixed = [0, 1];
  assert.equal(gridEngine(grid).search().count, 0);
});
test("11x11 true box candidates cover every possible corner, with single-answer box labels", () => {
  const p = newGrid("deconstruction"),
    g = checkGrid(p),
    e = gridEngine(p);
  assert.equal(g.packing.byStart.size, 81);
  const tc = e.trueCandidates(1, 121);
  assert.deepEqual(tc.masks.slice(121), Array(9).fill(511));
  const s = e.firstAnswer();
  assert.equal(s.slice(0, 121).filter((v) => v !== 10).length, 81);
  p.givens = Object.fromEntries(range(121).map((i) => [g.active[i], s[i]]));
  assert.equal(gridEngine(p).search().count, 1);
  p.deconstruction.extra = 3;
  assert.throws(() => checkGrid(p));
});
