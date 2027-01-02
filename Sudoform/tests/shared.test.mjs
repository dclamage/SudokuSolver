import test from "node:test";
import assert from "node:assert/strict";
import { ambiguousLine, onPath, blank, ruleGroup, validate } from "../dist/model.js";
import { emptyChaos } from "../dist/chaos.js";
import { combinations } from "../dist/branch-analysis.js";
import { Engine } from "../dist/engine.js";
import { scl } from "../dist/scene.js";
test("one path has one stroke and independent Region Sum and Renban outcomes", () => {
  const p = blank(4),
    e = ambiguousLine([0, 1, 2]);
  p.elements = [e];
  const r = combinations(validate(p), 0, 300);
  assert.deepEqual(
    r.combinations.map((x) => [x.mask, x.count]),
    [
      [1, 24],
      [2, 120],
      [3, 24],
    ],
  );
  assert.equal(r.total, 168);
  assert.equal(scl(p).lines.length, 1);
  assert.equal(scl(p).lines[0].color, e.color);
  assert.equal(scl(p).lines[0].thickness, e.width);
  e.group.join = "one";
  assert.equal(combinations(p, 0, 300).total, 144);
  const capped = combinations(p, 0, 24);
  assert.deepEqual(
    capped.combinations.map((x) => [x.count, x.capped]),
    [
      [24, false],
      [24, true],
    ],
  );
  const next = onPath(e, [0, 1, 5]);
  p.elements = [next];
  assert.deepEqual(
    next.group.children.map((x) => x.cells),
    [
      [0, 1, 5],
      [0, 1, 5],
    ],
  );
  assert.deepEqual(e.cells, [0, 1, 2]);
  next.group.join = "any";
  assert.equal(combinations(p, 0, 300).total, 288);
  next.group.children[0].crossRegions = true;
  assert.equal(combinations(p, 0, 300).total, 144);
  next.group.children[1].cells.reverse();
  assert.throws(() => validate(p), /shared/);
});
test("crossing is checked per candidate partition and per nested alternative", () => {
  const p = blank(4);
  p.chaos = emptyChaos();
  const e = ambiguousLine([0, 1, 2]);
  e.group.children[0].crossRegions = true;
  const group = ruleGroup("any", [e, { kind: "values", cells: [1], numbers: [1] }]);
  p.elements = [group];
  const a = combinations(validate(p), 0, 15000);
  const actual = new Engine(p).search(15000, 15000);
  const counts = [0, 0, 0, 0];
  for (const v of actual.samples) {
    const [x, y, z] = v,
      [a, b, c] = v.slice(16);
    const sum = (a === b && b !== c && x + y === z) || (a !== b && b === c && x === y + z);
    const renban = Math.max(x, y, z) - Math.min(x, y, z) === 2;
    counts[+(renban || sum) + 2 * (y === 1)]++;
  }
  assert.equal(counts[0], 0);
  assert.deepEqual(
    a.combinations.map((r) => r.count),
    counts.slice(1),
  );
});

test("shared lines with different meanings identify the paths in the public rules", () => {
  const p = blank(4);
  const a = ambiguousLine([0, 1, 2]);
  const b = onPath(a, [4, 5, 6]);
  const c = onPath(a, [8, 9, 10]);
  p.elements = [a, b, c];
  const uniform = scl(validate(p)).metadata.rules;
  assert.equal(uniform.match(/Ambiguous line/g).length, 1);
  assert.doesNotMatch(uniform, /r1c1/);

  b.group.join = "one";
  const out = scl(validate(p));
  assert.equal(out.lines.length, 3);
  const rules = out.metadata.rules.split("\n").filter((s) => s.includes("Ambiguous line"));
  assert.equal(rules.length, 2);
  assert.match(rules[0], /r1c1 → r1c2 → r1c3.*r3c1 → r3c2 → r3c3.*at least one/i);
  assert.doesNotMatch(rules[0], /r2c1/);
  assert.match(rules[1], /r2c1 → r2c2 → r2c3.*exactly one/i);
  assert.match(rules[1], /Region sum line.*Renban/);
  b.description = "Follow exactly one rule on this line.";
  b.label = "Special line";
  assert.match(scl(validate(p)).metadata.rules, /Special line.*r2c1 → r2c2 → r2c3.*Follow exactly one rule/);
});
