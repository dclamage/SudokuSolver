import test from "node:test";
import assert from "node:assert/strict";
import { blank, validate, ruleGroup } from "../dist/model.js";
import { testLinked, resolveInputs, linkProgram } from "../dist/linked.js";
import { linkNames, linkExample, linkedClue } from "../dist/link-presets.js";
import { Engine } from "../dist/engine.js";
import { newField } from "../dist/fields.js";
import { emptyRoute, stepVariables, routeOffset } from "../dist/route.js";
import { makeDefinition, parsePack, emptyPack, stampAt, instantiate } from "../dist/library.js";
import { clueGoal } from "../dist/intention-model.js";
import { checkIntentions } from "../dist/intentions.js";
import { scl } from "../dist/scene.js";

test("Linked examples agree with their sample and survive a project round trip", () => {
  const p = blank(9);
  p.field = newField(9, "yin", true);
  p.route = emptyRoute(9, "loop", true);
  for (const key of Object.keys(linkNames)) {
    if (key === "custom") continue;
    const { rule, sample } = linkExample(key, p);
    const q = validate(JSON.parse(JSON.stringify({ ...p, elements: [rule] })));
    const result = testLinked(q, q.elements[0], sample.join(" "));
    assert.ok(result.valid && result.complete, key);
  }
  const { rule } = linkExample("candy", p);
  const { values, combinations } = testLinked(p, rule, "12 23 24 14 37");
  assert.equal(combinations, 1);
  assert.deepEqual(
    values.map((v) => v.values),
    [[1], [2], [3], [4]],
  );
  assert.equal(testLinked(p, rule, "12 23 24 14 38").failure, 6);
  assert.equal(testLinked(p, rule, "12 23 24 14 ..").complete, false);
  const out = scl({ ...p, elements: [rule] });
  assert.match(out.metadata.rules, /Candy Dots/);
  assert.equal(out.overlays.filter((o) => o.backgroundColor === "#d65264").length, 2);
});

test("Multiple valid hidden keys count once per filled board", () => {
  const p = blank(4);
  p.elements = [linkedClue("Range", "", [[0]], "key >= A", "key = 1..5")];
  const engine = new Engine(validate(p));
  assert.equal(engine.search(300).count, 288);
  assert.equal(engine.trueCandidates(300).frequency[0], 72);
  assert.equal(testLinked(p, p.elements[0], "3").combinations, 3);
  p.elements = [linkExample("match", p).rule];
  assert.ok(new Engine(p).search(1).count);
});

test("Shared sums and distinctness support negative, overlapping and repeated inputs", () => {
  const p = blank(4);
  const e = linkedClue(
    "Same total",
    "",
    [
      [0, 1],
      [1, 2],
    ],
    "sum(A)==key\nsum(B)==key",
    "key = 1..7",
  );
  assert.throws(() => testLinked(p, e, "12 31"), /conflicts/);
  assert.equal(testLinked(p, e, "12 21").valid, true);
  assert.equal(testLinked(p, e, "12 23").valid, false);
  assert.equal(new Engine({ ...p, elements: [e] }).search(1).count, 0);
  p.intentions = [clueGoal(e, false)];
  assert.equal(checkIntentions(validate(p)).tests[0].verdict, "forced");
  e.linked.checks = "key < 2\nkey > 2";
  assert.equal(testLinked(p, e, "12 23").failure, 2);
});

test("Layout and route inputs resolve to separate domains, including inside a nested group and a private intention", () => {
  const p = blank(4);
  p.field = newField(4, "yin", true);
  p.route = emptyRoute(4, "loop", true);
  const e = linkedClue(
    "Corner",
    "",
    [[0], [0], [0], [0, 1]],
    "A==1 && B==1 && C==1 && D==1",
    "",
    [],
    [],
    ["digit", "field", "visit", "step"],
  );
  const [[a], [b], [c], [d]] = linkProgram(p, e).inputs;
  assert.deepEqual([a, b, c, d], [0, 16, routeOffset(p), stepVariables(p, [0, 1])[0]]);
  const group = ruleGroup("any", [e, { kind: "values", cells: [0], numbers: [2] }]);
  p.elements = [group];
  p.givens[0] = 1;
  const answer = new Engine(validate(p)).firstAnswer();
  assert.deepEqual(
    [a, b, c, d].map((i) => answer[i]),
    [1, 1, 1, 1],
  );
  p.intentions = [clueGoal(e, false)];
  assert.equal(checkIntentions(validate(p)).tests[0].verdict, "impossible");
  const pack = { ...emptyPack(), rules: [makeDefinition(p, e, "Corner", "test")] };
  const copy = instantiate(parsePack(JSON.stringify(pack)).rules[0]);
  const moved = stampAt(copy, 4, 5, 1);
  assert.deepEqual(resolveInputs(moved), [[5], [5], [5], [5, 9]]);
  assert.throws(() => validate({ ...blank(4), elements: [moved] }), /layer/);
});

test("Pure layout inputs participate in search and exclusions", () => {
  const p = blank(4);
  p.houses = { rows: false, columns: false, regions: false };
  p.regions.fill(0);
  p.field = { ...newField(4, "yin"), connected: 0, noSquare: 0 };
  p.elements = [linkExample("occupied", p).rule];
  const result = new Engine(validate(p)).search(30000);
  assert.equal(result.count, 3 * 2 ** 13);
});

test("Reject malformed indices, expressions and unbounded parameters while keeping arithmetic failures local", () => {
  const p = blank(4);
  const e = linkedClue("Safe", "", [[0]], "10 / (A-1) == 5");
  assert.equal(testLinked(p, e, "1").valid, false);
  assert.equal(testLinked(p, e, "3").valid, true);
  for (const expr of [
    "A0",
    "B1",
    "at(B,1)",
    "eval(A)",
    "A || globalThis.foo",
    "constructor(A)",
    "all(A, any(A,i))",
    "d",
    "A".repeat(481),
  ]) {
    e.linked.checks = expr;
    assert.throws(() => validate({ ...p, elements: [e] }), /Check 1/);
  }
  e.linked.checks = "A == k";
  e.linked.unknowns = "k = 1..128\nl = 1..128";
  assert.throws(() => validate({ ...p, elements: [e] }), /4,096/);
  e.linked.unknowns = "k = 1..3";
  e.linked.inputs[0].indices = [1];
  assert.throws(() => validate({ ...p, elements: [e] }), /Choose cells/);
});

test("Indexed value and Count different values examples fit the default houses on each grid size", () => {
  for (let n = 4; n <= 16; n++) {
    for (const name of ["index", "distinct"]) {
      const p = blank(n);
      const { rule, sample } = linkExample(name, p);
      p.elements.push(rule);
      resolveInputs(rule).forEach((cells, i) =>
        cells.forEach((c, j) => (p.givens[c] = Number(sample[i][j]))),
      );
      assert(new Engine(validate(p)).firstAnswer().length, name + " at size " + n);
    }
  }
});
