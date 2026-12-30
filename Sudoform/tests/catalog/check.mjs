import { artwork } from "./fog-cases.mjs";
import assert from "node:assert/strict";
import { exteriorRules } from "../../dist/exterior.js";
import { gridEngine, checkGrid } from "../../dist/custom-grid.js";
import { Engine } from "../../dist/engine.js";
import { compileElement } from "../../dist/rules.js";

// Test the requested relation independently of Latin houses. This exercises
// real masks, scheduling and propagation even on non-Sudoku test strings.
export function isolated(puzzle, cells) {
  if (puzzle.field || puzzle.route || puzzle.fill) {
    const e = new Engine(puzzle);
    const binary = !puzzle.fill;
    return (digits, partial = false) => {
      const b = e.root.slice();
      const mask = (d) => (binary ? (d ? 1 : 2) : 1 << (d - 1));
      cells.forEach((i, j) => {
        if (!partial || j % 3 === 1) b[i] &= mask(digits[j]);
      });
      if (!e.propagate(b)) return false;
      return partial ? cells.every((i, j) => b[i] & mask(digits[j])) : e.search(0, 0, b).capped;
    };
  }
  if (puzzle.format === "sudoform-grid-1") {
    const g = checkGrid(puzzle),
      engine = gridEngine(puzzle, g);
    return (digits, partial = false) => {
      assert.equal(digits.length, cells.length);
      const board = engine.root.slice();
      cells.forEach((id, j) => {
        assert.ok(Number.isInteger(digits[j]) && digits[j] >= 1 && digits[j] <= g.symbols);
        if (!partial || j % 3 === 1) board[g.index.get(id)] &= 1 << (digits[j] - 1);
      });
      if (!engine.propagate(board)) return false;
      return partial
        ? cells.every((id, j) => board[g.index.get(id)] & (1 << (digits[j] - 1)))
        : !!engine.search(0, 0, board).capped;
    };
  }
  const rules = puzzle.elements.flatMap((e) => compileElement(puzzle, e));
  if (puzzle.exterior)
    rules.push(...exteriorRules({ ...puzzle, houses: { rows: false, columns: false, regions: false } }));
  const engine = new Engine(puzzle, rules);
  const touched = new Set(cells);
  for (const rule of rules) for (const i of rule.cells) assert.ok(touched.has(i), `Unassigned cell ${i}`);
  for (const [i, v] of (puzzle.givenMarks?.center ?? []).entries()) if (v) assert.ok(touched.has(i));
  assert.ok(rules.length || puzzle.givenMarks?.center.some(Boolean));
  const board = engine.root.slice();
  return (digits, partial = false) => {
    assert.equal(digits.length, cells.length);
    board.set(engine.root);
    for (let j = 0; j < cells.length; j++) {
      assert.ok(Number.isInteger(digits[j]) && digits[j] >= 1 && digits[j] <= puzzle.n);
      if (!partial || j % 3 === 1) board[cells[j]] &= 1 << (digits[j] - 1);
    }
    if (!engine.propagate(board)) return false;
    return cells.every((i, j) => board[i] & (1 << (digits[j] - 1)));
  };
}

export function verify(entry) {
  const { id, puzzle, cells, witnesses, oracle } = entry;
  const drawing = entry.mode === "artwork";
  const check = drawing ? artwork(id, puzzle) : puzzle && isolated(puzzle, cells);
  let accepted = 0,
    rejected = 0,
    partial = 0,
    yes,
    no;
  function probe(digits, expected) {
    const valid = oracle(digits);
    assert.equal(typeof valid, "boolean");
    if (expected !== undefined && valid !== expected)
      assert.fail(`Row ${id} reference disagrees with labeled example ${JSON.stringify(digits)}`);
    if (check && check(digits) !== valid)
      assert.fail(`Row ${id} expected ${valid} on ${JSON.stringify(digits)}`);
    if (valid) {
      accepted++;
      yes ??= digits.slice();
      if (check && !drawing && partial < 12) {
        assert.ok(check(digits, true), `Row ${id} lost a solution in partial propagation on ${digits}`);
        partial++;
      }
    } else {
      rejected++;
      no ??= digits.slice();
    }
  }
  witnesses.forEach((a, i) => probe(a, i % 2 === 0));
  let strategy = "Labeled examples";
  if (drawing) {
    const k = id === 56 ? 16 : 3;
    strategy = "All visibility tuples";
    for (let mask = 0; mask < 2 ** k; mask++) probe(Array.from({ length: k }, (_, j) => (mask >> j) & 1));
  } else if (puzzle) {
    const bitmap = !!(puzzle.field || puzzle.route);
    const n = bitmap ? 2 : puzzle.fill ? 9 : (puzzle.symbols ?? puzzle.n),
      k = cells.length;
    if (n ** k <= 10000 || (bitmap && k <= 16)) {
      strategy = "All tuples";
      for (let v = 0; v < n ** k; v++) {
        const a = [];
        for (let i = 0; i < k; i++) a.push((bitmap ? 0 : 1) + (Math.floor(v / n ** i) % n));
        probe(a);
      }
    } else {
      strategy = "Deterministic sample";
      let seed = id;
      for (let i = 0; i < 512; i++) {
        const a = Array.from({ length: k }, () => {
          seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
          return 1 + Math.floor((seed * n) / 2 ** 32);
        });
        probe(a);
      }
      for (const a of witnesses)
        for (let i = 0; i < k; i++)
          for (let d = 1; d <= n; d++) {
            if (d !== a[i]) probe(a.with(i, d));
          }
    }
  }
  assert.ok(accepted && rejected, `Row ${id} must accept and reject inputs`);
  return { id, accepted, rejected, partial, yes, no, strategy };
}
