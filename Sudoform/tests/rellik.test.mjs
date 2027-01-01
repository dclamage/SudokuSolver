import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { blank, validate, ruleGroup } from "../dist/model.js";
import { bit } from "../dist/rules.js";
import { gridEngine, framedGrid, includeZero, checkGrid } from "../dist/custom-grid.js";
import { gridSVG } from "../dist/grid-svg.js";
import { scl } from "../dist/scene.js";
import { parameterSlots } from "../dist/library.js";
import { outsideValues } from "../dist/outside-values.js";
import { movesFor, startLogic } from "../dist/logic.js";
import { subsetSums, rellikPermutations } from "../dist/rellik.js";

const clue = (cells, value) => ({ kind: "rellik", cells, value });
function totals(digits) {
  const sums = new Set();
  for (const d of digits) {
    for (const sum of [...sums]) sums.add(sum + d);
    sums.add(d);
  }
  return sums;
}
function allows(digits, target) {
  return new Set(digits).size === digits.length && !totals(digits).has(target);
}

test("nonempty subset sums cross 32-bit boundaries up to 136, including a singleton zero", () => {
  for (const first of [0, 1])
    for (const n of [4, 9, 16]) {
      const table = subsetSums(n, first);
      for (let m = (1 << n) - 1; m >= 0; m -= n === 16 ? 113 : 1) {
        const digits = Array.from({ length: n }, (_, i) => i)
          .filter((i) => m & (1 << i))
          .map((i) => i + first);
        const expected = totals(digits);
        for (let v = 0; v <= 137; v++) assert.equal(table.has(m, v), expected.has(v));
      }
    }
});
test("each replacement counts all compatible grids, including clues spanning several houses", () => {
  const p = blank(4);
  const grids = new Engine(p).search(300, 300).samples;
  assert.equal(grids.length, 288);
  p.intentions = [{ cells: [0], layer: "digits", mask: bit(1), mode: "every", count: 0 }];
  for (const cells of [[0], [0, 1], [0, 1, 6], [0, 1, 6, 7]]) {
    const old = clue(cells, 2);
    const q = validate({ ...p, elements: [old] });
    for (const protect of [false, true]) {
      const rows = [];
      for (let value = 1; value <= (cells.length * (9 - cells.length)) / 2; value++) {
        const supported = grids.filter(
          (g) =>
            (!protect || g[0] === 1) &&
            allows(
              cells.map((i) => g[i]),
              value,
            ),
        );
        const count = supported.length;
        if (count) rows.push({ value, count, exact: true });
        if (!protect)
          assert.equal(new Engine({ ...q, elements: [clue(cells, value)] }).search(512).count, count);
      }
      assert.deepEqual(outsideValues(q, old, 0, protect), { complete: true, rows });
    }
    assert.equal(old.value, 2);
  }
  for (const e of [clue([], 1), clue([0], 0), clue([0], undefined), clue([0, 1, 2, 3, 4], 6)])
    assert.throws(() => validate({ ...p, elements: [e] }));
});
test("freely relabeled houses give proven lower bounds for every missing sum", () => {
  const n = 6;
  for (let k = 1; k <= n; k++) {
    const counts = new Uint16Array((k * (2 * n + 1 - k)) / 2 + 1);
    function extend(row) {
      if (row.length === n) {
        const forbidden = totals(row.slice(0, k));
        for (let i = 1; i < counts.length; i++) if (!forbidden.has(i) && counts[i] < 512) counts[i]++;
        return;
      }
      for (let i = 1; i <= n; i++) if (!row.includes(i)) extend(row.concat(i));
    }
    extend([]);
    assert.deepEqual(rellikPermutations(n, k), counts);
    const cells = Array.from({ length: k }, (_, i) => i);
    const rows = Array.from(counts).flatMap((count, value) =>
      count ? [{ value, count, exact: false }] : [],
    );
    assert.deepEqual(outsideValues(blank(n), clue(cells)), { complete: true, rows });
  }
  assert.equal(rellikPermutations(16, 2)[31], 512);
});
test("zero-based custom grids can forbid zero, even on a single cell", () => {
  const p = framedGrid("rectangle", 4, 2);
  includeZero(p, true);
  p.clues = [clue([], 0)];
  assert.throws(() => checkGrid(p));
  p.clues = [clue([0], 0), clue([1, 2], 5)];
  p.givens = { 2: 5 };
  const g = checkGrid(p);
  const tc = gridEngine(p, g).trueCandidates(1);
  assert(!(tc.masks[0] & bit(1)));
  assert(!(tc.masks[1] & bit(2)));
  assert(tc.masks[1] & bit(1));
  assert.match(gridSVG(p, g, {}), /≠0/);
});
test("explain a forbidden combination and export a label with no positive Killer sum", () => {
  const p = blank(9),
    e = clue([0, 1, 2], 17);
  p.elements = [e];
  p.givens[0] = 8;
  const move = movesFor(p, startLogic(p)).find((m) => m.title === "Rellik cage");
  assert.match(move.reason, /8 \+ 9 = 17/);
  assert(move.remove.some(([i, m]) => i === 1 && m & bit(9)));
  const art = scl(p);
  const c = art.cages.find((c) => c.value === "≠17");
  assert.equal(c.unique, true);
  assert.equal(c.sum, undefined);
  assert.match(art.metadata.rules, /subset/);
  const group = ruleGroup("any", [e, { kind: "killer", cells: e.cells, value: 17 }]);
  assert.equal(parameterSlots(group)[0].value, 17);
});
