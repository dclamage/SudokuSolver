import assert from "node:assert/strict";
import test from "node:test";
import { Engine } from "../dist/engine.js";
import { blank } from "../dist/model.js";
import { growRegion } from "../dist/grow-region.js";
import { newField } from "../dist/fields.js";

const probe = (p, cells, cap, index = -1, protect = false, progress) =>
  growRegion(p, { cells, cap, index, protect }, progress);

function compare(p, answers, index = -1, protect = false) {
  for (const cells of [[], [0], [0, 5], [0, 6, 15], [0, 4, 9, 14]]) {
    const works = (a, path) => new Set(path.map((i) => a[i])).size === path.length;
    const current = answers.filter((a) => works(a, cells));
    for (const cap of [1, 8, 1000]) {
      const result = probe(p, cells, cap, index, protect);
      const check = (t, n) => {
        assert.equal(t.count, Math.min(cap, n));
        if (t.exact) assert.equal(t.count, n);
        else assert(n >= cap);
      };
      check(result.current, current.length);
      result.trials.forEach((t, i) => {
        if (cells.includes(i) || cells.length === 4) assert.equal(t, null);
        else check(t, current.filter((a) => works(a, [...cells, i])).length);
      });
    }
  }
}

test("region growth counts all extensions independently and restores answers on shrink", () => {
  const p = blank(4);
  p.houses = { rows: true, columns: true, regions: false };
  p.regions.fill(0);
  const all = new Engine(p).search(600, 600).samples;
  assert.equal(all.length, 576);
  compare(p, all);
  p.elements = [{ kind: "unique", cells: [0, 5, 10, 15] }];
  const before = structuredClone(p);
  compare(p, all, 0);
  assert.deepEqual(p, before);
  compare(
    p,
    all.filter((a) => new Set([a[0], a[5], a[10], a[15]]).size === 4),
  );
});

test("only count solutions satisfying the joint intention when requested", () => {
  const p = blank(4);
  p.intentions = [0, 6].map((i, d) => ({
    cells: [i],
    mask: 1 << d,
    layer: "digits",
    mode: "every",
    count: 0,
  }));
  const all = new Engine(p).search(300, 300).samples;
  compare(p, all);
  compare(
    p,
    all.filter((a) => a[0] === 1 && a[6] === 2),
    -1,
    true,
  );
  p.intentions.push({ ...p.intentions[0], mask: 8 });
  const none = probe(p, [0, 6], 3, -1, true);
  assert.deepEqual(none.current, { count: 0, exact: true });
  assert(none.trials.every((t) => !t || (t.exact && !t.count)));
});

test("a capped pass never promotes missing samples to a contradiction", () => {
  const p = blank(9);
  const updates = [];
  const result = probe(p, [0, 10, 11, 12, 13, 14, 16, 17], 8, -1, false, (r) =>
    updates.push(structuredClone(r)),
  );
  assert(updates.length);
  for (const update of updates)
    update.trials.forEach((s, i) => {
      if (s && s.exact) assert.deepEqual(s, result.trials[i]);
      else if (s) assert(s.count <= result.trials[i].count);
    });
  assert(result.trials.every((t) => !t || t.exact || t.count === 8));
});

test("a single no-repeat area can be tested with row, column and box rules off", () => {
  const p = blank(4);
  p.houses = { rows: false, columns: false, regions: false };
  p.regions.fill(0);
  p.givens.fill(2);
  p.givens[10] = 1;
  const r = probe(p, [0], 4);
  assert.deepEqual(r.trials[10], { count: 1, exact: true });
  assert.deepEqual(r.trials[1], { count: 0, exact: true });
  for (const cells of [[-1], [16], [0, 0], [1, 2, 3, 4, 5]]) assert.throws(() => probe(p, cells, 2));
  assert.throws(() => probe(p, [1], 0));
  assert.throws(() => probe(p, [1], 1, 0));
  assert.throws(() => probe({ ...p, field: newField(4, "yin") }, [1], 1));
});
