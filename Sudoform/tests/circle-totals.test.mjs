import test from "node:test";
import assert from "node:assert/strict";
import { blank, range } from "../dist/model.js";
import { bit, compile } from "../dist/rules.js";
import { Engine } from "../dist/engine.js";
import { generateMachine } from "../dist/formula.js";
import { circleTotals } from "../dist/circle-totals.js";
import { startLogic, movesFor, applyMove } from "../dist/logic.js";

function example(n, circles, omitted = []) {
  const p = blank(n);
  for (let d = 1; d <= n; d++)
    p.elements.push({
      kind: "machine",
      cells: circles,
      machine: generateMachine({ start: "0", next: `d==${d}?s==${d}?-1:s+1:s`, accept: `s==0||s==${d}` }, n),
    });
  const other = range(n * n).filter((i) => !circles.includes(i) && !omitted.includes(i));
  p.elements.push({
    kind: "segmentSum",
    cells: other.concat(circles.slice().reverse()),
    cuts: [other.length],
  });
  return p;
}

const totals = (p) => [...circleTotals(p.n, compile(p))];

test("A house cover fixes both the circled digits and the omitted cell without looking at a solution", () => {
  const cells = range(81);
  const grid = cells.map((i) => (((i % 9) + 3 * Math.floor(i / 9) + Math.floor(i / 27)) % 9) + 1);
  const circles = [1, 2, 7, 8, 9].flatMap((d) => cells.filter((i) => grid[i] === d).slice(0, d));
  const left = cells.find((i) => !circles.includes(i) && grid[i] === 7);
  const p = example(9, circles, [left]);
  const [{ options }] = totals(p);
  assert.deepEqual(options, [{ mask: 451, sum: 199 }]);
  const pos = startLogic(p);
  const m = movesFor(p, pos, false).find((m) => m.title === "Counting circle totals");
  assert.match(m.reason, /1² \+ 2² \+ 7² \+ 8² \+ 9² = 199, leaving 7 for r/);
  assert.equal(m.remove.length, 28);
  const step = applyMove(p, pos, m);
  for (const i of cells) assert.equal(step.masks[i], i === left ? bit(7) : circles.includes(i) ? 451 : 511);
  const e = new Engine(p);
  const b = e.root.slice();
  assert.equal(e.propagate(b), true);
  for (const i of cells) assert.ok(b[i] & bit(grid[i]) && !(b[i] & ~step.masks[i]));
  b[left] = bit(6);
  assert.equal(e.propagate(b), false);

  const hidden = circles[0];
  p.elements.push({ kind: "light", cells: cells.filter((i) => i !== hidden) });
  assert.ok(!movesFor(p, startLogic(p), false).some((m) => m.title === "Counting circle totals"));
});

test("Segmented circle counts and candidate frequencies agree with exhaustive 4×4 grids", () => {
  const all = new Engine(blank(4)).search(300, 300).samples;
  const cells = range(16);
  const withDigit = (d) => cells.filter((i) => all[0][i] === d);
  for (const [circles, rest] of [
    [withDigit(4).concat(withDigit(2).slice(0, 2)), []],
    [withDigit(4).concat(withDigit(1)[0]), withDigit(3).slice(0, 2)],
    [withDigit(4).concat(withDigit(3).slice(0, 3)), []],
  ]) {
    const p = example(4, circles, rest);
    const valid = all.filter((a) => {
      const counts = [1, 2, 3, 4].map((d) => circles.filter((i) => a[i] === d).length);
      if (!counts.every((x, j) => x === 0 || x === j + 1)) return false;
      const sum = (indices) => indices.reduce((s, i) => s + a[i], 0);
      return sum(circles) === sum(cells.filter((i) => !circles.includes(i) && !rest.includes(i)));
    });
    assert.equal(valid.length > 0, circles.length !== 7);
    const e = new Engine(p);
    const r = e.search(300, 300);
    assert.deepEqual(r.samples.map(String).sort(), valid.map(String).sort());
    const tc = e.trueCandidates(8);
    for (const i of cells)
      for (let d = 1; d <= 4; d++)
        assert.equal(tc.frequency[i * 16 + d - 1], Math.min(8, valid.filter((a) => a[i] === d).length));
  }
});

test("Reject incomplete counting families, repeated cells, missing houses and unequal footprints", () => {
  for (const change of [
    (p) => p.elements.shift(),
    (p) => (p.elements[2] = p.elements[0]),
    (p) => {
      p.elements[0].cuts = [1];
      p.elements[0].machine.boundary = "restart";
    },
    (p) => p.elements[1].machine.transitions.pop(),
    (p) => (p.elements.at(-1).cells[0] = 0),
    (p) => (p.elements.at(-1).cuts = [9]),
    (p) => (p.houses = { rows: false, columns: false, regions: false }),
  ]) {
    const p = example(4, range(6));
    assert.equal(totals(p).length, 1);
    change(p);
    assert.equal(totals(p).length, 0);
  }
});
