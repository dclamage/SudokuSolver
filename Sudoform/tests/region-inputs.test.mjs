import test from "node:test";
import assert from "node:assert/strict";
import { blank, validate, ruleGroup } from "../dist/model.js";
import { emptyChaos } from "../dist/chaos.js";
import { Engine } from "../dist/engine.js";
import { testLinked, linkProgram } from "../dist/linked.js";
import { linkExample, linkedClue } from "../dist/link-presets.js";
import { makeDefinition, parsePack, emptyPack, stampAt, instantiate } from "../dist/library.js";
import { constraintTest } from "../dist/intentions.js";
import { newField } from "../dist/fields.js";
import { emptyRoute, afterExterior } from "../dist/route.js";

const grids = [blank(4), { ...blank(4), chaos: emptyChaos() }];
const path = [1, 2, 6, 5];
function measure(labels, path, change) {
  return change
    ? path.slice(1).map((i, k) => (labels[i] !== labels[path[k]] ? 1 : 2))
    : path.map((i) => (labels[i] === labels[path[0]] ? 1 : 2));
}

test("fixed and unknown partitions match independent reentry and crossing counts including nested OR", () => {
  for (const p of grids) {
    const all = new Engine(p).search(20000, 20000);
    assert(!all.capped);
    const goals = [];
    for (const key of ["nearRegion", "changes"]) {
      const e = linkExample(key, p, path).rule;
      const change = key === "changes";
      const valid = (a) =>
        measure(p.chaos ? a.slice(16) : p.regions, path, change).filter((v) => v === 1).length === a[1];
      goals.push({ e, valid });
      const q = validate({ ...p, elements: [e] });
      const result = new Engine(q).search(20000, 20000);
      const program = linkProgram(q, e);
      const expected = all.samples.filter(valid);
      assert(expected.length);
      assert.equal(result.count, expected.length);
      for (const a of result.samples) {
        assert(valid(a));
        assert.equal(a.length, p.chaos ? 32 : 16);
      }
      for (const a of result.samples.slice(0, 25)) {
        const words = program.read(a);
        assert.deepEqual(words[0], measure(p.chaos ? a.slice(16) : p.regions, path, change));
        assert(testLinked(p, e, words.map((w) => w.join("")).join(" ")).valid);
      }
      const base = new Engine(p);
      const negative = constraintTest(p, e, false, true);
      assert.equal(new Engine(p, [...base.rules, negative]).search(20000, 0).count, all.count - result.count);
      const pack = { ...emptyPack(), rules: [makeDefinition(q, e, "Borders", "example")] };
      const cloned = instantiate(parsePack(JSON.stringify(pack)).rules[0]);
      const moved = stampAt(cloned, 4, 5, 0);
      assert.equal(moved.linked.inputs[0].read, change ? "border" : "region");
    }
    const both = ruleGroup(
      "any",
      goals.map((g) => g.e),
    );
    const q = validate({ ...p, elements: [both] });
    assert.equal(
      new Engine(q).search(20000, 0).count,
      all.samples.filter((a) => goals.some((g) => g.valid(a))).length,
    );
  }
});

test("binary samples respect transitivity, self membership, reverse edges and counts", () => {
  const p = blank(4);
  const e = linkedClue(
    "Region pairs",
    "",
    [
      [0, 1, 2],
      [2, 1, 0],
      [2, 0],
    ],
    "count(A,d==1)==2",
    "",
    [],
    [],
    ["region", "border", "border"],
  );
  assert(testLinked(p, e, "112 12 1").valid);
  assert(testLinked(p, e, "11. 12 1").complete);
  for (const sample of ["212 12 1", "112 22 1", "112 12 2"])
    assert.throws(() => testLinked(p, e, sample), /together and apart/);
  const bad = linkedClue("Gap", "", [[0]], "A==1", "", [], [], ["border"]);
  assert.throws(() => validate({ ...p, elements: [bad] }), /at least two/);
  const impossible = linkedClue("Same", "", [[0, 1]], "A==1", "", [], [], ["border"]);
  assert.equal(new Engine(validate({ ...p, elements: [impossible] })).search(1).count, 0);
});

test("region readings use their own scratch slots on hybrid boards", () => {
  const p = blank(4);
  p.field = newField(4, "yin", true);
  p.route = emptyRoute(4, "loop", true);
  p.chaos = emptyChaos();
  const e = linkedClue(
    "Overlap",
    "",
    [[0], [0], [0], [0, 1], [1, 0]],
    "A==1 && B==1 && C==1 && D==1 && count(E,d==1)==1",
    "",
    [],
    [],
    ["digit", "field", "visit", "border", "region"],
  );
  const q = validate({ ...p, elements: [e] });
  const engine = new Engine(q);
  const answer = engine.firstAnswer();
  assert.equal(answer.length, afterExterior(q) + 16);
  const words = linkProgram(p, e).read(answer);
  assert.deepEqual(words, [[1], [1], [1], [1], [1, 2]]);
  assert.notEqual(answer[afterExterior(q)], answer[afterExterior(q) + 1]);
});
