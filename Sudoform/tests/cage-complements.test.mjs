import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { cageComplements } from "../dist/house-sums.js";
import { blank, range } from "../dist/model.js";
import { bit, compileElement, distinct } from "../dist/rules.js";

function puzzle(symbols, domains, cells, value, kind = "killer") {
  return {
    domains: Uint16Array.from(domains),
    filters: [
      distinct(range(domains.length), symbols),
      ...compileElement(blank(symbols), { kind, cells, value }),
    ],
    symbols,
    uniformDigits: true,
  };
}

test("a cage and its complement use the permanent house alphabet even with fourteen symbols", () => {
  for (const [value, inside] of [[10, 15], [30, 480]]) {
    const input = puzzle(14, Array(9).fill(511), [0, 1, 3, 4], value);
    const e = new Engine(input);
    const board = e.root.slice();
    assert(e.propagate(board));
    assert.deepEqual([...board], [inside, inside, 511 ^ inside, inside, inside, ...Array(4).fill(511 ^ inside)]);
    assert.deepEqual(e.root, input.domains);
    assert.equal(e.search(3000, 0).count, 24 * 120);
    board[2] = inside & -inside;
    assert(!e.propagate(board));
  }
});

test("fixed placements and lost homes filter both sides of a plain sum without enumerating assignments", () => {
  // The two triples totaling 12 in 1, 2, 3, 4, 7, 10 are 1+4+7 and 2+3+7.
  const pool = 15 | bit(7) | bit(10);
  const input = puzzle(10, Array(6).fill(pool), [0, 1, 2], 12, "sum");
  const unit = distinct(range(6), 6);
  const rule = cageComplements(input.domains, [unit, ...input.filters.slice(1)], input.symbols).at(-1);
  for (const [inside, outside] of [
    [pool, pool],
    [pool ^ bit(1), pool],
    [pool, pool ^ bit(1)],
    [bit(1), pool],
    [pool, bit(1)],
  ]) {
    const board = Uint16Array.from([inside, inside, inside, outside, outside, outside]);
    if (inside === bit(1)) board[1] = board[2] = pool;
    if (outside === bit(1)) board[4] = board[5] = pool;
    assert(rule.filter(board));
    const left = bit(1) | bit(4) | bit(7);
    const right = bit(2) | bit(3) | bit(7);
    const options = inside === outside ? left | right : inside === bit(1) || !(outside & bit(1)) ? left : right;
    assert.equal(board[2], options);
    assert.equal(board[5], inside === outside ? pool ^ bit(7) : pool ^ options);
  }
});

test("only fixed, unconditional sums on subsets of complete houses add a complement", () => {
  const domains = Uint16Array.from([15, 15, 15, 15, 15]);
  const cells = [1, 2, 3];
  const sum = compileElement(blank(4), { kind: "sum", value: 6, cells })[0];
  const house = distinct(range(4), 4);
  for (const rules of [
    [sum],
    [distinct(range(4), 5), sum],
    [house, { ...sum, cells: [0, 2, 3] }],
    [house, { ...sum, cells: [1, 2, 2], source: { ...sum.source, cells: [1, 2, 2] } }],
    [house, { ...sum, signed: { weights: [1, 1, -1], target: 6 } }],
    [house, { ...sum, source: { ...sum.source, value: undefined } }],
    [house, { cells, alternatives: { branches: [[sum], []] } }],
    [house, ...compileElement(blank(4), { kind: "killer", value: 5, cells: [1, 2] })],
  ]) assert.equal(cageComplements(domains, rules, 5), rules);
  const rules = [house, sum];
  assert.equal(cageComplements(domains, rules, 4), rules);
  assert.equal(cageComplements(domains, rules, 5).length, rules.length + 1);
  domains[0] |= bit(5);
  assert.equal(cageComplements(domains, rules, 5), rules);
});

function permutations(values) {
  if (!values.length) return [[]];
  return values.flatMap((v) => permutations(values.filter((d) => d !== v)).map((rest) => [v, ...rest]));
}

test("sparse high symbols preserve placements, multiplicity and capped counts on partial boards", () => {
  const digits = [1, 3, 8, 14, 16];
  const all = permutations(digits);
  const pool = digits.reduce((m, d) => m | bit(d), 0);
  const cells = [2, 0, 4];
  for (const kind of ["sum", "killer"]) {
    for (const value of [1, 12, 20, 25, 31, 33, 38, 42]) {
      for (const prefix of [[], [bit(3)], [bit(1), bit(14), bit(3)]]) {
        const domains = [...prefix, ...Array(5 - prefix.length).fill(pool)];
        const e = new Engine(puzzle(16, domains, cells, value, kind));
        const expected = all.filter(
          (a) => a.every((d, i) => bit(d) & domains[i]) && cells.reduce((s, i) => s + a[i], 0) === value,
        );
        const result = e.search(121, 121);
        assert.deepEqual(result.samples.map(String).sort(), expected.map(String).sort());
        const tc = e.trueCandidates(3);
        for (let i = 0; i < 5; i++) {
          for (const d of digits)
            assert.equal(tc.frequency[i * 16 + d - 1], Math.min(3, expected.filter((a) => a[i] === d).length));
        }
      }
    }
  }
});
