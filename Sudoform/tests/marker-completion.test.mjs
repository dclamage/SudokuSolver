import assert from "node:assert/strict";
import test from "node:test";
import { edgesOf } from "../dist/chaos.js";
import { Engine } from "../dist/engine.js";
import { canComplete, completeMarkers, withMarkers } from "../dist/marker-completion.js";
import { clueGoal } from "../dist/intention-model.js";
import { blank, ruleGroup, validate } from "../dist/model.js";

const dots = { kind: "dot", black: false, protect: false };
const xv = { kind: "xv", black: false, protect: false };
const classic = new Engine(blank(4)).search(300, 300).samples;
const globalRule = (kind, numbers) => ({ kind, cells: [], numbers });
function fixed(...rules) {
  const p = blank(4);
  p.givens = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
  p.elements = rules;
  return p;
}

test("all 288 classic answers produce exactly the required dots under each tie preference", () => {
  const p = blank(4);
  p.elements = [globalRule("negativeRatio"), globalRule("negativeDifference")];
  for (const black of [false, true])
    for (const answer of classic) {
      p.givens = answer;
      const expected = [];
      for (const cells of edgesOf(4)) {
        const [x, y] = cells.map((i) => answer[i]);
        const ratio = 2 * x === y || 2 * y === x;
        const consecutive = Math.abs(x - y) === 1;
        if (ratio || consecutive)
          expected.push({ kind: "dot", cells, value: ratio && (black || !consecutive) ? 2 : 1 });
      }
      const result = completeMarkers(p, { ...dots, black });
      assert.equal(result.complete, true);
      assert.equal(result.unchanged, false);
      assert.deepEqual(result.plans, [{ additions: expected, example: answer }]);
      const q = withMarkers(p, result.plans[0]);
      validate(q);
      assert.deepEqual(new Engine(q).firstAnswer(), answer);
    }
});

test("strict colors and numbered markers retain their original exemptions", () => {
  const p = fixed(globalRule("negativeRatio"), globalRule("negativeDifference"));
  p.eitherDotColor = false;
  assert.deepEqual(completeMarkers(p, dots), { plans: [], unchanged: false, complete: true });
  p.elements.push({ kind: "dot", cells: [1, 0], value: 2 });
  assert.equal(completeMarkers(p, dots).plans.length, 0);
  p.eitherDotColor = true;
  const marker = { kind: "difference", cells: [5, 4], value: 1 };
  p.elements.push(marker);
  const before = structuredClone(p);
  const x = completeMarkers(p, dots).plans[0];
  assert.equal(x.additions.length, 14);
  assert.ok(!x.additions.some((e) => e.cells.join() === "0,1" || e.cells.join() === "4,5"));
  assert.deepEqual(p, before);
  const q = withMarkers(p, x);
  assert.equal(q.elements[3], marker);
  assert.equal(new Engine(q).search().count, 1);
  assert.deepEqual(completeMarkers(q, dots), { plans: [], complete: true, unchanged: true });
});

test("custom negative values add numbered dots and leave other clue families intact", () => {
  const p = fixed(globalRule("negativeRatio", [3]), globalRule("negativeDifference", [2]));
  const other = { kind: "xv", cells: [2, 1], value: 5 };
  p.elements.push(other);
  const plan = completeMarkers(p, { ...dots, black: true }).plans[0];
  assert.ok(plan.additions.some((e) => e.kind === "ratio" && e.value === 3));
  assert.ok(plan.additions.some((e) => e.kind === "difference" && e.value === 2));
  const q = withMarkers(p, plan);
  validate(q);
  assert.equal(q.elements[2], other);
  assert.equal(new Engine(q).search().count, 1);
});

test("private clues apply to the completed edges and never change the public solution count", () => {
  const p = blank(4);
  p.elements = [globalRule("negativeXV")];
  p.intentions = [
    clueGoal(globalRule("negativeXV")),
    { layer: "digits", mode: "every", count: 0, cells: [0], mask: 1 },
  ];
  validate(p);
  const x = completeMarkers(p, { ...xv, protect: true });
  assert.ok(x.plans.length > 0);
  const sets = new Set();
  let prior = 0,
    multiple = false;
  for (const plan of x.plans) {
    assert.equal(plan.example[0], 1);
    assert.ok(plan.additions.length >= prior);
    prior = plan.additions.length;
    sets.add(JSON.stringify(plan.additions));
    const q = withMarkers(p, plan);
    const edges = new Set(plan.additions.map((e) => e.cells.join()));
    const answers = classic.filter((grid) =>
      edgesOf(4).every(([a, b]) => (grid[a] + grid[b] === 5) === edges.has([a, b].join())),
    );
    assert.ok(answers.some((a) => String(a) === String(plan.example)));
    if (answers.some((a) => a[0] !== 1)) multiple = true;
    assert.equal(new Engine(q).search(300, 0).count, answers.length);
  }
  assert.equal(sets.size, x.plans.length);
  assert.ok(multiple);
  p.intentions.push({ ...p.intentions[1], mask: 2 });
  assert.equal(completeMarkers(p, { ...xv, protect: true }).plans.length, 0);
  assert.ok(completeMarkers(p, xv).plans.length > 0);
});

test("an unrepresentable XV sum and a conditional negative never become a false repair", () => {
  const p = fixed(globalRule("negativeXV", [3, 5]));
  assert.equal(completeMarkers(p, xv).plans.length, 0);
  p.elements.push(ruleGroup("any", [globalRule("negativeXV"), { kind: "values", cells: [0], numbers: [1] }]));
  assert.equal(canComplete(p, "xv"), false);
  assert.throws(() => completeMarkers(p, xv), /unconditional/);
  assert.equal(canComplete(p, "dot"), false);
});

test("sets are sampled without claiming completeness and the original stays immutable", () => {
  const p = blank(6);
  p.elements = [globalRule("negativeXV")];
  const before = structuredClone(p);
  const result = completeMarkers(p, xv);
  assert.equal(result.complete, false);
  assert.equal(result.plans.length, 12);
  for (const plan of result.plans) {
    assert.ok(plan.additions.length);
    assert.ok(plan.additions.every((e) => e.kind === "xv" && [5, 10].includes(e.value)));
    validate(withMarkers(p, plan));
  }
  assert.deepEqual(p, before);
});
