import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { Engine } from "../dist/engine.js";
import { settingExamples } from "../dist/setting-examples.js";
import { blank, range } from "../dist/model.js";
import { plainSum, sumClue } from "../dist/sum-clue.js";
import { findTotals } from "../dist/sum-totals.js";

console.log(process.version, "· setup included · 3 warm-ups and 20 timed passes");
function measure(name, run) {
  const times = [];
  let first;
  for (let j = 0; j < 23; j++) {
    const start = performance.now();
    const result = run();
    if (j >= 3) times.push(performance.now() - start);
    first ??= result;
    assert.deepEqual(result, first);
  }
  times.sort((a, b) => a - b);
  console.log(name, "p50", times[9].toFixed(2), "ms · p95", times[18].toFixed(2), "ms");
}

const p = settingExamples.find((e) => e.tool === "balance").make();
const draft = plainSum(p, p.elements.pop());
for (const [target, count] of [
  [0, 4],
  [-3, 1],
  [2, 0],
]) {
  const q = { ...p, elements: [sumClue(p, { ...draft, target })] };
  assert.equal(new Engine(q).search(100).count, count);
  measure(`4×4 · ${count} answers · candidates cap 8`, () => new Engine(q).trueCandidates(8));
}
measure("4×4 · Find totals", () => {
  const r = findTotals(p, draft.terms);
  assert(r.complete && r.rows.length === 8);
  return r;
});

const grid = blank(9);
const term = (cells, weight) => ({ read: "digit", mode: "sum", cells, weight });
grid.elements = [
  sumClue(grid, {
    terms: [term(range(81), 1), term(range(81).slice(1), -1)],
    target: 7,
    op: "==",
  }),
];
measure("9×9 · 80 cancellations · count to 100", () => {
  const r = new Engine(grid).boundedSearch(100, 0, 20000);
  assert.equal(r?.count, 100);
  return r;
});
grid.elements = [sumClue(grid, { terms: [term(range(9), 1)], target: 44, op: "==" })];
measure("9×9 · impossible row · candidates cap 8", () => {
  const r = new Engine(grid).trueCandidates(8);
  assert(!r.masks.some(Boolean));
  return r;
});
