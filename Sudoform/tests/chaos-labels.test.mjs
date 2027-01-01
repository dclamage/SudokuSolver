import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { bit } from "../dist/rules.js";
import { chaosLabels } from "../dist/chaos-labels.js";
import { regionCount, regionArrow } from "../dist/region-measure.js";

function supports(rule, initial, valid) {
  const supported = new Uint16Array(initial.length);
  const digits = [];
  function test(i) {
    if (i === initial.length) {
      if (valid(digits)) digits.forEach((d, j) => (supported[j] |= bit(d)));
      return;
    }
    for (let d = 1; d <= 6; d++)
      if (initial[i] & bit(d)) {
        digits[i] = d;
        test(i + 1);
      }
  }
  test(0);
  const board = Uint16Array.from(initial);
  const ok = rule.filter(board);
  assert.equal(ok, !!supported[0], String(initial));
  if (ok) assert.deepEqual(board, supported, String(initial));
}

test("region runs support every feasible arm length, including reentry, shared starts and offsets", () => {
  let seed = 174;
  const random = (n) => 1 + ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) % n);
  for (const shift of [-1, 0, 1]) {
    const arms = [
      [1, 2, 3, 4],
      [1, 5, 6],
      [1, 7],
    ];
    const measure = regionArrow(0, arms, 5, shift);
    const count = regionCount(0, [1, 2, 3, 4, 5, 6, 7], 5, shift);
    for (let trial = 0; trial < 250; trial++) {
      const initial = [random(63), ...Array.from({ length: 7 }, () => random(7))];
      supports(measure, initial, (d) => {
        let steps = 1;
        for (const a of arms) for (let j = 1; j < a.length && d[a[j]] === d[1]; j++) steps++;
        return steps <= 5 && steps === d[0] + shift;
      });
      supports(count, initial, (d) => {
        const total = d.slice(1).filter((x) => x === d[1]).length;
        return total <= 5 && total === d[0] + shift;
      });
    }
  }
  const all = Uint16Array.from([31, ...Array(36).fill(3)]);
  all[1] = 1;
  assert(
    regionCount(
      0,
      Array.from({ length: 36 }, (_, i) => i + 1),
      5,
    ).filter(all),
  );
  assert.equal(all[0], 31);
  const enclosed = Uint16Array.of(31, 1, 3, 3, 3, 3);
  assert(
    regionArrow(
      0,
      [
        [1, 2],
        [1, 3],
        [1, 4],
        [1, 5],
      ],
      5,
      0,
      true,
    ).filter(enclosed),
  );
  assert.equal(enclosed[0], 30);
  assert.throws(() =>
    regionArrow(
      0,
      [
        [1, 2],
        [1, 2],
      ],
      5,
    ),
  );
});

test("canonical labels neither lose nor multiply connected partitions on a 3 by 2 board", () => {
  // Three domino tilings, six assignments of distinct digits on each domino.
  const tilings = [
    [1, 2, 3, 1, 2, 3],
    [1, 1, 2, 3, 3, 2],
    [1, 2, 2, 1, 3, 3],
  ];
  for (const anchors of [[0], [0, 2], [0, 2, 4]]) {
    const labels = [6, 7, 8, 9, 10, 11];
    const filters = chaosLabels(3, 3, 2, labels, anchors);
    const domains = new Uint16Array(12).fill(7);
    const engine = new Engine({ symbols: 3, uniformDigits: true, domains, filters });
    const expected = [];
    for (const tiling of tilings) {
      const order = new Set(anchors.map((i) => tiling[i]));
      const keys = [...new Set([...order, ...tiling])];
      const normalized = tiling.map((i) => keys.indexOf(i) + 1);
      for (let code = 0; code < 729; code++) {
        const digits = tiling.map((_, i) => 1 + (Math.floor(code / 3 ** i) % 3));
        if (tiling.every((x, i) => !tiling.some((y, j) => j < i && x === y && digits[i] === digits[j])))
          expected.push([...digits, ...normalized]);
      }
    }
    assert.equal(expected.length, 648);
    const result = engine.search(700, 700);
    assert.deepEqual(result.samples.map(String).sort(), expected.map(String).sort());
    const frequencies = engine.trueCandidates(20).frequency;
    for (let i = 0; i < 12; i++)
      for (let d = 1; d <= 3; d++) {
        const count = expected.filter((s) => s[i] === d).length;
        assert.equal(frequencies[i * 16 + d - 1], Math.min(count, 20));
      }
  }
});

test("a fixed 4 by 4 Latin square admits exactly the directly enumerated connected houses", () => {
  const digits = Array.from({ length: 16 }, (_, i) => (i + Math.floor(i / 4)) % 4);
  const shapes = [];
  for (let word = 0; word < 256; word++) {
    const ids = [0, 1, 2, 3].map(
      (d) => digits.map((x, i) => (x === d ? i : -1)).filter((i) => i >= 0)[(word >> (2 * d)) & 3],
    );
    const seen = new Set([ids[0]]);
    for (const i of seen)
      for (const j of ids) if (Math.abs((i % 4) - (j % 4)) + Math.abs((i >> 2) - (j >> 2)) === 1) seen.add(j);
    if (seen.size === 4) shapes.push(ids);
  }
  for (const anchors of [[0], [0, 7, 13]]) {
    const expected = [];
    const current = new Int8Array(16);
    function visit(k) {
      const first = current.indexOf(0);
      if (first < 0) {
        const order = [...new Set([...anchors.map((i) => current[i]), ...current])];
        expected.push(Array.from(current, (x) => order.indexOf(x) + 1).join());
        return;
      }
      for (const ids of shapes) {
        if (!ids.includes(first) || ids.some((i) => current[i])) continue;
        ids.forEach((i) => (current[i] = k));
        visit(k + 1);
        ids.forEach((i) => (current[i] = 0));
      }
    }
    visit(1);
    assert(expected.length > 5);
    const labels = digits.map((_, i) => i + 16);
    const filters = chaosLabels(4, 4, 4, labels, anchors);
    const domains = Uint16Array.from([...digits.map((d) => 1 << d), ...digits.map(() => 15)]);
    const result = new Engine({ symbols: 4, uniformDigits: true, domains, filters }).search(1000, 1000);
    assert.deepEqual(result.samples.map((s) => s.slice(16).join()).sort(), expected.sort());
  }
});

test("only distinct anchors may break region symmetry, and walls also block travel", () => {
  const labels = [6, 7, 8, 9, 10, 11];
  for (const anchors of [[], [0, 0], [0, 1], [-1], [6], [0, 2, 4, 5]])
    assert.throws(() => chaosLabels(3, 3, 2, labels, anchors), /anchor/i);
  for (const [width, n, area] of [
    [4, 3, 2],
    [3, 2, 2],
    [3, 3, 4],
    [3, 17, 3],
    [3, 3, 1],
  ])
    assert.throws(() => chaosLabels(width, n, area, labels), /regions/);
  assert.throws(() => chaosLabels(3, 3, 2, [...labels.slice(1), 7]), /regions/);
  const b = new Uint16Array(12).fill(7);
  // A wall to the right leaves the anchored corner only the cell below it.
  const rules = chaosLabels(3, 3, 2, labels, [0], [[0, 1]]);
  assert(rules.every((r) => r.filter(b)));
  assert.equal(b[labels[3]], bit(1));
  assert.equal(b[labels[1]] & bit(1), 0);
});
