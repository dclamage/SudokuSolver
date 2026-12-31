import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { blank } from "../dist/model.js";
import { CandidateIndex } from "../dist/candidate-index.js";

function index(p, cap = 1) {
  let saved;
  const engine = new Engine(p);
  engine.trueCandidates(cap, 0, {
    complete(pool) {
      saved = new CandidateIndex(p, pool);
    },
  });
  return saved;
}

function check(saved, p, cap) {
  const e = new Engine(p);
  const { masks, frequency, result } = saved.restrict(p, e, cap);
  assert.deepEqual({ masks, frequency }, e.trueCandidates(cap));
  const all = e.search(300, 300);
  assert.equal(result.count, Math.min(2, all.count));
  assert.equal(result.capped, all.count > 2);
  if (all.count) assert.ok(all.samples.map(String).includes(String(result.solution)));
  else assert.deepEqual(result.solution, []);
}

test("a complete solution list answers successive givens, pencilmarks and additional clues", () => {
  const p = blank(4);
  p.elements = [{ kind: "thermo", cells: [0, 1, 2] }];
  const saved = index(p);
  assert.ok(saved);
  check(saved, p, 10000);
  for (let i = 0; i < 16; i++) {
    for (let d = 1; d <= 4; d++) {
      const q = structuredClone(p);
      q.givens[i] = d;
      check(saved, q, 8);
    }
    const q = structuredClone(p);
    q.givenMarks = { center: q.givens.slice(), corner: q.givens.slice() };
    q.givenMarks.center[i] = 6;
    check(saved, q, 1);
  }
  for (const rule of [
    { kind: "killer", cells: [0, 1, 5], value: 6 },
    { kind: "arrow", cells: [3, 7, 11] },
    { kind: "renban", cells: [5, 8, 12] },
    { kind: "dot", cells: [2, 3], value: 2 },
    { kind: "palindrome", cells: [3, 6, 9] },
    { kind: "diag", cells: [] },
  ]) {
    const q = structuredClone(p);
    q.elements.push(rule);
    check(saved, q, 4);
    q.elements.push({ kind: "values", cells: [10], numbers: [1, 3] });
    check(saved, q, 2);
  }
  check(saved, p, 8);
});

test("partial, capped and skipped solution sets cannot serve as a complete list", () => {
  const many = blank(4);
  many.elements.push({ kind: "thermo", cells: [0, 1] });
  assert.equal(new Engine(many).search(300, 0).count, 144);
  assert.equal(index(many, 1), undefined);
  assert.equal(index(many, 8), undefined);
  const sparse = blank(9);
  sparse.elements = [{ kind: "nc", cells: [] }];
  sparse.givens = Array.from(
    "010000000000000000000000000000009000000000040805000000000000000000000000000000000",
    Number,
  );
  assert.equal(index(sparse, 2), undefined);
  sparse.givens.fill(0);
  assert.equal(index(sparse, 8), undefined);
});

test("extended candidate search only indexes the full list when no branch was skipped", () => {
  const p = blank(4);
  p.elements = [{ kind: "thermo", cells: [0, 1] }];
  const total = new Engine(p).search(300, 300);
  assert.equal(total.count, 144);
  // With a high cap the shared traversal can cover the entire puzzle.
  // At cap 8 every count can be proven before the last solution is seen.
  const complete = index(p, 128);
  assert.ok(complete);
  const q = structuredClone(p);
  q.givens[0] = 1;
  check(complete, q, 128);
  for (const cap of [2, 8, 32, 64, 128]) {
    const expected = Array(16 * 16).fill(0);
    for (const g of total.samples) g.forEach((d, i) => expected[i * 16 + d - 1]++);
    for (const priority of [undefined, 0, 7, 15]) {
      let pool;
      const tc = new Engine(p).trueCandidates(cap, 0, {
        priority,
        complete(list) {
          pool = list;
        },
      });
      assert.deepEqual(tc.frequency, expected.map((v) => Math.min(v, cap)));
      if (cap <= 8) assert.equal(pool, undefined);
      if (pool) check(new CandidateIndex(p, pool), q, cap);
    }
  }
});

test("weaker givens, edited rules, changed geometry and negative dot exemptions require a fresh search", () => {
  const p = blank(4);
  p.givens[0] = 1;
  p.elements = [{ kind: "thermo", cells: [0, 1, 2] }];
  const saved = index(p, 8);
  for (const edit of [
    (q) => (q.givens[0] = 0),
    (q) => (q.givens[0] = 2),
    (q) => q.elements.pop(),
    (q) => q.elements[0].cells.reverse(),
    (q) => (q.houses = { rows: true, columns: true, regions: false }),
  ]) {
    const q = structuredClone(p);
    edit(q);
    assert.equal(saved.restrict(q, new Engine(q), 8), undefined);
  }
  for (const cap of [0, -1, 1.5, 10001]) assert.equal(saved.restrict(p, new Engine(p), cap), undefined);

  const negative = blank(4);
  negative.elements = [{ kind: "negativeDifference", cells: [], numbers: [3] }];
  const before = index(negative, 8);
  negative.elements.push({ kind: "difference", cells: [0, 1], value: 3 });
  assert.equal(before.restrict(negative, new Engine(negative), 8), undefined);
});

test("prior masks rule out impossible digits without supplying counts for the survivors", () => {
  const p = blank(4);
  p.elements = [{ kind: "thermo", cells: [0, 1] }];
  const original = new Engine(p).trueCandidates(1);
  const saved = new CandidateIndex(p, original.masks);
  for (let i = 0; i < p.givens.length; i++) {
    for (let d = 1; d <= 4; d++) {
      const q = structuredClone(p);
      q.givens[i] = d;
      const e = new Engine(q);
      assert.equal(saved.restrict(q, e, 8), undefined);
      assert.equal(e.root[i], original.masks[i] & (1 << (d - 1)));
      assert.deepEqual(e.trueCandidates(8), new Engine(q).trueCandidates(8));
      if (!e.root[i]) assert.equal(e.visits, 0);
    }
  }
  for (const rule of [
    { kind: "killer", cells: [1, 5, 6], value: 9 },
    { kind: "arrow", cells: [3, 7, 11] },
    { kind: "dot", cells: [2, 3], value: 2 },
  ]) {
    const q = structuredClone(p);
    q.elements.push(rule);
    const e = new Engine(q);
    saved.restrict(q, e, 8);
    assert.deepEqual(Array.from(e.root), original.masks);
    assert.deepEqual(e.trueCandidates(8), new Engine(q).trueCandidates(8));
  }
  const changed = structuredClone(p);
  changed.elements[0].cells.reverse();
  const e = new Engine(changed);
  saved.restrict(changed, e, 8);
  assert.ok(e.root.every((m) => m === 15));
  assert.deepEqual(original, new Engine(p).trueCandidates(1));
});
