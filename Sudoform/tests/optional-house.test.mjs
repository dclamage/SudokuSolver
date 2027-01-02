import assert from "node:assert/strict";
import test from "node:test";
import { compileMachine, machineRule } from "../dist/machine.js";
import { range, symbol } from "../dist/model.js";
import { optionalHouse } from "../dist/optional-house.js";
import { bit, low } from "../dist/rules.js";

// Use reversed indices so the state number is never the used-digit mask.
function program(n, unique) {
  const last = (1 << unique.length) - 1;
  const free = range(n).map((j) => j + 1).filter((d) => !unique.includes(d));
  const states = range(last + 1).map((i) => ({ name: String(i), start: i === last, accept: true }));
  const transitions = [];
  for (let from = 0; from <= last; from++) {
    transitions.push({ from, to: from, on: free.map(symbol).join("") });
    for (const [k, d] of unique.entries())
      if (from & (1 << k)) transitions.push({ from, to: from ^ (1 << k), on: symbol(d) });
  }
  return { wide: true, states, transitions, examples: [] };
}

function enumerate(masks, distinct) {
  const keep = new Uint16Array(masks.length);
  function walk(i, used) {
    if (i === masks.length) return true;
    let viable = false;
    for (let bits = masks[i] & ~used; bits; bits &= bits - 1) {
      const value = low(bits);
      if (walk(i + 1, used | (value & distinct))) {
        keep[i] |= value;
        viable = true;
      }
    }
    return viable;
  }
  return walk(0, 0) ? keep : undefined;
}

test("a distinct set with repeatable blanks gives exact support for every four-cell domain", () => {
  for (const unique of [[1, 3], [2, 3, 4]]) {
    const compiled = compileMachine(program(4, unique), 4);
    const rule = optionalHouse(compiled, 4, [0, 1, 2, 3]);
    const distinct = unique.reduce((m, d) => m | bit(d), 0);
    for (let k = 0; k < 15 ** 4; k++) {
      const board = new Uint16Array(4);
      for (let i = 0; i < 4; i++) board[i] = 1 + (Math.floor(k / 15 ** i) % 15);
      const expected = enumerate(board, distinct);
      assert.equal(rule.filter(board), !!expected);
      if (expected) assert.deepEqual(board, expected);
    }
  }
});

test("a wide machine on a longer line allows any number of blanks and restores domains after failure", () => {
  for (const n of [10, 16]) {
    const unique = range(9).map((j) => n - j);
    const machine = program(n, unique);
    const slots = range(11).map((i) => 2 * i + 1);
    const rule = machineRule(machine, n, slots);
    const board = new Uint16Array(22).fill((1 << n) - 1);
    const repeat = (1 << (n - 9)) - 1;
    const pair = bit(n) | bit(n - 1);
    board[1] = board[3] = pair;
    board[5] = pair | bit(n - 2);
    assert.ok(rule.filter(board));
    assert.equal(board[5], bit(n - 2));
    assert.equal(board[7], ((1 << n) - 1) ^ (pair | bit(n - 2)));
    assert.equal(board[6], (1 << n) - 1);
    board[7] = pair;
    assert.ok(!rule.filter(board));
    for (const [j, d] of unique.entries()) board[slots[j]] = bit(d);
    assert.ok(rule.filter(board));
    assert.equal(board[19], repeat);
    assert.equal(board[21], repeat);
    board.fill((1 << n) - 1);
    assert.ok(rule.filter(board));
    assert.ok(board.every((m) => m === (1 << n) - 1));
  }
});

test("near misses and repeated inputs retain the full machine semantics", () => {
  const machine = program(10, range(9).map((k) => k + 2));
  const cells = range(11);
  const compile = (m) => optionalHouse(compileMachine(m, 10), 10, cells);
  assert.ok(compile(machine));
  assert.equal(optionalHouse(compileMachine(machine, 10), 10, [0, 1, 0]), undefined);
  for (const change of [
    (m) => (m.states[0].start = true),
    (m) => (m.states[0].accept = false),
    (m) => (m.transitions[0].on = "12"),
    (m) => (m.transitions[0].to = 1),
    (m) => m.transitions.pop(),
    (m) => m.transitions.push({ from: 511, to: 511, on: "3" }),
    (m) => m.transitions.push({ from: 511, to: 510, on: "23" }),
  ]) {
    const other = structuredClone(machine);
    change(other);
    assert.equal(compile(other), undefined);
  }
  const altered = structuredClone(machine);
  altered.transitions.pop();
  const b = new Uint16Array(11).fill(bit(1));
  b[0] = bit(10);
  assert.ok(machineRule(machine, 10, cells).filter(b));
  assert.ok(!machineRule(altered, 10, cells).filter(b));
});
