import assert from "node:assert/strict";
import test from "node:test";
import { Engine } from "../dist/engine.js";
import { blank, validate, ruleGroup } from "../dist/model.js";
import { linkedClue } from "../dist/link-presets.js";
import { combinations } from "../dist/branch-analysis.js";
import { checkIntentions, intendedAnswer, intentionRules } from "../dist/intentions.js";
import { clueGoal } from "../dist/intention-model.js";
import { emptyChaos } from "../dist/chaos.js";
import { startLogic, movesFor } from "../dist/logic.js";
import { scl } from "../dist/scene.js";
import { review } from "../dist/review.js";

const base = blank(4);
const grids = new Engine(base).search(300, 300).samples;
const values = [1, 2, 3, 4];
const red = (cell, expr = "A==red", declaration = "shared red=1..4") =>
  linkedClue("Red", "", [[cell]], expr, declaration);
const puzzle = (...elements) => validate({ ...blank(4), elements });
const key = (board) => board.join("");
function equalAnswers(q, expected) {
  const e = new Engine(validate(q));
  const result = e.search(300, 300);
  assert.equal(result.count, expected.length);
  assert.deepEqual(result.samples.map(key).sort(), expected.map(key).sort());
  if (!expected.length) return;
  const tc = e.trueCandidates(3);
  for (let i = 0; i < 16; i++)
    for (const v of values)
      assert.equal(tc.frequency[16 * i + v - 1], Math.min(3, expected.filter((a) => a[i] === v).length));
}

test("shared values bind outside nested choices, including count comparisons and an ordinary digit test", () => {
  const nested = ruleGroup("one", [red(6), { kind: "values", cells: [7], numbers: [1, 2] }]);
  for (const [operator, check] of Object.entries({
    eq: (c) => c === 1,
    ne: (c) => c !== 1,
    gt: (c) => c > 1,
    ge: (c) => c >= 1,
    lt: (c) => c < 1,
    le: (c) => c <= 1,
  })) {
    const vote = ruleGroup("count", [nested, red(11), ruleGroup("none", [red(15)])]);
    Object.assign(vote.group, { operator, threshold: 1 });
    const expected = grids.filter((a) =>
      check(Number((a[6] === a[0]) !== a[7] <= 2) + Number(a[11] === a[0]) + Number(a[15] !== a[0])),
    );
    equalAnswers(puzzle(red(0), vote), expected);
  }
  equalAnswers(puzzle(ruleGroup("all", [red(0), red(1)])), []);
  equalAnswers(puzzle(ruleGroup("none", [red(0)])), grids);
  equalAnswers(puzzle(ruleGroup("one", [red(0), red(1)])), grids);
});

test("a mixed branch preserves local parameters and correlated shared keys in opposite orders", () => {
  const a = red(0, "A==x", "shared x=1..4");
  const b = red(1, "A==x+y", "shared x=1..4;shared y=1..4");
  const c = red(4, "A+offset==y", "shared y=1..4;offset=0..1");
  const d = red(9, "A+x==y", "shared y=1..4;x=1..2");
  const e = red(8, "A==y", "shared y=1..4");
  const q = puzzle(a, ruleGroup("one", [b, ruleGroup("all", [c, d])]), e);
  equalAnswers(
    q,
    grids.filter(
      (g) => (g[1] === g[0] + g[8]) !== ([0, 1].includes(g[8] - g[4]) && [1, 2].includes(g[8] - g[9])),
    ),
  );
});

test("shared branch cases can overlap but each case and the public puzzle count distinct grids", () => {
  const q = puzzle(ruleGroup("any", [red(0), red(1)]));
  for (const cap of [300, 10]) {
    const r = combinations(q, 0, cap);
    assert.equal(r.shared, true);
    assert.equal(r.total, Math.min(cap, 288));
    assert.deepEqual(
      r.combinations.map((c) => c.count),
      [r.total, r.total, 0],
    );
    assert.ok(!r.combinations.some((c) => c.incomplete));
    for (const [i, row] of r.combinations.slice(0, 2).entries())
      assert.equal(row.readings, "red = " + row.example[i]);
  }
  const fixed = puzzle(q.elements[0], red(6));
  const r = combinations(fixed, 0, 300);
  assert.deepEqual(
    r.combinations.map((c) => c.count),
    [0, 1].map((i) => grids.filter((a) => a[6] === a[i]).length).concat(0),
  );
});

test("private goals require one joint witness and test public alternatives individually", () => {
  const q = puzzle(red(0, "A<=red"));
  q.givens = grids.find((g) => g[0] === 1).slice();
  q.intentions = [clueGoal(red(0)), clueGoal(red(1))];
  const r = checkIntentions(validate(q));
  assert.equal(r.possible.length, 0);
  assert.deepEqual(
    r.tests.map((t) => t.verdict),
    ["open", "open"],
  );
  assert.deepEqual(
    r.tests.map((t) => t.counterexample),
    [q.givens, q.givens],
  );
  for (const [i, t] of r.tests.entries()) {
    assert.match(t.readings, /^red = [1-4]$/);
    assert.notEqual(t.readings, "red = " + q.givens[i]);
  }
  assert.equal(new Engine(q).search(300).count, 1);
  assert.equal(new Engine(q, [...intentionRules(q), ...new Engine(q).rules]).search(300).count, 0);
  q.intentions[1].mask = 2;
  assert.deepEqual(intendedAnswer(q), q.givens);
  assert.equal(checkIntentions(q).readings, "red = 1");
  q.elements = [];
  q.intentions[1].mask = 1;
  assert.equal(intendedAnswer(q).length, 0);
});

test("private positive, negative and nested clues respect an established public key, without leaking", () => {
  const q = puzzle(red(0));
  const old = scl(q);
  q.intentions = [
    clueGoal(red(1)),
    clueGoal(red(1), false),
    clueGoal(ruleGroup("one", [red(1), red(0)])),
    clueGoal(red(0, "A==red", "shared red=2..3")),
  ];
  assert.deepEqual(
    checkIntentions(validate(q)).tests.map((t) => t.verdict),
    ["impossible", "forced", "forced", "open"],
  );
  assert.deepEqual(scl(q), old);
  assert.equal(new Engine(q).search(300).count, 288);
  q.intentions = q.intentions.slice(1);
  const answer = intendedAnswer(q);
  assert.ok([2, 3].includes(answer[0]));
  q.givens[0] = 4;
  assert.equal(checkIntentions(q).tests[2].verdict, "impossible");
});

test("shared branch votes on unknown regions use the completed partition", () => {
  const q = { ...blank(4), chaos: emptyChaos() };
  const all = new Engine(q).search(20000, 20000);
  const region = linkedClue(
    "Crossings",
    "",
    [[1, 2, 6, 5]],
    "count(A,d==1)==red",
    "shared red=0..3",
    [],
    [],
    ["border"],
  );
  const goal = ruleGroup("none", [region]);
  const ok = (g) =>
    g[0] !==
      [
        [1, 2],
        [2, 6],
        [6, 5],
      ].filter(([x, y]) => g[16 + x] !== g[16 + y]).length && g[0] <= 3;
  const expected = all.samples.filter(ok);
  q.elements = [red(0), goal];
  const result = new Engine(validate(q)).search(20000, 20000);
  assert.equal(result.count, expected.length);
  assert.ok(result.samples.every(ok));
  q.elements.pop();
  q.intentions = [clueGoal(goal)];
  assert.ok(ok(intendedAnswer(validate(q))));
});

test("fog withholds a hidden group and removal audit compares public answers, not key changes", () => {
  const group = ruleGroup("one", [red(6), red(12)]);
  const q = puzzle(red(0), group);
  q.givens[0] = 1;
  const state = startLogic(q);
  state.visible = [0];
  assert.deepEqual(movesFor(q, state, false), movesFor({ ...q, elements: [q.elements[0]] }, state, false));
  const same = puzzle(red(0), ruleGroup("any", [red(0), red(1)]));
  assert.ok(review(same).rows.every((t) => t.verdict === "same"));
  assert.ok(review(q).rows.some((t) => t.verdict === "needed"));
});
