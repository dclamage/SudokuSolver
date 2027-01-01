import assert from "node:assert/strict";
import test from "node:test";
import { blank } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { namedDigits } from "../dist/named-digits.js";
import { preset } from "../dist/recipe-presets.js";

const digits = new Engine(blank(4)).search(300, 300).samples;
const group = { id: "keys", length: 2, role: "answer" };
const keys = Array.from({ length: 16 }, (_, i) => [1 + (i >> 2), 1 + (i % 4)]);
const sum = (a, c) => c.reduce((s, i) => s + a[i], 0);
function comparison(left, right, delta, absolute = false) {
  const e = preset("steps", 4);
  e.value = delta;
  e.recipe.compare = absolute ? "gap" : "rise";
  e.cells = left.concat(right);
  e.cuts = [left.length];
  return e;
}
function verify(q, truth) {
  const engine = new Engine(q);
  const result = engine.search(5000, 5000);
  assert(!result.capped);
  assert.equal(result.count, truth.length);
  assert.deepEqual(result.samples.map(String).sort(), truth.map(String).sort());
  const { masks, frequency } = engine.trueCandidates(8);
  assert.equal(masks.length, 18);
  for (let i = 0; i < 18; i++) {
    let expected = 0;
    for (let d = 1; d <= 4; d++) {
      const count = truth.filter((a) => a[i] === d).length;
      if (count) expected |= 1 << (d - 1);
      assert.equal(frequency[i * 16 + d - 1], Math.min(count, 8));
    }
    assert.equal(masks[i], expected);
  }
  for (const id of ["grid", "keys"]) {
    const pick = (a) => String(id === "grid" ? a.slice(0, 16) : a.slice(16));
    const want = new Set(truth.map(pick));
    const projected = new Engine(q, undefined, [id]);
    const actual = projected.search(300, 300);
    assert(!actual.capped);
    assert.deepEqual(new Set(actual.samples.map(pick)), want);
    assert(actual.samples.every((a) => a.length === 18));
    if (!truth.length) continue;
    const counts = projected.trueCandidates(3);
    for (let i = 0; i < 18; i++) {
      for (let d = 1; d <= 4; d++) {
        const patterns = new Set(truth.filter((a) => a[i] === d).map(pick));
        assert.equal(counts.frequency[i * 16 + d - 1], Math.min(patterns.size, 3));
      }
    }
  }
}

test("a variable offset between two distinct runs preserves all witnesses and both answer projections", () => {
  for (const flipped of [false, true]) {
    for (const gap of [1, 2, 4, 7]) {
      const p = blank(4);
      const a = [0, 1],
        b = [4, 5],
        c = [6, 7];
      const inputs = flipped ? [[...a, 16], b] : [a, [...b, 16]];
      p.elements = [
        comparison(...inputs, gap),
        comparison(b, [17, ...c], 3),
        { kind: "values", cells: [16], numbers: [1, 3] },
      ];
      const q = namedDigits(p, [group]);
      const expected = digits
        .flatMap((row) => keys.map((k) => [...row, ...k]))
        .filter(
          (row) =>
            row[16] % 2 === 1 &&
            sum(row, inputs[1]) - sum(row, inputs[0]) === gap &&
            sum(row, c) + row[17] - sum(row, b) === 3,
        );
      if (expected.length) assert.equal(new Engine(q).sums?.length, 3);
      verify(q, expected);
    }
  }
});

test("a rank added to an equal-segment line uses each visit and the right number of segments", () => {
  const p = blank(4);
  const a = [0, 1, 2, 3],
    b = [8, 9, 10];
  p.elements = [
    { kind: "regionSum", cells: a },
    { kind: "regionSum", cells: b },
    { kind: "segmentSum", cells: [...a, 17, ...b, 16], cuts: [5] },
  ];
  const q = namedDigits(p, [group]);
  const truth = digits
    .flatMap((row) => keys.map((k) => [...row, ...k]))
    .filter(
      (row) =>
        row[0] + row[1] === row[2] + row[3] &&
        row[8] + row[9] === row[10] &&
        sum(row, a) + row[17] === sum(row, b) + row[16],
    );
  assert(truth.length > 0);
  assert.equal(new Engine(q).sums.length, 2);
  verify(q, truth);
});

test("never assume the other side of an absolute difference has a fixed sign or implicit uniqueness", () => {
  const p = blank(4);
  p.houses = { rows: false, columns: false, regions: false };
  p.givens.fill(1);
  p.elements = [comparison([0, 1], [4, 5, 16], 2, true), comparison([4, 5], [6, 7, 17], 2, true)];
  const q = namedDigits(p, [group]);
  assert.equal(new Engine(q).sums, undefined);
  verify(q, [[...p.givens, 2, 2]]);
});

test("a physical offset digit may share a row or box with one side of a segment comparison", () => {
  for (let first = 1; first <= 4; first++)
    for (let second = 1; second <= 4; second++) {
      const p = blank(4);
      const a = [0, 1],
        b = [4, 5],
        c = [6, 7],
        d = 8,
        e = 9;
      p.elements = [comparison(a, [...b, d], first), comparison([...b, e], c, second)];
      const expected = digits.filter(
        (x) => sum(x, b) + x[d] - sum(x, a) === first && sum(x, c) - sum(x, b) - x[e] === second,
      );
      const engine = new Engine(p);
      const actual = engine.search(300, 300);
      assert.deepEqual(actual.samples.map(String).sort(), expected.map(String).sort());
      assert.equal(engine.root.length, 16);
    }
});

test("a comparison can fold a full region-sum line plus one in-grid position on each side", () => {
  const a = [0, 1, 2, 3],
    b = [8, 9, 10];
  for (const [x, y] of [
    [4, 5],
    [6, 11],
    [7, 14],
    [12, 13],
  ]) {
    const p = blank(4);
    p.elements = [
      { kind: "regionSum", cells: a },
      { kind: "regionSum", cells: b },
      { kind: "segmentSum", cells: [x, ...a, ...b, y], cuts: [5] },
    ];
    const truth = digits.filter(
      (r) => r[0] + r[1] === 5 && r[8] + r[9] === r[10] && sum(r, a) + r[x] === sum(r, b) + r[y],
    );
    const e = new Engine(p);
    assert(e.schedule.some((r) => r.signed));
    assert.deepEqual(e.search(300, 300).samples.map(String).sort(), truth.map(String).sort());
  }
});

test("one remaining region-sum line can be reused after its counterpart is removed", () => {
  const a = [0, 1, 2, 3],
    b = [8, 9, 10];
  for (const swap of [true, false]) {
    const p = blank(4);
    const first = [7, ...a];
    const second = [...b, 13];
    p.elements = [
      { kind: "regionSum", cells: a },
      { kind: "regionSum", cells: [12, 13, 14, 15] },
      { kind: "segmentSum", cells: swap ? second.concat(first) : first.concat(second), cuts: [swap ? 4 : 5] },
    ];
    const expected = digits.filter(
      (r) => r[0] + r[1] === 5 && r[12] + r[13] === 5 && sum(r, first) === sum(r, second),
    );
    assert(expected.length);
    const e = new Engine(p);
    assert(e.schedule.some((r) => r.signed));
    assert.deepEqual(e.search(300, 300).samples.map(String).sort(), expected.map(String).sort());
    const tc = e.trueCandidates(8);
    for (let i = 0; i < 16; i++)
      for (let d = 1; d <= 4; d++)
        assert.equal(tc.frequency[i * 16 + d - 1], Math.min(8, expected.filter((r) => r[i] === d).length));
  }
});

test("a dense grid sum uses its two missing cells even with named digits", () => {
  const p = blank(4);
  const cells = Array.from({ length: 14 }, (_, i) => i + 1);
  p.elements = [
    { kind: "sum", cells, value: 35 },
    { kind: "sum", cells: [16, 17, 0], value: 6 },
  ];
  const q = namedDigits(p, [group]);
  assert(q.filters.some((r) => r.cells.length === 2 && r.cells.includes(0) && r.cells.includes(15)));
  const expected = digits
    .flatMap((row) => keys.map((k) => [...row, ...k]))
    .filter((row) => sum(row, cells) === 35 && row[0] + row[16] + row[17] === 6);
  assert(expected.length);
  verify(q, expected);
});

test("alternative killer totals can lock digits in grid or named positions", () => {
  const p = blank(4);
  const cells = [0, 16, 17];
  p.elements = [
    { kind: "unique", cells: [0, 1, 16, 17] },
    {
      kind: "group",
      cells,
      group: { join: "any", children: [6, 8].map((value) => ({ kind: "killer", cells, value })) },
    },
  ];
  const q = namedDigits(p, [group]);
  const expected = digits
    .flatMap((row) => keys.map((k) => [...row, ...k]))
    .filter(
      (row) => new Set([row[0], row[1], row[16], row[17]]).size === 4 && [6, 8].includes(sum(row, cells)),
    );
  assert(expected.length);
  verify(q, expected);
});
