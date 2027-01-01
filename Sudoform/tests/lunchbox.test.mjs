import { sumPermutations } from "../dist/line-permutations.js";
import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { blank, validate, ruleGroup } from "../dist/model.js";
import { lunchbox, lunchboxPermutations } from "../dist/lunchbox.js";
import { bit, distinct, compileElement } from "../dist/rules.js";
import { gridEngine, framedGrid, includeZero, checkGrid } from "../dist/custom-grid.js";
import { gridSVG } from "../dist/grid-svg.js";
import { scene, scl } from "../dist/scene.js";
import { parameterSlots } from "../dist/library.js";
import { outsideValues } from "../dist/outside-values.js";
import { movesFor, startLogic } from "../dist/logic.js";

const clue = (cells, value) => ({ kind: "lunchbox", cells, value });
function total(values) {
  if (new Set(values).size !== values.length) return;
  const a = values.indexOf(Math.min(...values)),
    b = values.indexOf(Math.max(...values));
  return values.slice(Math.min(a, b) + 1, Math.max(a, b)).reduce((x, y) => x + y, 0);
}
function permutations(n, visit) {
  const path = [];
  function extend() {
    if (path.length === n) return visit(path);
    for (let x = 1; x <= n; x++)
      if (!path.includes(x)) {
        path.push(x);
        extend();
        path.pop();
      }
  }
  extend();
}
test("Lunchbox permutations count each order and skip the two extreme digits", () => {
  for (let n = 2; n <= 8; n++) {
    const rows = Array.from({ length: n + 1 }, () => new Uint32Array(n * n));
    permutations(n, (v) => {
      for (let k = 2; k <= n; k++) rows[k][total(v.slice(0, k))]++;
    });
    for (let k = 2; k <= n; k++)
      assert.deepEqual(lunchboxPermutations(n, k), Array.from(rows[k].slice(0, (n * (n - 1)) / 2 + 1)));
  }
  assert.equal(
    lunchboxPermutations(16, 9).reduce((a, b) => a + b),
    20922789888000,
  );
});
test("mask filtering preserves every supported digit on a partial path with or without zero", () => {
  for (const first of [0, 1]) {
    const cells = [3, 0, 1, 2];
    const n = 6;
    const choices = Array.from({ length: 11 }, (_, target) => lunchbox(cells, n, target, first));
    const unique = distinct(cells, n);
    let seed = 183;
    function mask() {
      seed = (seed * 16807) % 2147483647;
      return 1 + (seed % 63);
    }
    const paths = [];
    permutations(n, (v) => {
      if (v[4] < v[5]) paths.push(v.slice(0, 4));
    });
    for (let trial = 0; trial < 100; trial++) {
      const init = Uint16Array.from(cells, mask);
      const expected = choices.map(() => new Uint16Array(cells.length));
      for (const path of paths) {
        if (!path.every((v, i) => init[cells[i]] & bit(v))) continue;
        const sum = total(path.map((v) => v - 1 + first));
        path.forEach((v, i) => (expected[sum][cells[i]] |= bit(v)));
      }
      choices.forEach((rule, sum) => {
        const b = init.slice();
        const ok = unique.filter(b) && rule.filter(b);
        if (expected[sum][0]) {
          assert(ok);
          for (const i of cells) assert.equal(b[i] & expected[sum][i], expected[sum][i]);
        }
      });
    }
  }
});
test("high digits and zero sums use local extremes, even when neither extreme is a grid bound", () => {
  const cells = [0, 1, 2, 3, 4];
  for (const v of [
    [10, 6, 8, 13, 9],
    [10, 6, 13, 9, 8],
    [2, 16, 15, 14, 1],
    [15, 3, 3, 16, 14],
  ]) {
    for (const sum of [0, 8, 29]) {
      const rules = compileElement(blank(16), clue(cells, sum));
      const b = Uint16Array.from(v, bit);
      assert.equal(
        rules.every((r) => r.filter(b)),
        total(v) === sum,
      );
    }
  }
  const p = blank(4);
  for (const e of [clue([0, 1], -1), clue([0, 1], undefined), clue([0, 1, 2, 3, 4], 0)])
    assert.throws(() => validate({ ...p, elements: [e] }));
});
test("replacement suggestions restore answers and distinguish repeated sums from distinct cages", () => {
  const p = blank(4),
    cells = [0, 1, 6, 7];
  const grids = new Engine(p).search(300, 300).samples;
  assert.equal(grids.length, 288);
  p.intentions = [{ cells: [0], layer: "digits", mask: bit(1), mode: "every", count: 0 }];
  for (const kind of ["sum", "killer", "lunchbox"]) {
    const old = { kind, cells, value: 1 };
    const q = validate({ ...p, elements: [old] });
    assert.equal(new Engine(q).search().count, 0);
    for (const protect of [true, false]) {
      const counts = new Map();
      for (const grid of grids) {
        if (protect && grid[0] !== 1) continue;
        const v = cells.map((i) => grid[i]);
        if (kind !== "sum" && new Set(v).size !== cells.length) continue;
        const value = kind === "lunchbox" ? total(v) : v.reduce((x, y) => x + y);
        counts.set(value, (counts.get(value) ?? 0) + 1);
      }
      const rows = [...counts]
        .map(([value, count]) => ({ value, count, exact: true }))
        .sort((a, b) => a.value - b.value);
      assert.deepEqual(outsideValues(q, old, 0, protect), { complete: true, rows });
      assert.equal(old.value, 1);
    }
  }
});
test("a free alphabet proves all available totals without assuming exact counts", () => {
  const p = blank(9),
    cells = [0, 1, 11, 12, 21];
  const choices = outsideValues(p, clue(cells));
  assert(choices.complete && choices.rows.every((r) => !r.exact));
  const options = lunchboxPermutations(9, 5);
  assert.deepEqual(
    choices.rows.map((r) => r.value),
    options.flatMap((c, i) => (c ? [i] : [])),
  );
  assert.equal(choices.rows[0].value, 0);
  assert.equal(choices.rows.at(-1).value, 21);
  assert.equal(
    choices.rows.some((r) => r.value === 1),
    false,
  );
  const cage = outsideValues(p, { kind: "killer", cells });
  assert(cage.complete);
  assert.deepEqual(
    cage.rows.map((r) => r.value),
    Array.from({ length: 21 }, (_, i) => i + 15),
  );
});
test("custom zero-based grids subtract only the number of cells between the extremes", () => {
  const p = framedGrid("rectangle", 4, 2);
  includeZero(p, true);
  p.clues = [clue([0, 1, 2, 3], 2)];
  p.givens = { 0: 1, 2: 5, 3: 2 };
  let g = checkGrid(p);
  assert.equal(gridEngine(p, g).trueCandidates(4).masks[1], bit(3));
  assert.match(gridSVG(p, g, {}), /#e9a65f/);
  p.clues[0].value = 0;
  g = checkGrid(p);
  assert.equal(gridEngine(p, g).search().count, 0);
});
test("the displayed zero, reversed paths, logical step, shared branches and library parameter agree", () => {
  const p = blank(4);
  const e = { ...clue([0, 1, 6], 0), color: "#442233", width: 9 };
  p.elements = [e];
  p.givens[0] = 1;
  p.givens[6] = 4;

  assert.throws(() => new Engine(validate({ ...p, elements: [clue([0], 0)] })));
  const art = scl(p);
  assert.deepEqual(art.lines, scene(4, [e]).lines);
  assert.equal(art.lines[0].color, e.color);
  assert.equal(art.overlays.find((r) => r.text === "0").borderColor, e.color);
  assert.match(art.metadata.rules, /smallest and largest/);
  const g = ruleGroup("any", [e, { kind: "between", cells: e.cells }]);
  assert.equal(parameterSlots(g)[0].value, 0);
  assert.equal(
    new Engine(validate({ ...p, elements: [g] })).search().count,
    new Engine(validate({ ...p, elements: [g.group.children[1]] })).search().count,
  );
  p.givens[6] = 0;
  p.givens[1] = 4;
  p.givens[0] = 0;
  const move = movesFor(p, startLogic(p)).find((x) => x.title === "Lunchbox");
  assert(move);
  assert.match(move.reason, /neighbors/);
  const search = (e) => new Engine(validate({ ...p, elements: [e] })).trueCandidates(1000);
  assert.deepEqual(search(e).masks, search({ ...e, cells: e.cells.toReversed() }).masks);
});
test("sum relabeling counts only distinct witnesses, including repeated digits and cells with fixed values", () => {
  for (const labels of [
    [1, 4, 5, 6],
    [1, 2, 3, 4, 5, 6],
    [2, 7, 9, 10, 12, 13, 15, 16],
    [1, 16],
  ]) {
    const free = labels.reduce((m, d) => m | bit(d), 0);
    for (const sample of [
      [1, 1, 2, 5, 4],
      [2, 7, 7, 7, 1, 15, 16, 13],
      [5, 5, 5, 2, 2, 2, 1, 4, 6],
      [2, 2, 2, 2],
    ]) {
      const counts = new Uint32Array(16 * sample.length + 1);
      const expected = counts.slice();
      sumPermutations(
        sample.map((_, i) => i),
        free,
        [sample, sample],
        counts,
      );
      permutations(labels.length, (v) => {
        const sum = sample.reduce(
          (t, d) => t + (labels.includes(d) ? labels[v[labels.indexOf(d)] - 1] : d),
          0,
        );
        expected[sum] = Math.min(512, expected[sum] + 1);
      });
      assert.deepEqual(counts, expected);
    }
  }
});
test("a sum on a sparse 16×16 can repeat across boxes but respects the five cells in one box", () => {
  const p = blank(16);
  const cells = [0, 1, 2, 18, 19, 20];
  const result = outsideValues(p, { kind: "sum", cells });
  assert(result.complete);
  assert.deepEqual(
    result.rows.map((r) => r.value),
    Array.from({ length: 71 }, (_, i) => i + 16),
  );
  assert(result.rows.every((r) => !r.exact && r.count === 512));
});
