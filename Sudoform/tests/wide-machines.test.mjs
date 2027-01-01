import assert from "node:assert/strict";
import test from "node:test";
import { generateMachine } from "../dist/formula.js";
import { compileMachine, machineRule, separator, testMachine, visitOrder } from "../dist/machine.js";
import { machineLayers } from "../dist/machine-layers.js";
import { houseEdges } from "../dist/machine-houses.js";
import { prepareHouseMachines } from "../dist/house-machines.js";
import { deterministicTable } from "../dist/deterministic.js";
import { bit, compile } from "../dist/rules.js";
import { Engine } from "../dist/engine.js";
import { blank, validate, range } from "../dist/model.js";
import { emptySegments } from "./iss/empty-segments.mjs";
import { statePage, acceptedTrace } from "../dist/state-page.js";

const formula = { start: "0", next: "(s*10+d)%257", accept: "s%3==1" };
const machine = generateMachine(formula, 4, "symbol");
const line = (cells, cuts) => ({
  kind: "machine",
  cells,
  cuts,
  label: "Program",
  description: "Read the digits in order.",
  machine,
});
const grids = new Engine(blank(4)).search(300, 300).samples;
function passes(values, cuts = []) {
  let s = 0;
  for (let i = 0; i < values.length; i++) {
    if (cuts.includes(i)) s = (s * 10) % 257;
    s = (s * 10 + values[i]) % 257;
  }
  return s % 3 === 1;
}
test("generated tables keep large state indices separate from the byte-sized specializations", () => {
  assert.equal(machine.states.length, 257);
  const a = compileMachine(machine, 4);
  assert.ok(a.to.includes(256));
  assert.equal(deterministicTable(a, 4), undefined);
  const view = machineLayers(a, [0, 1, 2, -1, 3]);
  assert.ok(view.machine.count < 257);
  assert.equal(view.edges.length, 5);
  assert.throws(() => compileMachine({ ...machine, wide: false }, 4), /128/);
  assert.throws(() => compileMachine({ ...machine, states: Array(4097) }, 4), /4096/);
  assert.throws(() => compileMachine({ ...machine, transitions: Array(65537) }, 4), /65,536/);
  assert.throws(() => generateMachine({ ...formula, next: "s+1" }, 4), /4,096/);
  const first = statePage(machine, 0, 0);
  assert.equal(first.match(/data-option=/g).length, 257);
  assert.equal(first.match(/data-destination=/g).length, 5);
  assert.equal(first.includes("<select"), false);
});

test("projected machines agree with digit arithmetic on every order-four answer and candidate", () => {
  for (const e of [line([0, 1, 2, 3, 7, 6, 5, 4]), line([0, 1, 2, 0], [2]), line([0, 1, 0, 1, 2], [1, 3])]) {
    const p = validate({ ...blank(4), elements: [e] });
    const expected = grids.filter((a) =>
      passes(
        e.cells.map((i) => a[i]),
        e.cuts,
      ),
    );
    assert.ok(expected.length > 0 && expected.length < grids.length);
    const engine = new Engine(p);
    assert.deepEqual(new Set(engine.search(300, 300).samples.map(String)), new Set(expected.map(String)));
    for (const cap of [1, 8, 255]) {
      const tc = engine.trueCandidates(cap);
      for (let i = 0; i < 16; i++)
        for (let d = 1; d <= 4; d++)
          assert.equal(
            tc.frequency[i * 16 + d - 1],
            Math.min(cap, expected.filter((a) => a[i] === d).length),
          );
    }
    const rules = compile(p);
    if (e.cells.length === 8) {
      const projected = houseEdges(
        4,
        e,
        rules.filter((r) => r.distinct),
      );
      for (const row of grids)
        assert.equal(projected.filter(Uint16Array.from(row, bit)), passes(e.cells.map((i) => row[i])));
    }
    prepareHouseMachines(4, rules);
    const test = rules.at(-1);
    for (let i = 0; i < 80; i++) assert.ok(test.filter(new Uint16Array(16).fill(15)));
    for (const row of grids)
      assert.equal(
        test.filter(Uint16Array.from(row, bit)),
        passes(
          e.cells.map((i) => row[i]),
          e.cuts,
        ),
      );
  }
});

test("reusing live states after narrowing, contradiction and restoration preserves exact support", () => {
  const valid = [];
  for (let i = 0; i < 256; i++) {
    const word = range(4).map((j) => 1 + ((i >> (2 * j)) & 3));
    if (passes(word, [2])) valid.push(word.map(bit));
  }
  const rule = machineRule(machine, 4, [0, 1, 2, 3], [2]);
  const input = new Uint16Array(4),
    expected = input.slice();
  for (let code = 0; code < 15 ** 4; code++) {
    for (let j = 0, v = code; j < 4; j++, v = Math.floor(v / 15)) input[j] = 1 + (v % 15);
    expected.fill(0);
    for (const word of valid)
      if (word.every((m, j) => m & input[j])) for (let j = 0; j < 4; j++) expected[j] |= word[j];
    assert.equal(rule.filter(input), !!expected[0]);
    if (expected[0]) {
      assert.deepEqual(input, expected);
      assert.ok(rule.filter(input));
    }
  }
});

test("an extended nondeterministic program distinguishes the high digit, dots and repeated blanks", () => {
  const states = range(514).map((i) => ({ name: String(i), start: i === 0 || i === 512, accept: i === 513 }));
  const machine = {
    wide: true,
    boundary: "symbol",
    states,
    examples: [],
    transitions: [
      { from: 0, on: "G", to: 255 },
      { from: 512, on: "G", to: 256 },
      { from: 512, on: "1", to: 256 },
      { from: 255, on: "|", to: 511 },
      { from: 256, on: "|", to: 511 },
      { from: 511, on: "G", to: 513 },
      { from: 511, on: "2", to: 513 },
    ],
  };
  const a = compileMachine(machine, 16),
    word = [65535, separator, 65535];
  assert.deepEqual(testMachine(a, word).support, [32769, 0, 32770]);
  assert.deepEqual(testMachine(a, word, visitOrder([0, 0])).support, [32768, 0, 32768]);
  assert.equal(testMachine(a, [1, 32768]).accepted, false);
  assert.equal(testMachine(a, [1, separator, 2]).accepted, true);
  assert.equal(testMachine(a, []).accepted, false);
});

test("empty upstream segments consume each separator without inventing puzzle cells", () => {
  const symbols = ["|", "1", "|", "|", "3", "|"];
  const machine = {
    states: range(7).map((i) => ({ name: String(i), start: i === 0, accept: i === 6 })),
    transitions: symbols.map((on, i) => ({ from: i, to: i + 1, on })),
    examples: [],
    boundary: "symbol",
  };
  const result = emptySegments(machine, [0, 1, 0, 1, 0]);
  assert.deepEqual(result.cuts, [1]);
  const a = compileMachine(result.machine, 4);
  assert.deepEqual(testMachine(a, [15, separator, 15]).support, [1, 0, 4]);
  assert.equal(emptySegments(machine, [0, 1, 1, 0]), false);
  assert.equal(emptySegments(machine, [0, 0]), false);
  const single = emptySegments(
    { ...machine, states: machine.states.map((s, i) => ({ ...s, accept: i === 1 })) },
    [0, 0],
  );
  assert.equal(single, true);
});

test("step inspection follows viable transitions and keeps rejected prefixes for diagnosis", () => {
  const a = compileMachine(
    {
      states: range(4).map((i) => ({ name: String(i), start: i === 0, accept: i === 3 })),
      transitions: [
        { from: 0, to: 1, on: "*" },
        { from: 0, to: 2, on: "1" },
        { from: 1, to: 2, on: "*" },
        { from: 2, to: 3, on: "3" },
      ],
      examples: [],
      boundary: "restart",
    },
    4,
  );
  const trace = (word) => acceptedTrace(a, word, testMachine(a, word));
  assert.deepEqual(trace([15, 15]), [[0], [2], [3]]);
  assert.deepEqual(trace([1, 15, separator, 15, 4]), [[0], [2], [3], [0], [2], [3]]);
  assert.deepEqual(trace([2, 1, 2]), [[0], [1], [2], []]);
  const table = generateMachine({ start: "0", next: "(s*10+d)%137", accept: "s==0" }, 9);
  const generated = compileMachine(table, 9);
  const inputs = [1, 4, 511];
  const steps = acceptedTrace(generated, inputs, testMachine(generated, inputs));
  assert.deepEqual(
    steps.map((ids) => ids.map((i) => table.states[i].name)),
    [["0"], ["1"], ["13"], ["0"]],
  );
});

test("manual-size layered tables preserve all supported words on both sides of 32 states", () => {
  for (const modulus of [31, 33, 83, 127]) {
    const spec = generateMachine({ ...formula, next: "(s*10+d)%" + modulus }, 4, "symbol");
    assert.equal(spec.states.length, modulus);
    const rule = machineRule(spec, 4, [0, 1, 2, 3], [2]);
    const legal = [];
    for (let word = 0; word < 256; word++) {
      const [a, b, c, d] = range(4).map((i) => 1 + ((word >> (2 * i)) & 3));
      if (((10000 * a + 1000 * b + 10 * c + d) % modulus) % 3 === 1) legal.push([a, b, c, d].map(bit));
    }
    for (let k = 0; k < 400; k++) {
      const input = Uint16Array.from(range(4), (i) => 1 + ((k * (11 + i) + i * k * k + i) % 15));
      const expected = new Uint16Array(4);
      for (const word of legal)
        if (word.every((v, i) => input[i] & v)) word.forEach((v, i) => (expected[i] |= v));
      assert.equal(rule.filter(input), !!expected[0]);
      if (expected[0]) assert.deepEqual(input, expected);
    }
  }
});
