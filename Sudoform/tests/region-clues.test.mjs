import test from "node:test";
import assert from "node:assert/strict";
import { blank, validate, range } from "../dist/model.js";
import { emptyChaos } from "../dist/chaos.js";
import { analyzeRegions } from "../dist/region-analysis.js";
import { markValue, regionRays } from "../dist/region-clues.js";
import { Engine } from "../dist/engine.js";
import { scl } from "../dist/scene.js";

const p = blank(4);
p.chaos = emptyChaos();
p.givens[0] = 3;
const query = {
  anchor: 0,
  include: [],
  exclude: [],
  pockets: true,
  cap: 10000,
  level: "joint",
  prove: false,
};
const near = { kind: "near", directions: 255, include: true };
const sight = { kind: "sight", directions: 85, include: false };
function withMarks(...marks) {
  return validate({ ...p, chaos: { ...p.chaos, marks } });
}

test("direction masks clip at the grid, count the origin once, and stop at the first change of region", () => {
  const labels = [1, 1, 2, 1, 1, 1, 2, 1, 1, 2, 2, 2, 1, 1, 1, 1];
  for (const [at, brush, total] of [
    [0, near, 4],
    [0, sight, 4],
    [0, { ...sight, directions: 4 }, 1],
    [3, { ...sight, directions: 6 }, 0],
    [3, { ...near, directions: 4 }, 1],
    [5, { ...sight, directions: 34 }, 1],
  ]) {
    assert.equal(markValue(regionRays(4, at, brush), brush.include, labels), total);
  }
});

test("all placement counters agree with independent solves and a capped sample makes no proof", () => {
  const all = new Engine(p).search(10000, 10000);
  assert(!all.capped);
  assert(all.count > 3000);
  for (const brush of [
    near,
    sight,
    { ...sight, directions: 234, include: true },
    { ...near, directions: 89, include: false },
  ]) {
    const result = analyzeRegions(p, { ...query, brush });
    const capped = analyzeRegions(p, { ...query, cap: 11, brush });
    assert(!result.capped && capped.capped);
    assert.equal(result.count, all.count);
    for (const at of range(16)) {
      const puzzle = withMarks({ ...brush, at });
      const solver = new Engine(puzzle);
      const filtered = solver.search(10000, 0);
      assert.equal(filtered.count, result.retained[at]);
      assert(capped.retained[at] <= result.retained[at]);
      assert(capped.retained[at] <= 11);
      assert.equal(analyzeRegions(puzzle, { ...query, cap: 3, brush }).retained[at], -1);
    }
  }
});

test("several public marks intersect and survive candidate probing and board restoration", () => {
  const marks = [
    { ...near, at: 0 },
    { ...sight, at: 2 },
    { ...near, at: 6, directions: 85 },
  ];
  const puzzle = withMarks(...marks);
  const all = new Engine(p).search(10000, 10000).samples;
  // Evaluate the three clues independently of the brush implementation.
  const expected = all.filter((a) => {
    const same = (i, j) => +(a[16 + i] === a[16 + j]);
    return (
      a[0] === 1 + same(0, 1) + same(0, 4) + same(0, 5) &&
      a[2] ===
        same(2, 3) + same(2, 1) * (1 + same(2, 0)) + same(2, 6) * (1 + same(2, 10) * (1 + same(2, 14))) &&
      a[6] === 1 + same(6, 2) + same(6, 7) + same(6, 10) + same(6, 5)
    );
  });
  assert(expected.length > 0);
  const engine = new Engine(puzzle);
  const tc = engine.trueCandidates(8);
  assert.equal(engine.search(10000, 0).count, expected.length);
  for (const i of range(16))
    for (let d = 1; d <= 4; d++)
      assert.equal(tc.frequency[16 * i + d - 1], Math.min(8, expected.filter((a) => a[i] === d).length));
});

test("partition-only checks ignore digit clues even when no digit could work", () => {
  const bad = withMarks({ ...sight, at: 15, directions: 4 });
  assert.equal(new Engine(bad).search(1).count, 0);
  for (const level of ["local", "tiling"])
    assert.equal(
      analyzeRegions(bad, { ...query, level }).count,
      analyzeRegions(p, { ...query, level }).count,
    );
});

test("public art and text distinguish counts, sight, and exclusion without native sum arrows", () => {
  const a = { ...near, at: 0 },
    b = { ...sight, at: 10 };
  for (const invalid of [
    null,
    [],
    { ...a, at: 16 },
    { ...a, kind: "x" },
    { ...a, include: 1 },
    { ...a, directions: 0 },
    { ...a, directions: 256 },
    { ...b, directions: 3.5 },
  ])
    assert.throws(() => withMarks(invalid));
  assert.throws(() => withMarks(a, a));
  const exportData = scl(withMarks(a, b));
  assert.equal(exportData.overlays.length, 1);
  assert.equal(exportData.lines.length, 16);
  assert.equal(exportData.arrows.length, 0);
  assert.match(exportData.metadata.rules, /neighboring/);
  assert.match(exportData.metadata.rules, /first region border/);
  assert.match(exportData.metadata.rules, /dashed ring/);
});

test("a placement absent from the sample can be proved viable without changing the sample count", () => {
  const puzzle = withMarks({ ...near, at: 0 });
  const brush = { ...sight, directions: 4 };
  const full = analyzeRegions(puzzle, { ...query, brush });
  const sample = analyzeRegions(puzzle, { ...query, brush, cap: 1, prove: true });
  assert.equal(sample.count, 1);
  assert(sample.capped);
  assert.equal(sample.retained[0], -1);
  assert.equal(sample.possibleMarks[3], false);
  assert.deepEqual(
    sample.possibleMarks,
    full.retained.map((k) => k > 0),
  );
  assert(sample.possibleMarks.some((ok, i) => ok && sample.retained[i] === 0));
});

test("border proofs reuse witnesses without crediting them to the first answer", () => {
  const puzzle = withMarks({ ...near, at: 0 }, { ...sight, at: 2 });
  puzzle.chaos.borders = [
    [1, 2],
    [1, 5],
  ];
  for (const level of ["joint", "tiling"])
    for (const anchor of [0, 3, 5, 11]) {
      const q = { ...query, level, anchor };
      const full = analyzeRegions(puzzle, q);
      assert(full.count > 1 && !full.capped);
      const sample = analyzeRegions(puzzle, { ...q, cap: 1 });
      const verified = analyzeRegions(puzzle, { ...q, cap: 1, prove: true });
      assert.deepEqual(verified.freq, sample.freq);
      assert.deepEqual(verified.examples, sample.examples);
      assert.deepEqual(verified.states, full.states);
      assert.deepEqual(
        verified.edges.map((e) => e.state),
        full.edges.map((e) => e.state),
      );
      assert.deepEqual(
        verified.edges.map((e) => e.joined),
        sample.edges.map((e) => e.joined),
      );
    }
});
