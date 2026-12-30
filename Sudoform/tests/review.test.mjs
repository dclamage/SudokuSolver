import test from "node:test";
import assert from "node:assert/strict";
import { blank, validate } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { review } from "../dist/review.js";
import { without } from "../dist/removals.js";
import { newField } from "../dist/fields.js";
import { emptyRoute } from "../dist/route.js";
import { emptyChaos } from "../dist/chaos.js";
import { normalizeRegions } from "../dist/region-plan.js";

function answers(p) {
  const r = new Engine(validate(p)).search(18000, 18000);
  assert.ok(!r.capped);
  return r.samples
    .map((a) =>
      p.chaos
        ? a
            .slice(0, 16)
            .concat(normalizeRegions(a.slice(16)))
            .join()
        : a.join(),
    )
    .sort();
}
function verify(p) {
  const a = answers(p);
  const reviewResult = review(p);
  assert.ok(reviewResult.rows.length > 0);
  for (const { item, verdict, witness } of reviewResult.rows) {
    const trial = without(p, item);
    const b = answers(trial);
    assert.notEqual(verdict, "unresolved");
    if (verdict === "same") assert.deepEqual(a, b);
    else if (verdict === "changed") assert.ok(b.length < a.length);
    else {
      assert.ok(b.some((s) => !a.includes(s)));
      if (!p.chaos) assert.ok(b.includes(witness.join()) && !a.includes(witness.join()));
    }
  }
}
test("reviewing each clue independently never authorizes a simultaneous removal", () => {
  const p = blank(4);
  p.givens.splice(0, 4, 1, 2, 3, 4);
  const first = review(p);
  assert.equal(first.rows.filter((x) => x.verdict === "same").length, 4);
  const q = without(p, first.rows[0].item);
  assert.ok(review(q).rows.every((x) => x.verdict === "needed" && x.witness.length));
  assert.ok(review(q, -1, [1]).rows.length === 1);
  assert.ok(review(q, -1, [], undefined, 0).rows.every((x) => x.verdict === "unresolved"));
  verify(q);
});
test("goal protection is distinct from preserving overall uniqueness", () => {
  const p = blank(4);
  p.givens.splice(0, 4, 1, 2, 0, 4);
  p.givens[4] = 3;
  p.intentions = [{ layer: "digits", cells: [2], mask: 4, mode: "every", count: 0 }];
  assert.equal(review(p, 0, [4]).rows[0].verdict, "same");
  assert.equal(review(p, -1, [4]).rows[0].verdict, "needed");
  p.intentions[0].mask = 1;
  assert.throws(() => review(p, 0), /not forced/);
});
test("rule, center mark, layout, step and partition removals agree with full solution sets", () => {
  const p = blank(4);
  p.elements = [
    { kind: "dot", cells: [0, 1], value: 1 },
    { kind: "thermo", cells: [0, 1, 2] },
  ];
  p.givenMarks = { center: [3, ...Array(15).fill(0)], corner: Array(16).fill(0) };
  verify(p);
  const b = blank(4);
  b.houses = { rows: false, columns: false, regions: false };
  b.field = newField(4, "stars");
  b.field.clues[1] = 1;
  verify(b);
  delete b.field;
  b.route = emptyRoute(4);
  b.route.links = [[0, 1]];
  b.route.blocked = [[5, 6]];
  verify(b);
  const c = blank(4);
  c.chaos = emptyChaos();
  c.chaos.borders = [[0, 1]];
  c.chaos.joins = [[2, 3]];
  verify(c);
});
test("removing a mark under a negative rule can make an answer disappear", () => {
  const p = blank(4);
  p.houses = { rows: false, columns: false, regions: false };
  p.givens.fill(1);
  p.givens[0] = 2;
  p.elements = [
    { kind: "negativeRatio", cells: [] },
    { kind: "dot", cells: [0, 1], value: 2 },
    { kind: "dot", cells: [0, 4], value: 2 },
  ];
  const check = review(p);
  assert.ok(check.rows.filter((r) => r.item.label.endsWith("Black")).every((r) => r.verdict === "changed"));
  verify(p);
});
