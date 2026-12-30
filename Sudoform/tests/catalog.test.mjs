import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { cases, inventory, seq } from "./catalog/fixtures.mjs";
import { verify } from "./catalog/check.mjs";
import { candyDots } from "./catalog/references.mjs";
import "./catalog/all.mjs";

test("Every source row has exactly one contract, with no silent demotions", () => {
  assert.deepEqual(
    inventory.map((x) => x.id),
    seq(190).map((i) => i + 2),
  );
  assert.equal(cases.size, 190);
  const gaps = [];
  assert.deepEqual(
    inventory.filter((r) => cases.get(r.id).mode === "artwork").map((r) => r.id),
    [56, 72],
  );
  assert.deepEqual(
    inventory.filter((r) => cases.get(r.id).mode === "reference").map((r) => r.id),
    gaps,
  );
  assert.equal(inventory.filter((x) => x.type === "rule").length, 165);
});
for (const { id, name } of inventory) {
  const entry = cases.get(id);
  test(`Maker ${id} · ${name} · ${entry.mode === "reference" ? "reference only" : entry.mode}`, () =>
    verify(entry));
}

// Independent of the solver, including its Latin and region filters.
function grids() {
  const out = [],
    a = [];
  function fill() {
    const i = a.length;
    if (i === 16) {
      out.push(a.slice());
      return;
    }
    for (let d = 1; d <= 4; d++) {
      if (a.some((x, j) => x === d && (i % 4 === j % 4 || i >> 2 === j >> 2 || (i & 10) === (j & 10))))
        continue;
      a.push(d);
      fill();
      a.pop();
    }
  }
  fill();
  return out;
}
test("All 4×4 models agree on complete solution sets and true-candidate frequencies", () => {
  const all = grids();
  assert.equal(all.length, 288);
  let checked = 0,
    selective = 0;
  for (const { id, puzzle, cells, oracle } of cases.values()) {
    if (
      cases.get(id).mode === "artwork" ||
      puzzle?.n !== 4 ||
      puzzle.field ||
      puzzle.route ||
      puzzle.format === "sudoform-grid-1"
    )
      continue;
    const assignments = puzzle.exterior ? all.flatMap((a) => seq(4).map((k) => [...a, k + 1])) : all;
    const valid = assignments.filter((a) => oracle(cells.map((i) => a[i])));
    const engine = new Engine(puzzle);
    const { samples, capped } = engine.search(300, 300);
    assert.equal(capped, false);
    const keys = (rows) => rows.map((a) => a.join("")).sort();
    assert.deepEqual(keys(samples), keys(valid), `Row ${id} solutions`);
    const { frequency, masks } = engine.trueCandidates(300);
    for (const i of seq(assignments[0].length)) {
      let mask = 0;
      for (let d = 1; d <= 4; d++) {
        const count = valid.filter((a) => a[i] === d).length;
        assert.equal(frequency[16 * i + d - 1], count, `Row ${id}, cell ${i}, digit ${d}`);
        if (count) mask |= 1 << (d - 1);
      }
      assert.equal(masks[i], mask);
    }
    checked++;
    if (valid.length && valid.length < 288) selective++;
  }
  assert.ok(checked >= 15 && selective >= 5);
});
test("Candy Dots reference agrees with independent color-domain matching", () => {
  // Enumerate relation signatures, including 1–2 satisfying two relations.
  const catalog = [
    [1, 2],
    [1, 4],
    [2, 4],
    [3, 7],
    [4, 5],
    [1, 8],
    [2, 3],
  ];
  for (let k = 0; k < catalog.length ** 5; k++) {
    let code = k;
    const input = [],
      domains = [15, 15, 15, 15];
    for (const color of [0, 0, 1, 2, 3]) {
      const [a, b] = catalog[code % catalog.length];
      code = Math.floor(code / catalog.length);
      input.push(a, b);
      domains[color] &=
        Number(b - a === 1) + 2 * Number(b === 2 * a) + 4 * Number(a + b === 5) + 8 * Number(a + b === 10);
    }
    // Hall's condition for a perfect matching on the four colors.
    const ok = seq(16).every((mask) => {
      const selected = domains.filter((_, j) => mask & (1 << j));
      const union = selected.reduce((bits, x) => bits | x, 0);
      return selected.length <= seq(4).filter((j) => union & (1 << j)).length;
    });
    assert.equal(candyDots(input), ok, input.join(""));
  }
});
