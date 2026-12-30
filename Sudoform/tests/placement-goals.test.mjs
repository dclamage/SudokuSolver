import assert from "node:assert/strict";
import test from "node:test";
import { blank, validate, ambiguousLine, ruleGroup } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { impact, movedClue } from "../dist/impact.js";
import { linkedClue } from "../dist/link-presets.js";
import { resolveInputs } from "../dist/linked.js";
import { intendedAnswer } from "../dist/intentions.js";
import { newField } from "../dist/fields.js";
import { clueGoal } from "../dist/intention-model.js";

// Enumerate symbol permutations independently of the masks and propagation engine.
const rows = [];
function row(prefix = []) {
  if (prefix.length === 4) rows.push(prefix);
  else for (let d = 1; d <= 4; d++) if (!prefix.includes(d)) row([...prefix, d]);
}
row();
const grids = [];
function fill(a = []) {
  if (a.length === 16) {
    grids.push(a);
    return;
  }
  for (const b of rows)
    if (
      b.every(
        (d, i) =>
          !a.some(
            (x, j) =>
              x === d &&
              (j % 4 === i ||
                (Math.floor(j / 8) === Math.floor(a.length / 8) &&
                  Math.floor((j % 4) / 2) === Math.floor(i / 2))),
          ),
      )
    )
      fill([...a, ...b]);
}
fill();
const goal = (cell, d) => ({ layer: "digits", cells: [cell], mask: 1 << (d - 1), mode: "every", count: 0 });
test("Copied dots count public answers separately from the joint private target", () => {
  assert.equal(grids.length, 288);
  const p = blank(4);
  const e = linkedClue(
    "Compare",
    "",
    [
      [0, 1],
      [5, 4],
    ],
    "A1 < B1",
    "",
    ["dot", "dot"],
  );
  p.elements = [e];
  p.intentions = [goal(0, 1), goal(1, 2)];
  const all = grids.filter((g) => g[0] < g[5]);
  const unfiltered = impact(validate(p), e, 2, false, undefined, 1000, { rotate: true, mirror: true });
  assert.equal(unfiltered.tested, 71);
  assert.equal(unfiltered.base, all.length);
  const expected = unfiltered.placements.filter(({ cells }) =>
    all.some((g) => g[0] === 1 && g[1] === 2 && g[cells[0]] < g[cells[2]]),
  );
  for (const cap of [1, 1000]) {
    const r = impact(p, e, 2, false, undefined, cap, {
      rotate: true,
      mirror: true,
      intentions: true,
      trialCap: 300,
    });
    assert.equal(r.capped, cap === 1);
    assert.ok(r.incompatible > 0);
    assert.deepEqual(
      r.placements.map((x) => x.cells),
      expected.map((x) => x.cells),
    );
    for (const x of r.placements) {
      const [a, b, c, d] = x.cells;
      const copy = movedClue(e, 4, x);
      assert.deepEqual(resolveInputs(copy), [
        [a, b],
        [c, d],
      ]);
      const kept = all.filter((g) => g[a] < g[c]);
      assert.equal(x.count, kept.length);
      if (cap === 1000) assert.equal(x.compatible, kept.filter((g) => g[0] === 1 && g[1] === 2).length);
    }
  }
});
test("The intended witness can be outside the original capped sample", () => {
  const p = blank(4);
  const clue = { kind: "arrow", cells: [] };
  const s = grids.find((g) => g[0] === 4 && g[1] + g[2] === 4);
  p.intentions = s.map((d, i) => goal(i, d));
  assert.notDeepEqual(s, new Engine(p).search(1).solution);
  const r = impact(p, clue, 3, true, 0, 1, { intentions: true, trialCap: 2 });
  assert.ok(r.incompatible > 0);
  assert.ok(r.placements.some((x) => x.cells.join() === "0,1,2"));
  for (const x of r.placements) {
    const [a, b, c] = x.cells;
    assert.equal(s[a], s[b] + s[c]);
    assert.equal(x.count, 2);
    assert.equal(x.capped, true);
  }
  p.intentions.push(goal(0, 1));
  assert.equal(impact(p, clue, 3, true, 0, 1, { intentions: true }).placements.length, 0);
});
test("Shared and independent grouped clues keep all branch bindings after placement", () => {
  const p = blank(4);
  for (const e of [
    ambiguousLine([0, 1, 2]),
    ruleGroup("any", [
      { kind: "sum", cells: [0, 1], value: 5 },
      { kind: "thermo", cells: [1, 5] },
    ]),
  ]) {
    p.elements = [e];
    const r = impact(validate(p), e, 3, true, 5, 300, { rotate: true, mirror: true });
    assert.ok(r.placements.length > 1);
    for (const x of r.placements) {
      const copy = movedClue(e, 4, x);
      assert.deepEqual(copy.cells, x.cells);
      const q = validate({ ...p, elements: [e, copy] });
      assert.equal(x.count, new Engine(q).search(300).count);
    }
  }
});
test("Negative marks and independent shading stay compatible after rebuilding", () => {
  const p = blank(4);
  p.givens = grids[0].slice();
  p.field = { ...newField(4, "yin", true), connected: 0, noSquare: 0 };
  p.field.clues.fill(2, 4);
  const e = linkedClue("Two states", "", [[0, 1]], "A1 != A2", "", ["line"], [], ["field"]);
  p.elements = [e];
  p.intentions = [clueGoal(linkedClue("Shaded", "", [[1]], "A==1", "", ["ring"], [], ["field"]))];
  const r = impact(validate(p), e, 2, false, undefined, 2, { rotate: true, intentions: true });
  assert.ok(r.incompatible > 0);
  for (const x of r.placements) {
    const q = { ...p, elements: [e, movedClue(e, 4, x)] };
    assert.ok(intendedAnswer(q).length);
    assert.equal(new Engine(q).search(100).count, x.count);
  }
  const q = blank(4);
  q.elements = [{ kind: "negativeXV", cells: [], numbers: [5] }];
  q.houses = { rows: false, columns: false, regions: false };
  q.givens.fill(1);
  q.givens[0] = 0;
  q.givens[1] = 2;
  q.intentions = [goal(0, 3)];
  assert.equal(intendedAnswer(q).length, 0);
  const xv = { kind: "xv", cells: [], value: 5 };
  const a = impact(q, xv, 2, false, undefined, 300, { intentions: true });
  assert.equal(a.incompatible, 1);
  assert.deepEqual(
    a.placements.map((x) => x.cells),
    [[0, 1]],
  );
  for (const x of a.placements)
    assert.ok(intendedAnswer({ ...q, elements: [...q.elements, { ...xv, cells: x.cells }] }).length);
});
