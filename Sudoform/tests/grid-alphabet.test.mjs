import assert from "node:assert/strict";
import test from "node:test";
import {
  checkGrid,
  framedGrid,
  gridEngine,
  gridSymbol,
  includeZero,
  newGrid,
  publicGrid,
} from "../dist/custom-grid.js";
import { analyzeGrid } from "../dist/grid-analysis.js";
import { gridSVG } from "../dist/grid-svg.js";

function zeroGrid() {
  const p = framedGrid("rectangle", 2, 2);
  includeZero(p, true);
  return p;
}
const sum = (a) => a.reduce((s, d) => s + d, 0);
const unique = (a) => new Set(a).size === a.length;
const rows = Array.from({ length: 256 }, (_, word) =>
  Array.from({ length: 4 }, (_, i) => (word >> (i * 2)) & 3),
);
const positions = [0, 1, 65, 64];
for (const [kind, length, value, accept] of [
  ["arrow", 3, undefined, ([a, b, c]) => a === b + c],
  ["arrow", 4, undefined, ([a, b, c, d]) => a === b + c + d],
  ["sum", 2, 0, (a) => sum(a) === 0],
  ["sum", 3, 4, (a) => sum(a) === 4],
  ["killer", 3, 3, (a) => sum(a) === 3 && unique(a)],
  ["dot", 2, undefined, ([a, b]) => Math.abs(a - b) === 1],
  ["ratio", 2, undefined, ([a, b]) => a === 2 * b || b === 2 * a],
  ["thermo", 3, undefined, ([a, b, c]) => a < b && b < c],
  ["renban", 3, undefined, (a) => unique(a) && Math.max(...a) - Math.min(...a) === 2],
  ["whispers", 3, 2, ([a, b, c]) => Math.abs(a - b) >= 2 && Math.abs(b - c) >= 2],
  ["room", 2, undefined, (a) => unique(a) && Math.min(...a) === 1 && Math.max(...a) === 2],
  ["variety", 4, 2, (a) => new Set(a).size === 2],
  ["palindrome", 3, undefined, ([a, , c]) => a === c],
]) {
  test(`zero-based ${kind} with ${length} cells agrees with the displayed arithmetic`, () => {
    const p = zeroGrid();
    p.clues = [{ kind, cells: positions.slice(0, length), value }];
    const g = checkGrid(p);
    const expected = rows.filter((row) => accept(p.clues[0].cells.map((id) => row[g.index.get(id)])));
    const engine = gridEngine(p, g);
    const result = engine.search(300, 300);
    assert.equal(result.capped, false);
    assert.deepEqual(
      result.samples.map((a) => String(a.map((d) => d - 1))).sort(),
      expected.map(String).sort(),
    );
    const tc = engine.trueCandidates(8);
    for (let i = 0; i < 4; i++)
      for (let d = 0; d < 4; d++) {
        const k = expected.filter((row) => row[i] === d).length;
        assert.equal(tc.frequency[i * 16 + d], Math.min(8, k));
        assert.equal(Boolean(tc.masks[i] & (1 << d)), !!k);
      }
  });
}

test("zero is visible as a given, candidate and goal, and only public data survives sharing", () => {
  const p = zeroGrid();
  p.givens[0] = 1;
  p.intentions[1] = 1;
  assert.equal(gridSymbol(p, 1), "0");
  assert.equal(gridSymbol(p, 0), "");
  const r = analyzeGrid({
    grid: p,
    candidates: true,
    cap: 8,
    trial: { kind: "sum", value: 0, start: 0, length: 2 },
  });
  assert.deepEqual(r.masks, [1, 15, 15, 15]);
  assert.equal(r.goals[0].status, "open");
  assert.equal(r.privateAnswer[1], 1);
  assert(r.trials.some((t) => t.clue.cells[1] === 1 && t.intended));
  const svg = gridSVG(p, checkGrid(p), { private: true });
  assert.match(svg, />0<\/text>/);
  p.clues.push({ kind: "sum", value: 0, cells: [0, 1] });
  assert.equal(analyzeGrid({ grid: p, cap: 8 }).goals[0].status, "forced");
  const copy = JSON.parse(JSON.stringify(publicGrid(p)));
  assert.deepEqual(copy.intentions, {});
  assert.equal(copy.givens[0], 1);
  assert.equal(copy.firstDigit, 0);
  assert.equal(gridEngine(copy).search(30).count, 16);
  assert.throws(() => checkGrid({ ...copy, format: "sudoform-grid-1" }));
  assert.throws(() => checkGrid({ ...copy, firstDigit: undefined }));
});

test("switching alphabets preserves the visible digits and fails without changing data", () => {
  const p = newGrid("square", 9);
  p.givens[0] = 9;
  p.intentions[1] = 257;
  p.clues = [{ kind: "connected", cells: [], values: [1, 4, 9] }];
  includeZero(p, true);
  assert.equal(p.symbols, 10);
  assert.equal(gridSymbol(p, p.givens[0]), "9");
  assert.equal(p.intentions[1], 514);
  assert.deepEqual(p.clues[0].values, [2, 5, 10]);
  const expected = structuredClone(p);
  for (const change of [
    (q) => (q.givens[2] = 1),
    (q) => (q.intentions[3] = 3),
    (q) => q.clues[0].values.push(1),
  ]) {
    const q = structuredClone(p);
    change(q);
    const snapshot = structuredClone(q);
    assert.throws(() => includeZero(q, false), /Remove 0/);
    assert.deepEqual(q, snapshot);
  }
  includeZero(p, false);
  assert.equal(p.givens[0], 9);
  assert.equal(p.intentions[1], 257);
  assert.equal(p.format, "sudoform-grid-1");
  assert.deepEqual(p.clues[0].values, [1, 4, 9]);
  includeZero(p, true);
  assert.deepEqual(p, expected);
  const wide = newGrid("square", 16);
  wide.intentions[1] = 1 << 15;
  assert.throws(() => includeZero(wide, true), /16/);
  assert.equal(wide.intentions[1], 1 << 15);
  for (const shape of ["deconstruction", "loops", "runs"])
    assert.throws(() => includeZero(newGrid(shape, 6), true));
});

test("binary cells can be fixed to zero and constrain other zeroes by connectivity", () => {
  const p = zeroGrid();
  p.symbols = 2;
  p.givens[0] = 1;
  p.givens[65] = 1;
  p.clues = [{ kind: "connected", cells: [], values: [1] }];
  const result = analyzeGrid({ grid: p, candidates: true, cap: 8 });
  assert.equal(result.count, 3);
  assert.deepEqual(result.masks, [1, 3, 3, 1]);
  assert.equal(result.frequency[0], 3);
  assert.equal(result.frequency[16], 2);
  assert.equal(result.frequency[17], 1);
  p.intentions[1] = 2;
  p.intentions[64] = 2;
  const conflict = analyzeGrid({ grid: p, candidates: true, cap: 8 });
  assert.deepEqual(conflict.privateAnswer, []);
  assert.equal(conflict.count, 3);
});
