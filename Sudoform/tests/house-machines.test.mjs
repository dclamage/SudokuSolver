import assert from "node:assert/strict";
import test from "node:test";
import { Engine } from "../dist/engine.js";
import { prepareHouseMachines } from "../dist/house-machines.js";
import { blank, range, ruleGroup } from "../dist/model.js";
import { bit, compile } from "../dist/rules.js";

function at(n, position, on) {
  return {
    kind: "machine",
    cells: range(n),
    machine: {
      examples: [],
      states: range(n + 1).map((i) => ({ name: String(i), start: i === 0, accept: i === n })),
      transitions: range(n).map((i) => ({ from: i, to: i + 1, on: i === position ? on : "*" })),
    },
  };
}

test("two alternatives on the same house keep exactly the joint support after backtracking", () => {
  const p = blank(4);
  p.elements = [
    ruleGroup("any", [at(4, 0, "12"), at(4, 2, "3")]),
    ruleGroup("any", [at(4, 1, "13"), at(4, 3, "1")]),
  ];
  const solutions = new Engine(blank(4))
    .search(300, 300)
    .samples.filter((a) => (a[0] <= 2 || a[2] === 3) && (a[1] % 2 === 1 || a[3] === 1));
  const rules = compile(p),
    previous = rules.length;
  prepareHouseMachines(4, rules);
  assert.equal(rules.length, previous - 1);
  const rule = rules.at(-1);
  for (let i = 0; i < 70; i++) assert.ok(rule.filter(new Uint16Array(4).fill(15)));
  const words = [...new Set(solutions.map((a) => a.slice(0, 4).join("")))].map((r) =>
    Array.from(r, (d) => bit(+d)),
  );
  const masks = new Uint16Array(4),
    expected = masks.slice();
  for (let i = 0; i < 15 ** 4; i++) {
    for (let j = 0, k = i; j < 4; j++, k = Math.floor(k / 15)) masks[j] = 1 + (k % 15);
    expected.fill(0);
    for (const word of words)
      if (word.every((d, j) => masks[j] & d)) for (let j = 0; j < 4; j++) expected[j] |= word[j];
    assert.equal(rule.filter(masks), !!expected[0]);
    if (expected[0]) assert.deepEqual(masks, expected);
  }
  const engine = new Engine(p);
  assert.deepEqual(new Set(engine.search(300, 300).samples.map(String)), new Set(solutions.map(String)));
  const counts = engine.trueCandidates(128).frequency;
  for (let i = 0; i < 16; i++)
    for (let d = 1; d <= 4; d++)
      assert.equal(counts[i * 16 + d - 1], solutions.filter((a) => a[i] === d).length);
});

test("joint tables require a house and never keep a partial enumeration", () => {
  const p = blank(9);
  p.elements = [at(9, 0, "12"), at(9, 1, "34")];
  const rules = compile(p);
  prepareHouseMachines(9, rules);
  const rule = rules.at(-1);
  for (let i = 0; i < 80; i++) assert.ok(rule.filter(new Uint16Array(9).fill(511)));
  assert.ok(rule.filter(Uint16Array.from([2, 4, 9, 8, 7, 6, 5, 3, 1], bit)));
  assert.equal(rule.filter(Uint16Array.from([3, 4, 9, 8, 7, 6, 5, 2, 1], bit)), false);
  p.houses = { rows: false, columns: false, regions: false };
  const free = compile(p);
  prepareHouseMachines(9, free);
  assert.equal(free.length, 2);
  for (const r of free) assert.ok(r.filter(Uint16Array.from([1, 3, 1, 1, 1, 1, 1, 1, 1], bit)));
});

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
