import test from "node:test";
import assert from "node:assert/strict";
import { DigitQueue } from "../dist/digit-queue.js";
import { Engine } from "../dist/engine.js";
import { blank } from "../dist/model.js";
import { binary, bit, compileElement, distinct } from "../dist/rules.js";

test("a newly required Renban digit locks outside its holders without losing a position", () => {
  const p = blank(4);
  // Removing 4 leaves only 123, so 1 becomes mandatory. Cells 0 and 1
  // can hold it. Cell 3 sees both, and cell 4 sees only one of them.
  const rules = [
    ...compileElement(p, { kind: "renban", cells: [0, 1, 2] }),
    distinct([0, 1, 3], 4),
    distinct([1, 4], 4),
  ];
  const q = new DigitQueue(4, 5, rules);
  const b = Uint16Array.of(7, 7, 6, 15, 15);
  assert.ok(q.propagate(b, 2, bit(4)));
  assert.equal(b[3], 15 & ~bit(1));
  assert.ok(b[4] & bit(1));
  // Widen again after backtracking. Both windows now survive.
  const other = Uint16Array.of(7, 7, 14, 15, 15);
  assert.ok(q.propagate(other, 0, bit(4)));
  assert.ok(other[3] & bit(1));
});

test("pair support includes all exclusions on that edge and respects direction after a failed branch", () => {
  const nc = binary(4, (a, b) => Math.abs(a - b) !== 1);
  const lower = binary(4, (a, b) => a < b);
  const queue = new DigitQueue(4, 5, [nc(0, 1), nc(0, 2), lower(3, 1), distinct([0, 1], 4)]);
  assert.equal(queue.propagate(Uint16Array.of(3, 3, 15, 7, 15), 0, 12), false);
  const b = Uint16Array.of(3, 15, 15, 7, 15);
  assert.ok(queue.propagate(b, 0, 12));
  assert.equal(b[1], 12);
  assert.equal(b[2], 15);
  const c = Uint16Array.of(15, 15, 15, 4, 15);
  assert.ok(queue.propagate(c, 3, 3));
  assert.equal(c[1], 8);
  assert.equal(c[0], 3);
});

const boards = new Engine(blank(4)).search(300, 300).samples;
test("nonconsecutive locks include the two possible homes and their common neighbors", () => {
  const nc = binary(5, (a, b) => Math.abs(a - b) !== 1);
  const queue = new DigitQueue(5, 7, [
    distinct([0, 1, 2, 3, 4], 5),
    nc(0, 1),
    nc(0, 5),
    nc(5, 1),
    nc(6, 0),
  ]);
  // The 3 can only go in cell 0 or 1. Cell 5 touches both, but shares
  // no house with them, so 3 itself must remain an option there.
  const b = Uint16Array.of(31, 31, 27, 27, 27, 31, 31);
  assert.ok(queue.propagate(b, 2, bit(3)));
  for (const i of [0, 1, 5]) assert.equal(b[i], bit(1) | bit(3) | bit(5));
  assert.equal(b[6], 31);
  // Backtrack and leave a third home that does not touch cell 5.
  const other = Uint16Array.of(31, 31, 31, 27, 27, 31, 31);
  assert.ok(queue.propagate(other, 3, bit(3)));
  assert.equal(other[5], 31);
});

test("locks merge the outgoing supports of directed edges without reversing the relation", () => {
  const lower = binary(5, (a, b) => a < b);
  const queue = new DigitQueue(5, 6, [distinct([0, 1, 2, 3, 4], 5), lower(0, 5), lower(1, 5)]);
  const b = Uint16Array.of(15, 15, 27, 27, 27, 30);
  assert.ok(queue.propagate(b, 2, bit(3)));
  assert.equal(b[5], bit(4) | bit(5));
});

test("mixed pair restrictions agree with independently filtered completed grids", () => {
  const tests = [
    (a, b) => a !== b && Math.abs(a - b) !== 1,
    (a, b) => a <= b,
    (a, b) => a + b !== 5,
    (a, b) => a !== 2 * b,
  ];
  const p = blank(4);
  const standard = new Engine(p).rules;
  for (const f of tests)
    for (const g of tests)
      for (const h of tests) {
        const rules = [binary(4, f)(0, 6), binary(4, g)(6, 1), binary(4, h)(1, 2)];
        const expected = boards.filter((b) => f(b[0], b[6]) && g(b[6], b[1]) && h(b[1], b[2]));
        const engine = new Engine({ ...p, elements: [{ kind: "nc", cells: [] }] }, [...standard, ...rules]);
        const actual = engine.search(300, 300);
        assert.deepEqual(actual.samples.map(String).sort(), expected.map(String).sort());
      }
});

test("live candidate previews bracket the exact answer throughout open, narrow and contradictory edits", () => {
  for (const given of [0, 1, 2, 3, 4]) {
    const p = blank(4);
    p.elements.push({ kind: "renban", cells: [0, 1] });
    p.givens[2] = given;
    const expected = boards.filter((a) => (!given || a[2] === given) && Math.abs(a[0] - a[1]) === 1);
    if (!given) assert.ok(expected.length > 128);
    const masks = p.givens.map((_, i) => expected.reduce((m, a) => m | bit(a[i]), 0));
    const engine = new Engine(p);
    for (const cap of [1, 2, 8, 32, 200]) {
      let visits = 0,
        checked = 0;
      const result = engine.trueCandidates(cap, 0, {
        checked(r) {
          checked++;
          assert.equal(r.count, 2);
          assert.equal(r.capped, true);
          assert.ok(expected.some((a) => String(a) === String(r.solution)));
        },
        preview(possible, confirmed) {
          visits++;
          for (let i = 0; i < masks.length; i++) {
            assert.equal(confirmed[i] & ~masks[i], 0);
            assert.equal(masks[i] & ~possible[i], 0);
          }
        },
      });
      assert.equal(checked, 1);
      assert.ok(visits > 0);
      assert.deepEqual(result.masks, masks);
      for (let i = 0; i < masks.length; i++)
        for (let d = 1; d <= 4; d++)
          assert.equal(
            result.frequency[i * 16 + d - 1],
            Math.min(cap, expected.filter((a) => a[i] === d).length),
          );
    }
  }
  const p = blank(4);
  p.givens[0] = p.givens[1] = 1;
  let proof;
  const data = new Engine(p).trueCandidates(1, 0, {
    checked(r) {
      proof = r;
    },
    preview() {
      assert.fail("An invalid grid has no witnesses");
    },
  });
  assert.equal(proof.count, 0);
  assert.ok(!data.masks.some(Boolean));
});

test("search-only contradictions settle every candidate with one exhaustive traversal", () => {
  const p = blank(9);
  p.givens = Array.from(
    "150007090030020008009600500005300900010080002600004000300000010040000007007000300",
    Number,
  );
  const engine = new Engine(p);
  assert.ok(engine.propagate(engine.root.slice()));
  const original = engine.search(2);
  assert.equal(original.count, 0);
  assert.ok(original.visits > 1);
  for (const cap of [1, 8]) {
    const r = engine.trueCandidates(cap);
    assert.equal(engine.visits, original.visits);
    assert.ok(!r.masks.some(Boolean) && !r.frequency.some(Boolean));
  }
});
