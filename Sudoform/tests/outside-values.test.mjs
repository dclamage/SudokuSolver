import test from "node:test";
import assert from "node:assert/strict";
import { blank, validate } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { outsideValues } from "../dist/outside-values.js";
import { linePermutations } from "../dist/line-permutations.js";
import { intentionRule } from "../dist/intentions.js";

const row = [0, 1, 2, 3];
function choices(p, e, protect = false) {
  const result = [];
  for (let value = +(e.kind !== "sandwich"); value <= (e.kind === "hiddenSky" ? p.n : 16); value++) {
    const trial = validate({ ...p, elements: [...p.elements, { ...e, value }] });
    let solver = new Engine(trial);
    if (protect)
      solver = new Engine(trial, [...solver.rules, ...trial.intentions.map((t) => intentionRule(trial, t))]);
    const { count, capped } = solver.search(10000, 0);
    assert(!capped);
    if (count) result.push({ value, count, exact: true });
  }
  return { complete: true, rows: result };
}
test("outside choices match independent solves for every clue and direction, including ties and zero", () => {
  for (const kind of ["fullRank", "hiddenSky", "sky", "sandwich", "xsum", "little"]) {
    const p = blank(4);
    const rays =
      kind === "little"
        ? [
            [0, 5, 10, 15],
            [3, 6, 9, 12],
            [14, 9, 4],
          ]
        : [row, row.toReversed(), [0, 4, 8, 12], [14, 10, 6, 2]];
    for (const cells of rays) {
      const e = { kind, cells };
      assert.deepEqual(outsideValues(p, e), choices(p, e));
    }
  }
});

test("replacing an impossible old clue preserves other clues and can honor private intentions jointly", () => {
  const p = blank(4);
  p.elements = [{ kind: "xsum", cells: row.toReversed(), value: 1 }];
  p.intentions = [2, 4].map((mask, i) => ({ cells: [i], layer: "digits", mask, mode: "every", count: 0 }));
  const e = { kind: "sandwich", cells: row, value: 1 };
  const q = validate({ ...p, elements: p.elements.concat(e) });
  const saved = JSON.stringify(q);
  assert.equal(new Engine(q).search().count, 0);
  for (const keep of [true, false]) assert.deepEqual(outsideValues(q, e, 1, keep), choices(p, e, keep));
  assert(outsideValues(q, e, 1).rows.length > outsideValues(q, e, 1, true).rows.length);
  assert.equal(JSON.stringify(q), saved);
  p.intentions[1].mask = 2;
  assert.deepEqual(outsideValues(q, e, 1, true), { complete: true, rows: [] });
});

test("outside counts on grids with repetitions use the real line rules", () => {
  const p = blank(4);
  p.houses = { rows: false, columns: false, regions: false };
  p.givens.fill(2, 4);
  for (const kind of ["fullRank", "hiddenSky", "sky", "sandwich", "xsum"]) {
    const e = { kind, cells: row };
    assert.deepEqual(outsideValues(p, e), choices(p, e));
  }
});

test("house symmetry counts each relabeling once and proves the complete set even when the search is capped", () => {
  const p = blank(4);
  const samples = new Engine(p).search(512, 512).samples;
  for (const kind of ["hiddenSky", "sky", "sandwich", "xsum"]) {
    const e = { kind, cells: row };
    const expected = choices(p, e);
    assert.deepEqual(linePermutations(e, [...samples, ...samples]), {
      ...expected,
      rows: expected.rows.map((r) => ({ ...r, exact: false })),
    });
    const large = outsideValues(blank(16), { kind, cells: Array.from({ length: 16 }, (_, i) => i) });
    assert(large.complete);
    assert.equal(large.rows.length, { hiddenSky: 15, sky: 16, sandwich: 118, xsum: 134 }[kind]);
    assert(large.rows.every((r) => r.count > 0 && !r.exact));
  }
  const noBoxes = { ...p, houses: { rows: true, columns: true, regions: false } };
  for (const kind of ["fullRank", "little", "sandwich", "xsum", "hiddenSky", "sky"]) {
    const e = { kind, cells: kind === "little" ? [0, 5, 10, 15] : row };
    const saved = [];
    const result = outsideValues(noBoxes, e, -1, false, (r) => saved.push(r));
    const truth = choices(noBoxes, e);
    for (const partial of [...saved, result]) {
      if (partial.complete)
        assert.deepEqual(
          partial.rows.map((r) => r.value),
          truth.rows.map((r) => r.value),
        );
      for (const r of partial.rows) {
        const target = truth.rows.find((t) => t.value === r.value);
        assert(target && (r.exact ? r.count === target.count : r.count <= target.count));
      }
    }
  }
});

test("large asymmetric rays leave unchecked totals open", () => {
  const p = blank(12);
  p.givens[0] = 2;
  const result = outsideValues(p, { kind: "xsum", cells: Array.from({ length: 12 }, (_, i) => i) });
  assert(!result.complete);
  assert(result.rows.every((r) => r.value >= 3 && r.value <= 14 && !r.exact));
});
