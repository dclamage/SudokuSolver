import assert from "node:assert/strict";
import test from "node:test";
import { blank, validate, ambiguousLine, ruleGroup } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { impact, movedClue, placements } from "../dist/impact.js";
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

test("Counting renamed digits preserves givens and repeated values on a clue", () => {
  const p = blank(4);
  p.givens[0] = 3;
  const all = grids.filter((g) => g[0] === 3);
  const engine = new Engine(p);
  assert.equal(engine.permutableDigits, 0b1011);
  const kinds = [
    ["arrow", ([a, b, c]) => a === b + c],
    ["sum", ([a, b, c]) => a + b + c === 6, 6],
    ["killer", ([a, b, c]) => a + b + c === 6 && new Set([a, b, c]).size === 3, 6],
    ["renban", (d) => new Set(d).size === 3 && Math.max(...d) - Math.min(...d) === 2],
    ["palindrome", ([a, , c]) => a === c],
  ];
  for (const [kind, matches, value] of kinds) {
    const template = { kind, cells: [], value };
    for (const trialCap of [1, 2, 6, 24]) {
      const report = impact(p, template, 3, true, undefined, 1, { trialCap });
      const expected = placements(4, kind, 3, true)
        .map((cells) => {
          const n = all.filter((g) => matches(cells.map((i) => g[i]))).length;
          return { cells, count: Math.min(n, trialCap), capped: n > trialCap };
        })
        .filter((row) => row.count)
        .sort((a, b) => a.count - b.count || a.capped - b.capped);
      assert.deepEqual(report.placements, expected, kind);
    }
  }
});

test("A label permutation is not a new answer without a full house", () => {
  const p = blank(4);
  p.houses = { rows: false, columns: false, regions: false };
  p.elements = [{ kind: "palindrome", cells: [0, 1] }];
  for (let i = 1; i < 15; i++) p.elements.push({ kind: "palindrome", cells: [i, i + 1] });
  const engine = new Engine(p);
  assert.equal(engine.permutableDigits, 0);
  assert.equal(engine.search(10).count, 4);
  const r = impact(p, { kind: "odd", cells: [] }, 1, false, undefined, 1, { trialCap: 2 });
  assert.equal(r.tested, 16);
  assert.equal(r.placements.length, 16);
  assert.ok(r.placements.every((row) => row.count === 2 && !row.capped));
});

test("Disjoint sampling never counts the same board twice or changes later exact searches", () => {
  const p = blank(4);
  const engine = new Engine(p);
  const found = engine.variedSamples(8);
  const actual = new Set(found.map((a) => a.join("")));
  const valid = new Set(grids.map((a) => a.join("")));
  assert.equal(actual.size, found.length);
  assert.ok(actual.size >= 96);
  assert.ok([...actual].every((a) => valid.has(a)));
  assert.equal(engine.sampleSpace(2, 200).complete, false);
  const all = engine.sampleSpace(2, 288);
  assert.ok(all.complete);
  assert.equal(all.samples.length, 288);
  assert.deepEqual(new Set(all.samples.map((a) => a.join(""))), valid);
  assert.equal(engine.search(300).count, 288);
});

test("Whole-board sampling honors the public trial cap when a longer search finishes", () => {
  const p = blank(6);
  const answer = new Engine(p).firstAnswer();
  p.givens = answer.map((d) => (d > 2 ? d : 0));
  p.elements = [{ kind: "odd", cells: [answer.indexOf(3)] }];
  p.intentions = [goal(answer.indexOf(1), 1)];
  const engine = new Engine(p);
  const base = engine.search(5000, 5000);
  assert.ok(base.count > 1 && !base.capped);
  const r = impact(p, { kind: "odd", cells: [] }, 1, false, undefined, 1, {
    intentions: true,
    trialCap: 1,
  });
  assert.equal(r.base, 1);
  assert.equal(r.capped, true);
  const intended = base.samples.filter((s) => s[answer.indexOf(1)] === 1);
  assert.equal(r.placements.length, answer.filter((_, i) => intended.some((s) => s[i] % 2)).length);
  for (const {
    cells: [i],
    count,
    capped,
    compatible,
  } of r.placements) {
    assert.ok(intended.some((s) => s[i] % 2));
    assert.equal(count, 1);
    assert.equal(capped, base.samples.filter((s) => s[i] % 2).length > 1);
    assert.equal(compatible, undefined);
  }
});
