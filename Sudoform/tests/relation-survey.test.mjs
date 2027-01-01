import assert from "node:assert/strict";
import test from "node:test";
import { surveyRelations, relationGoal } from "../dist/relation-survey.js";
import { blank, range, validate } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { settingExamples } from "../dist/setting-examples.js";
import { checkIntentions, constraintTest, intendedAnswer } from "../dist/intentions.js";
import { scl } from "../dist/scene.js";
import { bit } from "../dist/rules.js";

const example = (key) => settingExamples.find((e) => e.tool === key).make();

function oracle(p, request, solutions, complete = true) {
  const d = surveyRelations(p, request);
  const group = (k) => request.groups?.find((mask) => mask & bit(k)) ?? bit(k);
  const match = (row, i) => group(row[request.reference]) === group(row[i]);
  if (complete) assert.ok(d.pending.every((m) => m === 0));
  for (const i of range(p.n * p.n)) {
    const total = solutions.filter((row) => match(row, i)).length;
    if (d.counts) {
      assert.equal(d.counts.total, solutions.length);
      assert.equal(d.counts.same[i], total);
    }
    for (const [m, samples, count] of [
      [1, d.same, total],
      [2, d.different, solutions.length - total],
    ]) {
      if (d.pending[i] & m) {
        assert.equal(samples[i], -1);
        continue;
      }
      assert.equal(samples[i] !== -1, count !== 0);
      if (samples[i] !== -1) {
        const row = d.examples[samples[i]];
        assert.ok(solutions.some((valid) => valid.every((v, j) => v === row[j])));
        assert.equal(match(row, i), m === 1);
      }
    }
  }
  return d;
}

test("Witness sharing and bounded probes agree with every answer, including incomplete runs", () => {
  const p = blank(4),
    answers = new Engine(p).search(300, 300).samples;
  for (const reference of [0, 3, 5, 8, 15])
    for (const groups of [undefined, [5, 10], [1, 6, 8]]) {
      const request = { reference, groups, priority: 15 };
      for (const budget of [0, 1, 5, 24]) oracle(p, { ...request, budget }, answers, false);
      const d = oracle(p, request, answers);
      assert.equal(d.counts, undefined);
      assert.ok(d.examples.length < 32);
    }
  p.givens[0] = 2;
  p.elements = [{ kind: "dot", cells: [7, 11], value: 1 }];
  const subset = answers.filter((r) => r[0] === 2 && Math.abs(r[7] - r[11]) === 1);
  for (const i of range(16)) oracle(validate(p), { reference: i }, subset);
});

test("Different clone labels can be forced equal when every digit remains possible", () => {
  const p = example("identity");
  const e = new Engine(p);
  assert.equal(e.permutableDigits, 63);
  const report = surveyRelations(p, { reference: 17 });
  assert.ok(!report.pending.some(Boolean));
  assert.deepEqual(
    range(36).filter((i) => report.different[i] === -1),
    [0, 9, 17, 20, 28, 31],
  );
  assert.ok(report.same[0] >= 0);
  assert.ok(report.same[12] === -1);
  assert.equal(report.counts, undefined);
  const parity = surveyRelations(p, { reference: 17, groups: [21, 42] });
  assert.ok(!parity.pending.some(Boolean));
  assert.ok(parity.same.every((i) => i >= 0));
  assert.ok(parity.different[0] === -1);
  const counts = e.trueCandidates(10000);
  assert.deepEqual(counts.masks, Array(36).fill(63));
  for (let i = 0; i < 36; i++) for (let d = 0; d < 6; d++) assert.equal(counts.frequency[i * 16 + d], 9600);
});

test("Small answer sets give exact counts for equal, opposite and unresolved parity", () => {
  const p = example("coloring"),
    solutions = new Engine(p).search(10, 10).samples;
  const request = { reference: 0, groups: [341, 170] };
  const r = oracle(p, request, solutions);
  assert.equal(r.counts.total, 8);
  assert.equal(r.counts.same[1], 0);
  assert.equal(r.counts.same[2], 8);
  assert.equal(r.counts.same[4], 4);
  assert.equal(r.probes, 1);
  const unique = example("hints");
  assert.equal(oracle(unique, request, new Engine(unique).search(2, 2).samples).counts.total, 1);
});

test("An intention about a digit or group is independent of the public answers and other intentions", () => {
  const p = example("coloring"),
    initial = new Engine(p).search(10, 10).samples,
    before = scl(p);
  const request = { reference: 0, groups: [341, 170] };
  const original = surveyRelations(p, request);
  assert.deepEqual(relationGoal(9, request, 4, true), relationGoal(9, { ...request, reference: 4 }, 0, true));
  p.intentions = [relationGoal(9, request, 4, true), relationGoal(9, request, 1, false)];
  const check = checkIntentions(validate(p));
  assert.deepEqual(
    check.tests.map((t) => t.verdict),
    ["open", "forced"],
  );
  assert.equal(check.possible[0] % 2, check.possible[4] % 2);
  assert.notEqual(check.tests[0].counterexample[0] % 2, check.tests[0].counterexample[4] % 2);
  p.intentions.push(relationGoal(9, request, 4, false));
  const conflicting = checkIntentions(validate(p));
  assert.ok(!conflicting.possible.length);
  assert.deepEqual(
    conflicting.tests.map((t) => t.verdict),
    ["open", "forced", "open"],
  );
  assert.deepEqual(surveyRelations(p, request), original);
  assert.deepEqual(new Engine(p).search(10, 10).samples, initial);
  assert.deepEqual(scl(p), before);
  const q = example("identity");
  q.intentions = [relationGoal(6, { reference: 0 }, 17, false)];
  assert.equal(checkIntentions(validate(q)).tests[0].verdict, "impossible");
  assert.deepEqual(intendedAnswer(q), []);
});

test("Single-pair intentions handle directed complements without changing negated chains", () => {
  const p = blank(4);
  const pair = { kind: "custom", cells: [1, 8], table: [2, 3, 6, 1] };
  for (const positive of [true, false]) {
    for (const cells of [
      [1, 8],
      [1, 8, 3],
    ]) {
      const filter = constraintTest(p, { ...pair, cells }, positive, true);
      for (const a of [1, 2, 3, 4])
        for (const b of [1, 2, 3, 4])
          for (const c of [1, 2, 3, 4]) {
            const row = new Uint16Array(16).fill(15);
            row[1] = bit(a);
            row[8] = bit(b);
            row[3] = bit(c);
            const allowed =
              !!(pair.table[a - 1] & bit(b)) && (cells.length === 2 || !!(pair.table[b - 1] & bit(c)));
            assert.equal(filter.filter(row), allowed === positive);
          }
    }
  }
});

test("Inconsistent boards, hidden clues and invalid requests do not produce positive claims", () => {
  const p = blank(4);
  p.givens[0] = p.givens[1] = 1;
  const impossible = surveyRelations(p, { reference: 2 });
  assert.ok(impossible.impossible);
  assert.equal(impossible.examples.length, 0);
  const unknown = surveyRelations(p, { reference: 0, budget: 0 });
  assert.equal(unknown.impossible, false);
  assert.ok(unknown.pending.every((i) => i === 3));
  for (const request of [
    { reference: 16 },
    { reference: -1 },
    { reference: 0, groups: [1, 15] },
    { reference: 0, groups: [1, 2] },
    { reference: 0, budget: -1 },
  ])
    assert.throws(() => surveyRelations(p, request));
  assert.throws(() => relationGoal(4, { reference: 2 }, 2, true));
  p.elements = [{ kind: "light", cells: [3] }];
  assert.throws(() => surveyRelations(p, { reference: 0 }), /fog/);
});
