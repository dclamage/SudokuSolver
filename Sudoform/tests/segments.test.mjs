import test from "node:test";
import assert from "node:assert/strict";
import {
  diagnostics,
  compileMachine,
  readSequence,
  separator,
  testMachine,
  machineRule,
  maxVisits,
} from "../dist/machine.js";
import { buildMachine } from "../dist/blocks.js";
import { generateMachine } from "../dist/formula.js";
import { blank, validate } from "../dist/model.js";
import { bit } from "../dist/rules.js";
import { parseLine, marked, splitAt, regionCuts, toggleCut } from "../dist/segments.js";
import { Engine } from "../dist/engine.js";
import { impact } from "../dist/impact.js";
import { scl } from "../dist/scene.js";
import { startLogic, movesFor } from "../dist/logic.js";

const oneOdd = buildMachine(
  {
    scope: "digits",
    amount: "exact",
    count: 1,
    join: "all",
    tests: [{ measure: "parity", comparison: "eq", value: 1 }],
  },
  4,
  true,
);
const alternating = generateMachine(
  { start: "1", next: "d == 0 ? 1 - s : (d % 2 == s ? s : -1)", accept: "1" },
  4,
  "symbol",
);
const machineLine = (machine, cells, cuts) => ({
  kind: "machine",
  label: "Test",
  description: "Follow the marked segments.",
  machine,
  cells,
  cuts,
});

test("cuts are offsets along the ordered line and can be seeded from region crossings", () => {
  const cells = [0, 1, 2, 6, 5, 9];
  assert.deepEqual(regionCuts(cells, blank(4).regions), [2, 4, 5]);
  assert.deepEqual(splitAt(cells, [1, 3]), [[0], [1, 2], [6, 5, 9]]);
  assert.deepEqual(parseLine(" 1 | 2,3 | a? "), { cells: "123A?", text: "1|23|A?", cuts: [1, 3] });
  assert.equal(marked("123A?", [1, 3]), "1|23|A?");
  assert.deepEqual(toggleCut([1, 3], 2), [1, 2, 3]);
  assert.deepEqual(toggleCut([1, 2, 3], 2), [1, 3]);
  for (const bad of ["1||2", "|12", "12|", "1| |2", "1|0"]) assert.throws(() => readSequence(bad, 4, true));
  assert.throws(() => readSequence("1|2", 4));
  assert.throws(() => readSequence("1".repeat(maxVisits + 1), 4, true));
  assert.equal(readSequence("1|".repeat(maxVisits - 1) + "1", 4, true).length, 2 * maxVisits - 1);
  assert.equal(readSequence("1|".repeat(15) + "1", 4, true).length, 31);
});

test("only explicit dot transitions consume separators, even with all 16 digits enabled", () => {
  const machine = {
    boundary: "symbol",
    states: [{ name: "Start", start: true, accept: true }],
    transitions: [{ from: 0, to: 0, on: "*" }],
    examples: [],
  };
  const stream = readSequence("G|?", 16, true);
  assert.deepEqual(stream, [32768, separator, 65535]);
  for (const on of ["*", "!1", "even", "1-G"]) {
    machine.transitions[0].on = on;
    const a = compileMachine(machine, 16);
    assert.equal(testMachine(a, stream).accepted, false);
    assert.equal(testMachine(a, readSequence("GG", 16)).accepted, true);
  }
  machine.transitions.push({ from: 0, to: 0, on: "|" });
  assert.deepEqual(testMachine(compileMachine(machine, 16), stream).support, [32768, 0, 65535]);
  assert.throws(() => compileMachine({ ...machine, boundary: "restart" }, 16));
  assert.throws(() => compileMachine({ ...machine, boundary: "other" }, 16));
});

test("visual pair rules do not compare across dots, including single-cell segments", () => {
  const machine = buildMachine(
    {
      scope: "pairs",
      join: "all",
      amount: "all",
      count: 1,
      tests: [{ measure: "rise", comparison: "ge", value: 1 }],
    },
    4,
    true,
  );
  const check = (s) => testMachine(compileMachine(machine, 4), readSequence(s, 4, true));
  assert.equal(check("12|1|23").accepted, true);
  assert.equal(check("12|1|32").accepted, false);
  assert.equal(check("12123").accepted, false);
  assert.deepEqual(check("1?|?3").support, [1, 14, 0, 3, 4]);
  assert.deepEqual(testMachine(compileMachine(oneOdd, 4), readSequence("24|1", 4, true)).steps.at(-1), []);
});

test("all segmentations of four cells agree with direct enumeration, grid filtering and wildcard traces", () => {
  const values = Array.from({ length: 256 }, (_, k) => [0, 2, 4, 6].map((shift) => 1 + ((k >> shift) & 3)));
  for (const machine of [oneOdd, alternating]) {
    const compiled = compileMachine(machine, 4);
    for (let k = 0; k < 8; k++) {
      const cuts = [1, 2, 3].filter((i) => k & (1 << (i - 1)));
      const matches = values.filter((row) => {
        let segment = 0,
          odd = 0;
        for (let i = 0; i < row.length; i++) {
          if (cuts.includes(i)) {
            if (machine === oneOdd && odd !== 1) return false;
            odd = 0;
            segment++;
          }
          if (machine === alternating && row[i] % 2 === segment % 2) return false;
          odd += row[i] % 2;
        }
        return machine !== oneOdd || odd === 1;
      });
      const rule = machineRule(machine, 4, [2, 4, 1, 7], cuts);
      assert.deepEqual(rule.cells, [2, 4, 1, 7]);
      for (const row of values) {
        const board = new Uint16Array(8).fill(15);
        row.forEach((v, i) => (board[rule.cells[i]] = bit(v)));
        assert.equal(rule.filter(board), matches.includes(row));
        assert.equal(
          testMachine(compiled, readSequence(marked(row.join(""), cuts), 4, true)).accepted,
          matches.includes(row),
        );
      }
      for (const given of ["????", "1??2", "?2?3", "4???"]) {
        const possible = matches.filter((row) =>
          row.every((v, i) => given[i] === "?" || v === Number(given[i])),
        );
        const result = testMachine(compiled, readSequence(marked(given, cuts), 4, true));
        assert.equal(result.accepted, possible.length > 0);
        if (result.accepted) {
          const expected = Array.from(given, (_, i) => possible.reduce((mask, row) => mask | bit(row[i]), 0));
          assert.deepEqual(result.support.filter(Boolean), expected);
        }
      }
    }
  }
});

test("placed machines, exported dots, counts and analysis agree on segment boundaries", () => {
  const p = blank(4);
  const all = new Engine(p).search(300, 300).samples;
  for (const machine of [oneOdd, alternating]) {
    const line = machineLine(machine, [0, 1, 5], [2]);
    const q = validate(JSON.parse(JSON.stringify({ ...p, elements: [line] })));
    const expected = all.filter((row) =>
      machine === oneOdd
        ? (row[0] % 2) + (row[1] % 2) === 1 && row[5] % 2
        : row[0] % 2 && row[1] % 2 && !(row[5] % 2),
    );
    assert.ok(expected.length && expected.length < all.length);
    assert.equal(new Engine(q).search(300).count, expected.length);
    assert.ok(movesFor(q, startLogic(q)).some((move) => move.title === "Test"));
    const pad = scl(q);
    assert.deepEqual(
      pad.overlays.map((shape) => shape.center),
      [[1, 1.5]],
    );
    assert.match(pad.metadata.rules, machine === oneOdd ? /separately/ : /segment break/);
  }
  const sum = { kind: "segmentSum", cells: [0, 1, 2, 3], cuts: [1, 3], color: "#314159" };
  const exported = scl({ ...p, elements: [sum] });
  assert.deepEqual(
    exported.overlays.map((s) => s.center),
    [
      [0.5, 1],
      [0.5, 3],
    ],
  );
  assert.equal(exported.overlays[0].backgroundColor, sum.color);
  assert.match(exported.metadata.rules, /equal sums/);
  const report = impact(p, { kind: "segmentSum", cells: [], cuts: [1] }, 3, false);
  const count = report.placements.find((x) => x.cells.join() === "0,1,2").count;
  assert.equal(count, all.filter((row) => row[0] === row[1] + row[2]).length);
  assert.throws(() => impact(p, { ...sum, cuts: [3] }, 3, false));
});

test("reject empty segments and stray dot data before solving", () => {
  for (const cuts of [undefined, [], [0], [3], [2, 2], [2, 1], [1.5], "1", [null]]) {
    assert.throws(() =>
      validate({ ...blank(4), elements: [{ kind: "segmentSum", cells: [0, 1, 2], cuts }] }),
    );
  }
  assert.throws(() =>
    validate({ ...blank(4), elements: [{ kind: "regionSum", cells: [0, 1, 2], cuts: [1] }] }),
  );
  assert.throws(() =>
    validate({ ...blank(4), elements: [machineLine({ ...oneOdd, boundary: undefined }, [0, 1, 2], [1])] }),
  );
  assert.throws(() => validate({ ...blank(4), elements: [machineLine(alternating, [0, 1, 2], [3])] }));
});
test("machine diagnostics rule out leading, trailing and consecutive dot transitions", () => {
  for (const sequence of ["|", "|1", "1|", "1||2", "1|2|3", "1|2", "12"]) {
    const states = Array.from({ length: sequence.length + 1 }, (_, i) => ({
      name: String(i),
      start: i === 0,
      accept: i === sequence.length,
    }));
    const transitions = Array.from(sequence, (on, from) => ({ from, on, to: from + 1 }));
    const a = compileMachine({ boundary: "symbol", states, transitions, examples: [] }, 4);
    assert.equal(diagnostics(a).possible, /^\d+(\|\d+)*$/.test(sequence), sequence);
  }
});
