import assert from "node:assert/strict";
import test from "node:test";
import {
  checkGrid,
  framedGrid,
  gridEngine,
  includeZero,
  newGrid,
  publicGrid,
  shareDigits,
} from "../dist/custom-grid.js";
import { sharedDigits } from "../dist/shared-digits.js";
import { bit, distinct } from "../dist/rules.js";
import { Engine } from "../dist/engine.js";

test("two rows can choose a set together while retaining their own order", () => {
  const p = framedGrid("rectangle", 2, 2);
  p.rows = true;
  assert.equal(gridEngine(p).search(100).count, 36);
  shareDigits(p, true);
  assert.equal(gridEngine(p).search(100).count, 12);
  const cells = checkGrid(p).active;
  p.givens = { [cells[0]]: 1, [cells[1]]: 2 };
  const c = gridEngine(p).trueCandidates(8);
  assert.deepEqual(c.masks, [1, 2, 3, 3]);
  assert.equal(c.frequency[0], 2);
  assert.equal(c.frequency[2 * 16], 1);
  p.intentions[cells[2]] = bit(3);
  assert.equal(gridEngine(p, checkGrid(p), true).search(100).count, 0);
  assert.equal(gridEngine(p).search(100).count, 2);
  assert.deepEqual(publicGrid(p).intentions, {});
  assert.equal(publicGrid(p).sharedSet, true);
  assert.equal(gridEngine(publicGrid(p)).search(100).count, 2);
  shareDigits(p, false);
  assert.equal(gridEngine(p).search(100).count, 6);
});

test("a shorter group may use other digits and hole changes redefine the largest groups", () => {
  const p = framedGrid("rectangle", 3, 3);
  p.rows = true;
  p.symbols = 4;
  const cells = checkGrid(p).active;
  p.givens = { [cells[0]]: 1, [cells[1]]: 2, [cells[2]]: 3, [cells[6]]: 4 };
  shareDigits(p, true);
  assert.equal(gridEngine(p).search().count, 0);
  p.holes = [cells[8]];
  assert.equal(gridEngine(p).search(100).count, 18);
  assert.equal(gridEngine(p).trueCandidates(2).masks[3], 7);
  assert.equal(gridEngine(p).trueCandidates(2).masks[6], 8);
});

test("shared sets preserve zero, reject unversioned files and cannot silently apply to another layout", () => {
  const p = newGrid("square", 4);
  shareDigits(p, true);
  includeZero(p, true);
  assert.equal(p.format, "pencilshire-grid-3");
  assert.equal(publicGrid(p).firstDigit, 0);
  assert.throws(() => checkGrid({ ...p, format: "pencilshire-grid-2" }));
  assert.throws(() => checkGrid({ ...p, sharedSet: false }));
  assert.throws(() => checkGrid({ ...p, firstDigit: 1 }));
  assert.throws(() => shareDigits(newGrid("runs", 4), true));
  shareDigits(p, false);
  assert.equal(p.format, "pencilshire-grid-2");
  includeZero(p, false);
  assert.equal(p.format, "sudoform-grid-1");
});

test("overlapping houses can force an unknown common digit and reject two forced values in one slot", () => {
  const filter = sharedDigits([
    [0, 1, 2],
    [2, 3, 4],
  ]).filter;
  const board = Uint16Array.of(1, 2, 12, 5, 6);
  assert.equal(filter(board), true);
  assert.equal(board[3], 1);
  assert.equal(board[4], 2);
  assert.equal(filter(Uint16Array.of(1, 2, 3, 4, 8)), false);
  assert.equal(filter(Uint16Array.of(1, 2, 4, 8, 3)), false);
  assert.throws(() => sharedDigits([[0], [1, 2]]));
});

test("tight houses use only their permanent domains, including the highest symbol", () => {
  for (const n of [3, 9, 10, 11, 12, 16]) {
    const m = bit(n) | bit(n - 1) | bit(n - 2);
    const domains = Uint16Array.of(m, m, m, m | 1);
    const filters = [distinct([0, 1, 2], n), distinct([2, 1, 0], n), distinct([2, 3], n)];
    const engine = new Engine({ symbols: n, uniformDigits: true, domains, filters });
    const reference = new Engine({ symbols: n, domains, filters });
    const actual = engine.search(30, 30),
      expected = reference.search(30, 30);
    assert.deepEqual(actual.samples.sort(), expected.samples.sort());
    assert.deepEqual(engine.trueCandidates(5), reference.trueCandidates(5));
    const trial = domains.slice();
    trial[0] = bit(n);
    trial[1] = bit(n - 1);
    assert.equal(engine.search(30, 30, trial).count, reference.search(30, 30, trial).count);
    assert.equal(engine.search(30).count, expected.count);
    assert.equal(filters[0].house, n === 3);
  }
});
