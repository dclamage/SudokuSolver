import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { blank, validate, range } from "../dist/model.js";
import { growRegion } from "../dist/grow-region.js";
import { scl } from "../dist/scene.js";
import { bit } from "../dist/rules.js";
import { emptyChaos } from "../dist/chaos.js";

const clue = (cells) => ({ kind: "counting", cells });
const valid = (a, ids) => ids.every((i) => ids.filter((j) => a[j] === a[i]).length === a[i]);
const request = (cells, cap = 10000, index = -1) => ({ cells, cap, index, protect: false, counting: true });
const all = new Engine(blank(4)).search(1000, 1000).samples;

test("counting circles can both restore and rule out answers with a single tap", () => {
  const p = blank(4);
  p.givens[0] = 2;
  p.givens[6] = 2;
  p.elements = [clue([0])];
  assert.equal(new Engine(p).search(1).count, 0);
  const preview = growRegion(p, request([0], 1000, 0));
  const expected = all.filter((a) => a[0] === 2 && a[6] === 2).length;
  assert(expected);
  assert.deepEqual(preview.current, { count: 0, exact: true });
  assert.deepEqual(preview.trials[6], { count: expected, exact: true });
  assert.deepEqual(preview.trials[0], { count: expected, exact: true });
  const pair = growRegion(p, request([0, 6], 1000, 0));
  assert.equal(pair.trials[0].count, 0);
  assert.equal(pair.trials[6].count, 0);
  assert.equal(pair.current.count, expected);
});

test("native sets, edits, candidate counts and overlapping sets match every four by four solution", () => {
  for (const ids of [[0], [0, 4], [0, 6, 11], [0, 4, 5, 6, 10], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], range(16)]) {
    const p = blank(4);
    p.elements = [clue(ids)];
    const good = all.filter((row) => valid(row, ids));
    const e = new Engine(validate(p));
    const result = e.search(300, 300);
    assert.deepEqual(result.samples.map(String).sort(), good.map(String).sort());
    const tc = e.trueCandidates(5);
    for (const i of range(16))
      for (let d = 1; d <= 4; d++)
        assert.equal(tc.frequency[i * 16 + d - 1], Math.min(5, good.filter((row) => row[i] === d).length));
    for (const cap of [1, 500]) {
      const r = growRegion(p, request(ids, cap, 0));
      assert.deepEqual(r.current, { count: Math.min(cap, good.length), exact: good.length <= cap });
      for (const i of range(16)) {
        const trial = ids.includes(i) ? ids.filter((j) => j !== i) : [...ids, i];
        const expected = all.filter((row) => valid(row, trial)).length;
        assert.deepEqual(r.trials[i], { count: Math.min(cap, expected), exact: expected <= cap });
      }
    }
    p.elements.push(clue([0, 6, 11]));
    assert.equal(new Engine(p).search(300).count, good.filter((row) => valid(row, [0, 6, 11])).length);
  }
});

test("a capped search tests changes against every other rule and optional intent", () => {
  const p = blank(5);
  p.houses = { rows: true, columns: true, regions: false };
  p.intentions = [{ layer: "digits", cells: [0], mask: bit(1), mode: "every", count: 1 }];
  const r = growRegion(p, { ...request([0], 3), protect: true });
  assert.equal(r.current.count, 3);
  for (const trial of r.trials.slice(1)) assert.deepEqual(trial, { count: 0, exact: true });
  const q = blank(4);
  q.chaos = emptyChaos();
  q.chaos.marks = [{ kind: "near", directions: 255, include: true, at: 0 }];
  q.givens[0] = 2;
  const probe = growRegion(q, request([0], 3));
  assert.equal(probe.current.count, 0);
  for (const i of range(16)) {
    const w = new Engine({ ...q, elements: i ? [clue([0, i])] : [] }).search(3);
    assert.deepEqual(probe.trials[i], { count: w.count, exact: !w.capped });
  }
});

test("export distinguishes circle sets, with no sum cage or solution data", () => {
  const p = blank(4);
  p.elements = [clue([0, 6]), { ...clue([1, 5, 12]), color: "#aa1133" }];
  const out = scl(validate(p));
  assert.equal(out.overlays.length, 5);
  assert.equal(out.overlays.at(-1).borderColor, "#aa1133");
  assert.match(out.metadata.rules, /r1c1, r2c3/);
  assert.match(out.metadata.rules, /r1c2, r2c2, r4c1/);
  assert(!out.metadata.solution);
  assert.throws(() => validate({ ...p, elements: [clue([0, 0])] }));
  assert.throws(() => growRegion(p, request([0, 6], 3, 2)));
});
