import assert from "node:assert/strict";
import test from "node:test";
import { Engine } from "../dist/engine.js";
import { prepareHouseMachines } from "../dist/house-machines.js";
import { blank, range } from "../dist/model.js";
import { bit, compile } from "../dist/rules.js";

// Either start state can recognize the same 12. Accepting paths count
// twice in the table, but each distinct digit assignment counts once.
function adjacent(cells) {
  return {
    kind: "machine",
    cells,
    machine: {
      examples: [],
      states: range(4).map((i) => ({ name: String(i), start: i < 2, accept: i === 3 })),
      transitions: [
        { from: 0, to: 0, on: "*" },
        { from: 1, to: 1, on: "*" },
        { from: 0, to: 2, on: "1" },
        { from: 1, to: 2, on: "1" },
        { from: 2, to: 3, on: "2" },
        { from: 3, to: 3, on: "*" },
      ],
    },
  };
}
function optimized(n, length) {
  const p = blank(n);
  p.elements = [adjacent(range(length))];
  const rules = compile(p);
  let calls = 0;
  const original = rules.at(-1),
    run = original.filter;
  original.filter = (b) => {
    calls++;
    return run(b);
  };
  prepareHouseMachines(n, rules);
  const rule = rules.at(-1);
  for (let i = 0; i < 600; i++) assert.ok(rule.filter(new Uint16Array(length).fill((1 << n) - 1)));
  return { p, rule, calls };
}

test("Repeated machine filtering switches to exact distinct paths and supports backtracking", () => {
  const { rule, calls, p } = optimized(4, 4);
  assert.ok(calls > 0 && calls < 600);
  const solutions = new Engine(blank(4))
    .search(300, 300)
    .samples.filter((a) => a.slice(0, 4).join("").includes("12"));
  const rows = [...new Set(solutions.map((a) => a.slice(0, 4).join("")))].map((a) =>
    Array.from(a, (d) => bit(+d)),
  );
  const input = new Uint16Array(4),
    expected = input.slice();
  for (let code = 0; code < 15 ** 4; code++) {
    for (let j = 0, v = code; j < 4; j++, v = Math.floor(v / 15)) input[j] = 1 + (v % 15);
    expected.fill(0);
    for (const row of rows)
      if (row.every((d, j) => input[j] & d)) for (let j = 0; j < 4; j++) expected[j] |= row[j];
    assert.equal(rule.filter(input), !!expected[0]);
    if (expected[0]) assert.deepEqual(input, expected);
  }
  const engine = new Engine(p);
  assert.deepEqual(engine.search(300, 300).samples.map(String).sort(), solutions.map(String).sort());
  const tc = engine.trueCandidates(100);
  for (let i = 0; i < 16; i++)
    for (let d = 1; d <= 4; d++)
      assert.equal(tc.frequency[i * 16 + d - 1], solutions.filter((a) => a[i] === d).length);
});

test("A partial house with multiple words of support also handles a partial final bitset word", () => {
  const { rule, calls } = optimized(5, 4);
  assert.ok(calls < 600);
  const valid = [];
  for (let a = 1; a <= 5; a++)
    for (let b = 1; b <= 5; b++)
      for (let c = 1; c <= 5; c++)
        for (let d = 1; d <= 5; d++) {
          const row = [a, b, c, d];
          if (new Set(row).size === 4 && row.join("").includes("12")) valid.push(row);
        }
  assert.equal(valid.length, 18);
  for (const row of valid) {
    const masks = Uint16Array.from(row, bit);
    assert.ok(rule.filter(masks));
    masks[3] = masks[0];
    assert.equal(rule.filter(masks), false);
  }
  const full = new Uint16Array(4).fill(31);
  assert.ok(rule.filter(full));
  assert.deepEqual([...full], [29, 31, 31, 30]);
});

test("Broad languages fall back and house tables skip unproved or segmented paths", () => {
  assert.equal(optimized(9, 9).calls, 600);
  for (const cells of [
    [0, 1, 1, 3],
    [0, 1, 2, 6],
    [0, 1, 2, 3],
  ]) {
    const p = blank(4),
      e = adjacent(cells);
    if (cells[3] === 3 && cells[2] === 2) {
      e.cuts = [2];
      e.machine.boundary = "restart";
    }
    p.elements = [e];
    const rules = compile(p),
      last = rules.at(-1);
    prepareHouseMachines(4, rules);
    assert.equal(rules.at(-1), last);
  }
  const p = blank(4);
  p.houses = { rows: false, columns: false, regions: false };
  p.elements = [adjacent(range(4))];
  const rules = compile(p),
    last = rules.at(-1);
  prepareHouseMachines(4, rules);
  assert.equal(rules.at(-1), last);
});
