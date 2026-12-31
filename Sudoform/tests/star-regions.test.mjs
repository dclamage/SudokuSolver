import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { standalone } from "../dist/field-editor.js";
import { newField } from "../dist/fields.js";
import { blank, range, validate } from "../dist/model.js";
import { simpleRoute } from "../dist/simple-loop.js";
import { changeRegion, starChanges, surveyStarRegions } from "../dist/star-analysis.js";
import { starCounts, starSearch } from "../dist/star-counts.js";
import { survey } from "../dist/layout-analysis.js";
import { scl } from "../dist/scene.js";

function stars(n, k, regions) {
  const p = standalone("stars", n);
  p.field.count = k;
  if (regions) p.regions = Array.from(regions, Number);
  return validate(p);
}
const request = { cap: 8, connected: true, protect: false };
const tally = (count) => ({ count, capped: false });

test("star layouts before region quotas, including partial final words and signed bit 31", () => {
  for (const [n, k, total] of [
    [4, 1, 2],
    [5, 1, 14],
    [6, 1, 90],
    [7, 1, 646],
    [8, 1, 5242],
    [9, 2, 664],
    [10, 2, 146510],
    [12, 3, 2],
    [13, 3, 42732],
    [15, 4, 0],
    [16, 4, 2],
  ]) {
    const p = stars(n, k);
    p.field.regions = false;
    const result = starCounts(p, 1, [], false, 4);
    assert.equal(result.count, total);
    assert.equal(new Set(result.examples.map(String)).size, Math.min(4, total));
    for (const example of result.examples) assert.ok(new Engine(p).propagate(Uint16Array.from(example)));
    const limited = starSearch(p, 1, 2);
    assert.equal(limited.capped, total > 1);
    assert.equal(limited.count, Math.min(total, 1));
    if (total) assert.ok(limited.solution.length);
  }
});

test("candidate and impact counts agree with the general solver across region, star and cross edits", () => {
  for (const n of [4, 6, 7, 8, 9]) {
    let p = standalone("stars", n);
    for (let t = 0; t < 8; t++) {
      const e = new Engine(p),
        cap = [1, 8, 32][t % 3];
      const result = starCounts(p, cap),
        reference = e.trueCandidates(cap);
      assert.deepEqual(result.masks, reference.masks);
      assert.deepEqual(result.frequency, reference.frequency);
      for (const v of [1, 2])
        assert.deepEqual(
          survey(p, v, cap).cells,
          range(n * n).map((i) => reference.frequency[i * 16 + v - 1]),
        );
      if (!p.field.regions) {
        assert.throws(() => starChanges(p, { ...request, region: 0 }), /fixed region counts/);
        continue;
      }
      const changes = starChanges(p, { ...request, region: 0 });
      if (changes.length) p = changeRegion(p, changes[t % changes.length]);
      if (t === 2) p.field.clues[0] = 2;
      if (t === 4) p.field.clues[n - 2] = 1;
      if (t === 6) p.field.regions = false;
    }
  }
});

test("moving a border can replace a unique layout, leave it alone or add a solution", () => {
  const p = stars(5, 1, "0000101111033332223322433");
  const q = surveyStarRegions(p, { ...request, region: 0 });
  assert.deepEqual(q.current.public, tally(1));
  const row = (i) => q.options.find((v) => v.cell === i);
  const changes = row(6);
  assert.equal(changes.status, "unique");
  assert.deepEqual(changes.turnover, { kept: tally(0), gained: tally(1), lost: tally(1) });
  const next = changeRegion(p, changes);
  assert.notDeepEqual(new Engine(next).firstAnswer(), q.current.answer);
  assert.equal(next.regions[6], 0);
  assert.equal(p.regions[6], 1);
  assert.deepEqual(row(11).turnover, { kept: tally(1), gained: tally(0), lost: tally(0) });
  assert.deepEqual(row(4).turnover, { kept: tally(1), gained: tally(1), lost: tally(0) });
  const cap = surveyStarRegions(p, { ...request, region: 0, cap: 1 });
  assert.equal(cap.options.find((v) => v.cell === 4).status, "multiple");
  assert.notDeepEqual(scl(p).lines, scl(next).lines);
  assert.deepEqual(scl(next).regions, []);
});

test("a region transfer repairs an unsatisfiable layout and tracks joint intentions separately", () => {
  const p = stars(4, 1, "0311231123312333");
  const result = surveyStarRegions(p, { ...request, region: 0 });
  const repair = result.options.find((v) => v.cell === 1);
  assert.equal(result.current.public.count, 0);
  assert.equal(repair.status, "unique");
  assert.deepEqual(repair.turnover, { kept: tally(0), gained: tally(1), lost: tally(0) });
  const q = changeRegion(p, repair);
  const [star] = new Engine(q).firstAnswer().flatMap((v, i) => (v === 1 ? [i] : []));
  p.intentions = [{ layer: "layout", cells: [star], mode: "every", count: 0, mask: 2 }];
  const protectedMap = surveyStarRegions(validate(p), { ...request, region: 0, protect: true });
  const row = protectedMap.options.find((v) => v.cell === 1);
  assert.equal(row.status, "conflict");
  assert.equal(row.total.count, 1);
  assert.equal(row.joint.count, 0);
});

test("star and no-star area goals apply together across transfers and swaps", () => {
  const p = stars(6, 1, "000011001111022333042353444555444555");
  const goals = [
    { layer: "layout", cells: [0, 7, 14, 21, 28, 35], mask: 2, count: 5 },
    { layer: "layout", cells: [2, 3, 5, 15], mask: 1, count: 1 },
  ];
  const edits = [
    ...starChanges(p, { ...request, region: 1 }),
    ...starChanges(p, { ...request, anchor: 7, connected: false }),
  ];
  const answers = new Map();
  for (const edit of edits) answers.set(edit, new Engine(changeRegion(p, edit)).search(100, 100).samples);
  for (const mode of ["some", "every", "none", "exactly", "least", "most"]) {
    p.intentions = goals.map((v) => ({ ...v, mode }));
    const result = starCounts(validate(p), 1, edits, true);
    for (const [j, edit] of edits.entries()) {
      const accepted = answers.get(edit).filter((a) =>
        goals.every((t) => {
          const count = t.cells.filter((i) => a[i] === t.mask).length;
          return {
            some: count > 0,
            every: count === t.cells.length,
            none: count === 0,
            exactly: count === t.count,
            least: count >= t.count,
            most: count <= t.count,
          }[mode];
        }),
      );
      assert.equal(result.edits[j].joint, accepted.length);
    }
  }
});

test("connected swaps preserve region sizes and rebuild the digit constraints in hybrids", () => {
  const p = blank(4);
  p.field = newField(4, "stars", true);
  p.field.allowed = [1, 3];
  assert.equal(starCounts(p, 8), undefined);
  assert.throws(() => starChanges(p, { ...request, region: 1 }), /Swap/);
  const report = surveyStarRegions(p, { ...request, anchor: 1, cap: 1000 });
  assert.equal(report.current.public.count, 104);
  assert.ok(report.options.length);
  for (const row of report.options) {
    const q = changeRegion(p, row);
    assert.deepEqual(
      range(4).map((r) => q.regions.filter((v) => v === r).length),
      [4, 4, 4, 4],
    );
    const next = new Engine(q).search(1000, 1000);
    assert.equal(next.count, row.total.count);
  }
  assert.ok(starChanges(p, { ...request, anchor: 1, connected: false }).length > report.options.length);
  const q = stars(5, 1);
  q.route = simpleRoute(5);
  assert.equal(starCounts(q, 8), undefined);
  assert.equal(starCounts(stars(11, 2), 8), undefined);
});
