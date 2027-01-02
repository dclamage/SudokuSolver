import assert from "node:assert/strict";
import test from "node:test";
import { countGrid, gridEngine, gridField, coordKey } from "../dist/custom-grid.js";
import { countGuides, projectGuide } from "../dist/count-guide.js";
import { surveyCounts, rankCounts } from "../dist/count-impact.js";
import { crossCreek, editCount, mineType, playerCreek } from "../dist/puzzle-types.js";
import { hybridCreekExample, typePuzzle } from "../dist/type-library.js";
import { Engine } from "../dist/engine.js";
import { validate } from "../dist/model.js";

function check(p, cap, identity = "all", intended = false) {
  const before = structuredClone(p);
  const [guide] = countGuides(p, intended);
  assert.ok(guide);
  const score = surveyCounts(p, guide, cap, identity, true).rows;
  const f = p.template ?? p.field;
  assert.equal(score.length, f.counts.length);
  for (const [at, after] of guide.counts.entries()) {
    if (after < 0) {
      assert.equal(score[at], null);
      continue;
    }
    const trial = structuredClone(p);
    editCount(trial.template ?? trial.field, at, f.counts[at] < 0 ? after : -1);
    const selected = identity === "all" ? undefined : [identity];
    const e = trial.template ? gridEngine(trial) : new Engine(validate(trial), undefined, selected);
    const result = e.search(cap, 0);
    assert.deepEqual(score[at], { count: result.count, capped: result.capped }, [at, after, cap, identity].join(" "));
  }
  assert.deepEqual(p, before);
  return score;
}

test("custom shading impact includes removals and counts public answers even with private goals", () => {
  for (const d of [crossCreek, mineType, playerCreek]) {
    const q = countGrid(d, 3, 2);
    q.intentions[coordKey(1, 1)] = 2;
    editCount(q.template, 0, 0);
    for (const cap of [1, 8, 64]) {
      const scores = check(q, cap, "all", true);
      if (d !== playerCreek) assert.deepEqual(scores[0], { count: Math.min(64, cap), capped: cap < 64 });
    }
  }
});

test("a mine count is admissible only if both the number and its cell color agree", () => {
  const q = countGrid(mineType, 3, 2);
  const guide = projectGuide(3, gridField(q), [1, 2, 2, 2, 2, 2]);
  const score = surveyCounts(q, guide, 100).rows;
  assert.equal(score[0], null);
  // Three distinct neighbors. The light corner and all its neighbors are fixed.
  assert.deepEqual(score[2], { count: 4, capped: false });
  assert.deepEqual(score[1], { count: 5, capped: false });
  editCount(q.template, 2, 0);
  assert.deepEqual(surveyCounts(q, guide, 100).rows[2], { count: 64, capped: false });
});

test("joint, layout and digit impact all match fresh search after each addition and removal", () => {
  const p = hybridCreekExample();
  for (const identity of ["all", "layout", "digits"]) {
    const scores = check(p, 8, identity);
    assert.equal(scores[17].count, identity === "layout" ? 4 : 7);
  }
});

test("an ambiguous color link never excludes a projected digit answer with a different shading witness", () => {
  const p = typePuzzle(crossCreek, 4, "sudoku");
  p.givens = new Engine(p).firstAnswer().slice(0, 16);
  p.field.allowed = { dark: [1, 2, 3, 4], light: [1, 2, 3, 4] };
  const scores = check(p, 2, "digits");
  assert.ok(scores.every((x) => x?.count === 1 && !x.capped));
  p.givens.fill(0);
  for (const identity of ["digits", "all", "layout"]) check(p, 1, identity);
});

test("rankings use exact positive counts for unprinted positions on the selected tool", () => {
  const rows = [null, {}, { count: 1, capped: true }, { count: 2 }, { count: 1 }, { count: 1 }, { count: 0 }, { count: 1 }];
  const clues = [-1, -1, -1, -1, 0, -1, -1, -1];
  assert.deepEqual(rankCounts({ rows }, clues, 0, 7), [5, 3]);
  assert.deepEqual(rankCounts({ rows }, clues, 3, 8), [5, 7, 3]);
});

test("adding a clue to a unique answer is not ranked as a reduction, and erasures can lose uniqueness", () => {
  const p = hybridCreekExample();
  const [guide] = countGuides(p, false);
  const map = surveyCounts(p, guide, 10);
  assert.equal(map.baseline, 1);
  assert.deepEqual(rankCounts(map, p.field.counts, 0, 41), []);
  assert.equal(map.rows[17].count, 7);
  editCount(p.field, 17, -1);
  const restored = surveyCounts(p, guide, 10);
  assert.equal(restored.baseline, 7);
  const rank = rankCounts(restored, p.field.counts, 0, 41);
  assert.ok(rank.includes(17));
  assert.equal(restored.rows[rank[0]].count, 1);
  assert.ok(rank.every((at) => restored.rows[at].count < restored.baseline));
  assert.throws(() => surveyCounts(p, guide, 0), /limit/i);
  assert.throws(() => surveyCounts(p, { ...guide, layout: [] }, 1), /grid/i);
});
