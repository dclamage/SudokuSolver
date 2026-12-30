import test from "node:test";
import assert from "node:assert/strict";
import { blank, ruleGroup, ambiguousLine, validate } from "../dist/model.js";
import { preset } from "../dist/recipe-presets.js";
import {
  parsePack,
  emptyPack,
  mergePack,
  latest,
  instantiate,
  makeDefinition,
  placement,
  parameters,
  stampAt,
} from "../dist/library.js";
import { Engine } from "../dist/engine.js";
import { scl } from "../dist/scene.js";

const p = blank(4);
const twin = () =>
  ruleGroup("all", [
    { kind: "sum", cells: [0, 1], value: 5 },
    ruleGroup("any", [{ kind: "sum", cells: [4, 5], value: 5 }]),
  ]);
const links = [0, 1].map((leaf) => ({ leaf, name: "Total" }));
const definition = () => makeDefinition(p, twin(), "My private name", "sums", 1, links);
test("linked values bind to nested leaves and are frozen in portable puzzle copies", () => {
  const d = definition();
  assert.deepEqual(parameters(d), [{ name: "Total", value: 5 }]);
  const copy = instantiate(d, new Map([["Total", 6]]));
  const q = validate({ ...p, elements: [copy] });
  assert.equal(copy.group.children[0].value, 6);
  assert.equal(copy.group.children[1].group.children[0].value, 6);
  assert.deepEqual(parameters(d), [{ name: "Total", value: 5 }]);
  assert.throws(() => instantiate(d, new Map([["Total", -1]])));
  assert.doesNotMatch(JSON.stringify(scl(q)), /My private name|library/);
  assert.deepEqual(JSON.parse(JSON.stringify(q)).elements[0], copy);
  assert.equal(new Engine(q).search(300).count, 0);
});
test("stamps transform paths, inner groups and marks, refusing wrapped placements", () => {
  const mark = { ...preset("dots", 4), marks: [[4, 5]] };
  const e = ruleGroup("any", [twin(), mark]);
  const turned = stampAt(e, 4, 5, 1);
  assert.deepEqual(turned.group.children[1].marks, [[4, 8]]);
  assert.deepEqual(turned.cells, [5, 9, 4, 8]);
  assert.deepEqual(stampAt(e, 4, 5, 0, true).cells, [5, 4, 9, 8]);
  assert.throws(() => stampAt(e, 4, 3), /crosses/);
  assert.equal(placement(e), "stamp");
  assert.equal(placement(ambiguousLine([0, 1, 2])), "line");
  mark.recipe.negative = true;
  const d = makeDefinition(p, mark, "Negatives", "edges");
  assert.equal(placement(d.rule), "edges");
  assert.deepEqual(instantiate(d).marks, []);
  assert.equal(d.rule.recipe.negative, true);
  assert.deepEqual(mark.marks, [[4, 5]]);
});
test("packs protect old revisions, reject collisions and leave the original pack intact", () => {
  const d = definition();
  const old = mergePack(emptyPack(), [d]);
  const placed = instantiate(old.rules[0]);
  const v2 = makeDefinition(p, placed, "More", "sums", 2, links);
  const pack = mergePack(old, [v2, d]);
  assert.equal(pack.rules.length, 2);
  assert.equal(latest(pack, 4)[0].revision, 2);
  assert.deepEqual(latest(pack, 6), []);
  assert.throws(() => mergePack(old, [{ ...d, name: "Another" }]), /Different/);
  assert.equal(old.rules.length, 1);
  assert.equal(placed.library.revision, 1);
  assert.deepEqual(parsePack(JSON.stringify(pack)), pack);
});
test("invalid references, defaults, versions, structures and sizes fail before use", () => {
  const d = definition();
  const bad = twin();
  bad.group.children[0].value = 6;
  assert.throws(() => makeDefinition(p, bad, "Mixed", "m", 1, links), /same initial/);
  for (const change of [
    { revision: 0 },
    { name: "" },
    { size: 3 },
    { id: "9?" },
    { parameters: [links[0], links[0]] },
    { parameters: [{ leaf: 2, name: "Total" }] },
    { rule: { kind: "given", cells: [0] } },
    { rule: null },
  ]) {
    assert.throws(() => parsePack(JSON.stringify({ ...emptyPack(), rules: [{ ...d, ...change }] })));
  }
  assert.throws(() => parsePack(JSON.stringify({ ...emptyPack(), rules: [d, d] })), /Duplicate/);
  assert.throws(() => parsePack(JSON.stringify({ version: 2, rules: [] })));
  assert.throws(() => parsePack("雪".repeat(700000)), /2 MB/);
});
