import assert from "node:assert/strict";
import test from "node:test";
import { Engine } from "../dist/engine.js";
import { linkedClue } from "../dist/link-presets.js";
import { blank, range } from "../dist/model.js";
import { bit, distinct } from "../dist/rules.js";
import { countDistinct } from "../dist/sequence-rules.js";

test("a linked count uses only enabled houses when the result lies on the counted path", () => {
  // The two cells after the turn see both uncounted cells of column 7.
  const path = [78, 69, 60, 51, 42, 33, 24, 25, 26];
  const line = linkedClue("Count", "Count different digits.", [path, [24]], "countDistinct(A) == B");
  for (const [columns, regions, expected] of [
    [true, true, bit(7)],
    [true, false, bit(7) | bit(8) | bit(9)],
    [false, false, 511 ^ 3],
  ]) {
    const p = { ...blank(9), elements: [line], houses: { rows: true, columns, regions } };
    const e = new Engine(p);
    const b = e.root.slice();
    assert(e.propagate(b));
    assert.equal(b[24], expected);
    assert.equal(e.root[24], 511);
  }
});

test("a complete smaller house only covers positions using its own symbol pool", () => {
  const count = countDistinct(4, [0, 1, 1, 3], 1);
  const house = distinct([0, 1, 2], 3);
  const peer = distinct([2, 3], 4);
  for (const [pool, linked, expected] of [
    [7, true, bit(3)],
    [15, true, bit(3) | bit(4)],
    [7, false, bit(3) | bit(4)],
  ]) {
    const domains = Uint16Array.from([7, 7, 7, pool, 15]);
    const filters = linked ? [count, house, peer] : [count, house];
    const e = new Engine({ domains, filters, symbols: 4 });
    const b = domains.slice();
    assert(e.propagate(b));
    assert.equal(b[4], expected);
    assert.equal(e.trueCandidates(2).masks[4], expected);
  }
});

test("a tight count limits all positions to the digits shared by its largest distinct groups", () => {
  const filters = [distinct([0, 1], 16), distinct([2, 3], 16), countDistinct(5, [0, 1, 2, 3, 4], -1)];
  const pool = bit(2) | bit(16);
  const domains = Uint16Array.from([pool | bit(7), pool | bit(7), pool | bit(9), pool | bit(9), 65535, 1]);
  const e = new Engine({ domains, filters, symbols: 16 });
  const b = e.root.slice();
  assert(e.propagate(b));
  assert.deepEqual([...b], [pool, pool, pool, pool, pool, 1]);
  assert.equal(e.search(9).count, 8);
});

test("distinct count bounds preserve exhaustive answers and capped frequencies on overlapping groups", () => {
  let seed = 719;
  const random = (n) => (seed = (seed * 16807) % 2147483647) % n;
  const assignments = range(4 ** 6).map((k) => range(6).map((i) => 1 + ((k >> (2 * i)) & 3)));
  for (let t = 0; t < 160; t++) {
    const domains = Uint16Array.from({ length: 6 }, () => 1 + random(15));
    const positions = [0, 1, 4, 5, random(6)];
    const groups = [[0, 1, 2, 3], [2, 3, 4], [1, 5]];
    const out = random(6);
    const offset = (t % 3) - 1;
    const filters = [...groups.map((g) => distinct(g, 4)), countDistinct(out, positions, offset)];
    const expected = assignments.filter((a) =>
      a.every((d, i) => domains[i] & bit(d)) &&
      groups.every((g) => new Set(g.map((i) => a[i])).size === g.length) &&
      new Set(positions.map((i) => a[i])).size + offset === a[out]);
    const e = new Engine({ domains, filters, symbols: 4, uniformDigits: true });
    assert.deepEqual(e.search(4097, 4097).samples.map(String).sort(), expected.map(String).sort());
    const tc = e.trueCandidates(3);
    for (const i of range(6))
      for (let d = 1; d <= 4; d++)
        assert.equal(tc.frequency[i * 16 + d - 1], Math.min(3, expected.filter((a) => a[i] === d).length));
  }
});
