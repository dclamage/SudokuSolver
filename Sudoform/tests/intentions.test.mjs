import test from "node:test";
import assert from "node:assert/strict";
import { blank, validate } from "../dist/model.js";
import { scl } from "../dist/scene.js";
import { Engine } from "../dist/engine.js";
import { newField } from "../dist/fields.js";
import { checkIntentions, intendedAnswer, intentionRule } from "../dist/intentions.js";
import { alternatives, survey } from "../dist/layout-analysis.js";

const target = (cells, mask, mode = "every", count = 0, layer = "digits") => ({
  cells,
  mask,
  mode,
  count,
  layer,
});
test("intentions stay private and distinguish forced, open, impossible and joint conflicts", () => {
  const p = blank(4);
  const original = scl(p);
  p.intentions = [target([0], 1), target([1], 1), target([0, 1, 2, 3], 2, "some")];
  const r = checkIntentions(validate(p));
  assert.deepEqual(
    r.tests.map((t) => t.verdict),
    ["open", "open", "forced"],
  );
  assert.deepEqual(r.possible, []);
  assert.notEqual(r.tests[0].counterexample[0], 1);
  assert.deepEqual(scl(p), original);
  assert.equal(new Engine(p).search(1000).count, 288);
  p.intentions[1].mask = 2;
  const answer = intendedAnswer(p);
  assert.deepEqual(answer.slice(0, 2), [1, 2]);
  p.givens[0] = 2;
  assert.deepEqual(
    checkIntentions(p).tests.map((t) => t.verdict),
    ["impossible", "impossible", "forced"],
  );
  p.givens[1] = 2;
  assert.deepEqual(checkIntentions(p).tests, []);
  for (const bad of [
    target([0, 0], 1),
    target([], 2),
    target([1], 16),
    target([1], 1, "exactly", 2),
    target([1], 1, "some", 0, "layout"),
  ])
    assert.throws(() => validate({ ...p, intentions: [bad] }));
});
test("every type of classic Sudoku intention and its negation partition all 288 digit grids", () => {
  const p = blank(4),
    engine = new Engine(p),
    answers = engine.search(300, 300).samples;
  const area = [0, 1, 6, 11, 13, 15];
  for (const mode of ["every", "some", "none", "exactly", "least", "most"])
    for (let count = 0; count <= area.length; count++) {
      const t = target(area, 5, mode, count);
      const matches = answers.filter((a) => {
        const k = area.filter((i) => a[i] % 2).length;
        return {
          every: k === area.length,
          some: k > 0,
          none: k === 0,
          exactly: k === count,
          least: k >= count,
          most: k <= count,
        }[mode];
      }).length;
      for (const negate of [true, false]) {
        const e = new Engine(p, [...engine.rules, intentionRule(p, t, negate)]);
        assert.equal(e.search(300).count, negate ? 288 - matches : matches);
      }
    }
});

test("joint digit and star intentions, and independent uniqueness tests", () => {
  const p = blank(4);
  p.field = { ...newField(4, "stars", true), allowed: [1, 3] };
  p.intentions = [target([1], 2), target([1], 1, "every", 0, "layout")];
  let r = checkIntentions(validate(p));
  assert.deepEqual(r.possible, []);
  assert.deepEqual(
    r.tests.map((t) => t.verdict),
    ["open", "open"],
  );
  p.intentions[0].mask = 1;
  r = checkIntentions(p);
  assert.equal(r.possible[1], 1);
  assert.equal(r.possible[17], 1);
  const both = alternatives(p);
  assert.equal(both.digits.length, 32);
  assert.equal(both.layout.length, 32);
  p.field.clues[1] = 1;
  const fixed = alternatives(p);
  assert.equal(fixed.layout.length, 0);
  assert.equal(fixed.digits.length, 32);
  p.givens = Array.from("2134342112434312", Number);
  p.field.clues[1] = 0;
  const two = alternatives(p);
  assert.deepEqual(two.digits, []);
  assert.notDeepEqual(two.first, two.layout);
  assert.deepEqual(two.first.slice(0, 16), two.layout.slice(0, 16));
  assert.equal(scl(p, two.first).metadata.solution, p.givens.join(""));
  assert.equal(scl(p).overlays.length, 0);
  p.field.clues[1] = 1;
  assert.equal(scl(p).overlays.length, 1);
  assert.equal(alternatives(p).layout.length, 0);
});
test("impact for every size, end, snake cell and connection against full 5×5 enumeration", () => {
  const p = blank(5);
  p.houses = { rows: false, columns: false, regions: false };
  p.field = newField(5, "snake");
  const solutions = new Engine(validate(p)).search(150, 150).samples;
  assert.equal(solutions.length, 120);
  for (const brush of [1, 2, 3, 4, 5, 6, 7]) {
    const s = survey(p, brush, 125);
    for (let i = 0; i < 25; i++) {
      const q = structuredClone(p);
      q.field.clues[i] = brush;
      assert.equal(s.cells[i], new Engine(q).search(125).count);
    }
    if (brush === 1) {
      assert.equal(s.edges.length, 40);
      for (const edge of s.edges) {
        const count = solutions.filter((l) => l[edge.a] === 1 && l[edge.b] === 1).length;
        assert.equal(edge.count, count);
        assert.equal(edge.forced, count === 120);
      }
    }
  }
  assert.equal(scl(p, solutions[0]).metadata.solution, undefined);
  assert.deepEqual(scl(p).regions, []);
  assert.doesNotMatch(scl(p).metadata.rules, /Fill each cell/);
  p.field.clues[0] = p.field.clues[1] = 1;
  assert.ok(survey(p, 1, 5).edges.find((e) => e.a === 0 && e.b === 1).forced);
  p.intentions = [target([0, 1], 1, "every", 0, "layout")];
  assert.equal(checkIntentions(validate(p)).tests[0].verdict, "forced");
});
test("capped preview is never treated as absence of a star, shade or route", () => {
  for (const kind of ["stars", "yin", "snake"]) {
    const p = blank(4);
    p.field = newField(4, kind, true);
    const e = new Engine(validate(p));
    for (const brush of [1, 2, ...(kind === "snake" ? [3, 4, 5, 7] : [])]) {
      const result = survey(p, brush, 10);
      for (let i = 0; i < 16; i++) {
        const q = structuredClone(p);
        q.field.clues[i] = brush;
        assert.equal(result.cells[i], new Engine(q).search(10).count);
      }
    }
    assert.ok(e.search().count);
  }
});

import { clueGoal } from "../dist/intention-model.js";
import { emptyChaos } from "../dist/chaos.js";
import { ruleGroup } from "../dist/model.js";

test("whole clue goals and their complements partition the public answers", () => {
  const p = blank(4),
    line = { kind: "thermo", cells: [0, 1, 2] };
  const g = ruleGroup("any", [line, { kind: "arrow", cells: [0, 1, 5] }]);
  for (const clue of [line, g, { kind: "knight", cells: [] }]) {
    const count = new Engine(validate({ ...p, elements: [clue] })).search(288).count;
    for (const positive of [true, false]) {
      const t = clueGoal(clue, positive);
      const q = validate({ ...p, intentions: [t] });
      const base = new Engine(q);
      const actual = new Engine(q, [...base.rules, intentionRule(q, t)]).search(288).count;
      assert.equal(actual, positive ? count : 288 - count);
      assert.deepEqual(scl(q), scl(p));
      assert.equal(base.search(300).count, 288);
    }
  }
});
test("a private dot cannot exempt an edge from a public negative rule", () => {
  const p = blank(4);
  p.houses = { rows: false, columns: false, regions: false };
  p.elements = [{ kind: "negativeRatio", cells: [] }];
  p.intentions = [clueGoal({ kind: "dot", value: 2, cells: [0, 1] })];
  assert.equal(checkIntentions(validate(p)).tests[0].verdict, "impossible");
  p.intentions[0].mask = 2;
  assert.equal(checkIntentions(p).tests[0].verdict, "forced");
  for (const clue of [
    { kind: "thermo", cells: [0, 55] },
    { kind: "fog", cells: [0] },
    { kind: "group", cells: [0] },
  ]) {
    assert.throws(() => validate({ ...p, intentions: [clueGoal(clue)] }));
  }
});
test("private region sums use the actual shape of each chaos answer", () => {
  const p = blank(4);
  p.chaos = emptyChaos();
  const e = { kind: "regionSum", cells: [0, 1, 2] };
  const t = clueGoal(e);
  const q = validate({ ...p, intentions: [t] });
  const base = new Engine(q);
  const all = base.search(14000, 14000).samples;
  const expected = all.filter((a) => {
    const sums = [];
    for (const c of e.cells) {
      if (c === 0 || a[16 + c] !== a[15 + c]) sums.push(0);
      sums[sums.length - 1] += a[c];
    }
    return sums.every((x) => x === sums[0]);
  }).length;
  assert.ok(expected > 0 && expected < all.length);
  for (const no of [true, false])
    assert.equal(
      new Engine(q, [...base.rules, intentionRule(q, t, no)]).search(14000).count,
      no ? all.length - expected : expected,
    );
});
