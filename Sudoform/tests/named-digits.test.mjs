import assert from "node:assert/strict";
import test from "node:test";
import { blank, validate } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { namedDigits } from "../dist/named-digits.js";
import { indexedValue, countDistinct } from "../dist/sequence-rules.js";
import { linkExample, linkedClue } from "../dist/link-presets.js";
import { testLinked } from "../dist/linked.js";
import { indexedMachines } from "../dist/index-machine.js";
import { machineRule } from "../dist/machine.js";
import { bit } from "../dist/rules.js";
import { sharedHouse } from "../dist/sum-support.js";

const group = (id, length, role = "answer") => ({ id, length, role });
const done = () => ({ ...blank(4), givens: [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1] });

test("extra named digits share the alphabet, never the grid's implicit rows, columns or regions", () => {
  const p = done();
  assert(!sharedHouse(p, [0, 16]));
  assert(!sharedHouse(p, [16, 17]));
  p.elements = [
    { kind: "sum", cells: [16, 17], value: 4 },
    { kind: "palindrome", cells: [18, 0] },
  ];
  assert.throws(() => validate(p), /Invalid element/);
  const q = namedDigits(p, [group("side", 2), group("bottom", 1)]);
  const joint = new Engine(q).search(10, 10);
  assert.equal(joint.count, 3);
  assert.deepEqual(joint.samples.map((s) => s.slice(16)).sort(), [
    [1, 3, 1],
    [2, 2, 1],
    [3, 1, 1],
  ]);
  const grid = new Engine(q, undefined, ["grid"]);
  assert.equal(grid.search(10).count, 1);
  assert.equal(new Engine(q, undefined, ["side"]).search(10).count, 3);
  const candidates = grid.trueCandidates(8);
  assert.deepEqual(candidates.masks.slice(16), [7, 7, 1]);
  assert.deepEqual(candidates.frequency.slice(16 * 16, 16 * 16 + 4), [1, 1, 1, 0]);
  assert.throws(() => namedDigits(p, [group("side", 2)]));
  assert.throws(() => namedDigits(p, [group("grid", 3)]));
  assert.throws(
    () => namedDigits({ ...p, elements: [{ kind: "min", cells: [16] }] }, [group("outside", 1)]),
    /physical/,
  );
});

test("a short joint probe cannot double-count an answer or hide a later projected answer", () => {
  const p = done();
  for (const role of ["choice", "helper", "derived"]) {
    const problem = namedDigits(p, [group("hidden", 3, role), group("result", 1)]);
    const e = new Engine(problem);
    assert.equal(e.search(5, 5).count, 4);
    for (const limit of [0, 1, 2, 3, 4, 5]) {
      const s = e.search(limit, limit + 1);
      assert.equal(s.capped, limit < 4);
      assert.equal(s.count, Math.min(4, limit));
      assert.equal(new Set(s.samples.map((a) => a.at(-1))).size, s.samples.length);
    }
    assert.equal(new Engine(problem, undefined, ["hidden"]).search(100).count, 64);
    assert.equal(e.boundedSearch(5, 3, 1), undefined);
    assert.equal(e.search(5).count, 4);
    problem.domains[16] = 0;
    assert.equal(new Engine(problem).search().count, 0);
  }
});

test("a linked sequence can read all positions, an index and a result including shared cells", () => {
  const p = blank(4);
  const a = linkExample("index", p).rule,
    b = linkExample("distinct", p).rule;
  assert.equal(testLinked(p, a, "3142 2 1").valid, true);
  assert.equal(testLinked(p, a, "3142 2 3").valid, false);
  assert.equal(testLinked(p, b, "1223 3").valid, true);
  assert.equal(testLinked(p, b, "1223 4").valid, false);
  const free = linkedClue(
    "Total",
    "One more than the number of distinct values.",
    [[0, 1, 4, 6], [8]],
    "countDistinct(A) + 1 == B",
  );
  assert(testLinked(p, free, "1223 4").valid);
  assert(!testLinked(p, free, "1223 3").valid);
  const outside = linkedClue("Read", "Read the indexed value.", [[0, 1, 2, 3], [0], [16]], "at(A, B1) == C");
  const problem = namedDigits({ ...done(), elements: [outside] }, [group("outside", 1)]);
  assert.equal(new Engine(problem).search().solution[16], 1);
});

test("index and distinct count propagation preserve every brute-force witness with repeated addresses", () => {
  let seed = 1453;
  const rand = (k) => (seed = (seed * 16807) % 2147483647) % k;
  for (let attempt = 0; attempt < 600; attempt++) {
    const domains = Uint16Array.from({ length: 5 }, () => 1 + rand(15));
    const list = Array.from({ length: 1 + rand(6) }, () => rand(5));
    const control = rand(5),
      out = rand(5);
    const indexed = attempt % 2 === 0;
    const offset = Math.floor(attempt / 200) - 1;
    const rule = indexed ? indexedValue(out, control, list) : countDistinct(out, list, offset);
    const support = new Uint16Array(5),
      values = new Uint8Array(5);
    function enumerate(k) {
      if (k === 5) {
        const value = indexed ? values[list[values[control] - 1]] : new Set(list.map((i) => values[i])).size + offset;
        if (value !== values[out]) return;
        for (let i = 0; i < 5; i++) support[i] |= bit(values[i]);
        return;
      }
      for (let d = 1; d <= 4; d++)
        if (domains[k] & bit(d)) {
          values[k] = d;
          enumerate(k + 1);
        }
    }
    enumerate(0);
    const b = domains.slice();
    if (!rule.filter(b)) assert(!support.some(Boolean));
    else
      for (let i = 0; i < 5; i++) {
        assert.equal(b[i] & support[i], support[i]);
        assert.equal(b[i] & domains[i], b[i]);
      }
    const problem = { domains, filters: [rule], symbols: 4 };
    assert.deepEqual(new Engine(problem).trueCandidates(1).masks, Array.from(support));
  }
});

function lookup(n) {
  const states = [],
    transitions = [],
    seen = new Map();
  function make(name) {
    if (seen.has(name)) return seen.get(name);
    const j = states.length;
    states.push({ name, start: name === "0", accept: name === "ok" });
    seen.set(name, j);
    return j;
  }
  function step(position, remaining, value) {
    const name = position === 0 ? "0" : [position, remaining, value].join("/");
    if (seen.has(name)) return seen.get(name);
    const from = make(name);
    for (let d = 1; d <= n; d++) {
      let to;
      if (position === n) {
        if (d !== value) continue;
        to = make("ok");
      } else {
        const wait = position === 0 ? d : remaining;
        to = step(position + 1, Math.max(0, wait - 1), wait === 1 ? d : value);
      }
      transitions.push({ from, to, on: String(d) });
    }
    return from;
  }
  step(0, 0, 0);
  return { states, transitions, examples: [] };
}
test("recognizing a lookup machine requires proof for every input, including missing transitions", () => {
  const e = { kind: "machine", machine: lookup(4), cells: [0, 1, 2, 3, 4] };
  const fast = indexedMachines(4, [])(e);
  assert(fast);
  const slow = machineRule(e.machine, 4, e.cells);
  for (let k = 0; k < 4 ** 5; k++) {
    const board = Uint16Array.from({ length: 5 }, (_, i) => 1 << ((k >> (2 * i)) & 3));
    assert.equal(fast.filter(board.slice()), slow.filter(board));
  }
  const bad = structuredClone(e);
  bad.machine.transitions.pop();
  assert.equal(indexedMachines(4, [])(bad), undefined);
});

test("a Rellik cage can span the grid and two outside digits", () => {
  const p = done();
  p.elements = [{ kind: "rellik", cells: [0, 16, 17], value: 6 }];
  const q = namedDigits(p, [group("outside", 2)]);
  // With 1, the pair 2,4 makes 6 and the pair 2,3 makes 1+2+3.
  const answers = new Engine(q).search(10, 10);
  assert.deepEqual(answers.samples.map((s) => s.slice(16)).sort(), [
    [3, 4],
    [4, 3],
  ]);
  assert.equal(new Engine(q, undefined, ["grid"]).search(10).count, 1);
});
