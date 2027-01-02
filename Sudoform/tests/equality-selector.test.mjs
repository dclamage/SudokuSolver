import assert from "node:assert/strict";
import test from "node:test";
import { DigitSearch } from "../dist/digit-search.js";
import { Engine } from "../dist/engine.js";
import { blank, range, ruleGroup } from "../dist/model.js";
import { bit, compileElement } from "../dist/rules.js";

const given = (i, d) => ({ kind: "values", cells: [i], numbers: [d] });
const equal = (a, b) => ({ kind: "palindrome", cells: [a, b] });
const different = (a, b) => ({ kind: "unique", cells: [a, b] });

function choice(links = [], reverse = false, same = 2, other = 3) {
  const branches = [
    ruleGroup("all", [equal(0, 1), given(2, same)]),
    ruleGroup("all", [...links, different(1, 0), given(2, other)]),
  ];
  return ruleGroup("any", reverse ? branches.reverse() : branches);
}

test("the two possible labels project exact supports, including unconstrained cells on the equal branch", () => {
  let seed = 4151;
  const next = () => 1 + ((seed = (seed * 16807) % 2147483647) % 15);
  const assignments = range(4 ** 5).map((k) => range(5).map((i) => 1 + ((k >> (2 * i)) & 3)));
  for (const mask of range(4)) {
    const links = [equal(3, 0), equal(1, 4)].filter((_, i) => mask & (1 << i));
    const element = choice(links, !!(mask & 1));
    const saved = structuredClone(element);
    const filters = compileElement(blank(4), element);
    assert.equal(filters.length, 1);
    assert.equal(filters[0].equalitySelector, 2);
    const legal = assignments.filter(([a, b, s, x, y]) =>
      s === 2 ? a === b : s === 3 && a !== b && (!(mask & 1) || a === x) && (!(mask & 2) || b === y));
    for (let t = 0; t < 80; t++) {
      const domains = Uint16Array.from({ length: 5 }, t ? next : () => 15);
      const answers = legal.filter((a) => a.every((d, i) => domains[i] & bit(d)));
      const board = domains.slice();
      assert.equal(filters[0].filter(board), answers.length > 0);
      if (answers.length) {
        for (const i of range(5)) assert.equal(board[i], answers.reduce((m, a) => m | bit(a[i]), 0));
      }
      if (t % 8) continue;
      const e = new Engine({ domains, filters, uniformDigits: true, symbols: 4 });
      const samples = e.search(1025, 1025).samples;
      assert.deepEqual(samples.map(String).sort(), answers.map(String).sort());
      const tc = e.trueCandidates(3);
      for (const i of range(5))
        for (let d = 1; d <= 4; d++)
          assert.equal(tc.frequency[i * 16 + d - 1], Math.min(3, answers.filter((a) => a[i] === d).length));
    }
    assert.deepEqual(element, saved);
  }
});

test("two-way equality works at bit sixteen and respects the inactive branch", () => {
  const [rule] = compileElement(blank(16), choice([equal(4, 1), equal(0, 3)], true, 16, 12));
  const b = Uint16Array.from([32769, 32768, 65535, 1, 32768]);
  assert(rule.filter(b));
  assert.deepEqual([...b], [32769, 32768, bit(16) | bit(12), 1, 32768]);
  b[0] = 32768;
  assert(rule.filter(b));
  assert.deepEqual([...b], [32768, 32768, bit(16), 1, 32768]);
});

test("aliases, additional tests and shared labels retain the full group", () => {
  for (const group of [
    choice([equal(0, 2)]),
    choice([equal(3, 0), equal(3, 1)]),
    choice([equal(0, 3), equal(0, 4)]),
    choice([equal(3, 4)]),
    choice([given(3, 1)]),
    choice([{ kind: "palindrome", cells: [0, 3, 4] }]),
    choice([], true, 3, 3),
  ]) {
    const [rule] = compileElement(blank(4), group);
    assert.equal(rule.equalitySelector, undefined);
  }
});

test("conflict scores for a layer of switches clear on reset and after finding multiple answers", () => {
  const rules = range(4).flatMap((i) => {
    const item = choice();
    for (const node of [item, ...item.group.children, ...item.group.children.flatMap((c) => c.group.children)])
      node.cells = node.cells.map((k) => 3 * i + k);
    return compileElement(blank(4), item);
  });
  const search = new DigitSearch(4, 12, rules);
  const initial = search.weights.slice();
  const activate = (search) => {
    for (let k = 0; k < 1030; k++) search.failed(1, true, bit(2));
  };
  assert(!search.conflicts);
  activate(search);
  assert(search.conflicts[1] > 0);
  search.reset();
  assert(!search.conflicts);
  assert.deepEqual(search.weights, initial);
  activate(search);
  search.markMultiple();
  assert.deepEqual(search.weights, initial);
  assert(!search.conflicts);
  activate(search);
  assert(!search.conflicts);
  const single = new DigitSearch(4, 12, [rules[0]]);
  activate(single);
  assert(!single.conflicts);
  const repeated = new DigitSearch(4, 12, Array(4).fill(rules[0]));
  activate(repeated);
  assert(!repeated.conflicts);
});
