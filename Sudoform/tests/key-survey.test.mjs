import assert from "node:assert/strict";
import test from "node:test";
import { Engine } from "../dist/engine.js";
import { blank, ruleGroup, validate } from "../dist/model.js";
import { linkedClue, linkExample } from "../dist/link-presets.js";
import { clueGoal } from "../dist/intention-model.js";
import { surveyKey } from "../dist/key-survey.js";

const grids = new Engine(blank(4)).search(300, 300).samples;
const target = (i, expr = "A==red", keys = "shared red=1..4") => linkedClue("Target", "", [[i]], expr, keys);

test("mystery cage values have distinct public counts and load an intended example where possible", () => {
  const p = blank(4);
  p.elements = [linkExample("mystery", p).rule];
  p.intentions = [{ cells: [0], mask: 8, mode: "every", layer: "digits", count: 0 }];
  validate(p);
  const prior = structuredClone(p);
  for (const cap of [1, 300]) {
    const updates = [];
    const rows = surveyKey(p, 0, "rose", cap, true, (r) => updates.push(r.length));
    assert.equal(rows.length, 10);
    assert.deepEqual(updates, [8]);
    for (const row of rows) {
      const matching = grids.filter((g) => g[0] + g[1] === row.value);
      assert.deepEqual([row.count, row.capped], [Math.min(cap, matching.length), matching.length > cap]);
      if (!matching.length) {
        assert.equal(row.example, undefined);
        continue;
      }
      assert.equal(
        row.intended,
        matching.some((g) => g[0] === 4),
      );
      assert.ok(matching.some((g) => g.join() === row.example.join()));
      if (row.intended) assert.equal(row.example[0], 4);
    }
  }
  assert.deepEqual(p, prior);
});

test("each key probe respects nested votes, additional locals and incompatible joint goals", () => {
  const p = blank(4);
  p.elements = [
    target(0, "A+shift<=red", "shared red=1..4;shift=0..1"),
    ruleGroup("one", [target(1), target(6)]),
  ];
  p.intentions = [clueGoal(target(1)), clueGoal(target(6))];
  const rows = surveyKey(validate(p), 0, "red", 300, true);
  for (const row of rows) {
    const expected = grids.filter((g) => g[0] <= row.value && (g[1] === row.value) !== (g[6] === row.value));
    assert.equal(row.count, expected.length);
    if (row.count) assert.equal(row.intended, false);
  }
  assert.throws(() => surveyKey(p, 0, "shift", 1), /shared/);
  assert.throws(() => surveyKey(p, 0, "red", 0), /cap/);
  assert.throws(() => surveyKey(p, 1, "red", 1), /linked/);
});

test("public answers may support several different values and are counted once per value", () => {
  const p = blank(4);
  p.elements = [target(0, "A<=red")];
  const rows = surveyKey(validate(p), 0, "red", 300, true);
  assert.deepEqual(
    rows.map((row) => row.count),
    [72, 144, 216, 288],
  );
  assert.equal(new Engine(p).search(300).count, 288);
  p.elements.push(target(2, "A<=red", "shared red=3..4"));
  assert.deepEqual(
    surveyKey(p, 0, "red", 300, true)
      .slice(0, 2)
      .map((o) => o.count),
    [0, 0],
  );
});
