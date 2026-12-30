import test from "node:test";
import assert from "node:assert/strict";
import { buildMachine, ruleText } from "../dist/blocks.js";
import { compileMachine, readSequence, testMachine } from "../dist/machine.js";
import { blank, validate } from "../dist/model.js";
import { Engine } from "../dist/engine.js";

const pairs = {
  scope: "pairs",
  join: "any",
  amount: "exact",
  count: 2,
  tests: [
    { measure: "sum", comparison: "eq", value: 10 },
    { measure: "gap", comparison: "ge", value: 5 },
  ],
};

test("overlapping pair tests count once and one-cell replacements consider the whole line", () => {
  const machine = compileMachine(buildMachine(pairs, 9), 9);
  const run = (s) => testMachine(machine, readSequence(s, 9));
  assert.equal(run("18253").accepted, true);
  assert.equal(run("8253").accepted, false);
  assert.equal(run("18?53").support[2], 0b10111);
  assert.match(ruleText(pairs), /Exactly 2 adjacent pairs must match/);
  assert.match(ruleText({ ...pairs, amount: "none" }), /No adjacent pair may match/);
});

test("generated machines agree with direct enumeration on every four-symbol sequence", () => {
  for (const scope of ["pairs", "digits"])
    for (const join of ["all", "any"])
      for (const amount of ["all", "none", "min", "max", "exact"]) {
        const tests =
          scope === "pairs"
            ? [
                { measure: "rise", comparison: "ge", value: 1 },
                { measure: "product", comparison: "le", value: 6 },
              ]
            : [
                { measure: "digit", comparison: "ne", value: 1 },
                { measure: "parity", comparison: "eq", value: 0 },
              ];
        const machine = compileMachine(buildMachine({ scope, join, tests, amount, count: 2 }, 4), 4);
        for (let k = 0; k < 256; k++) {
          const seq = Array.from({ length: 4 }, (_, i) => 1 + ((k >> (i * 2)) & 3));
          const items = scope === "pairs" ? seq.slice(1) : seq;
          const hits = items.filter((b, i) => {
            const x = scope === "pairs" ? b > seq[i] : b !== 1;
            const y = scope === "pairs" ? b * seq[i] <= 6 : b % 2 === 0;
            return join === "any" ? x || y : x && y;
          }).length;
          const expected = {
            all: hits === items.length,
            none: hits === 0,
            min: hits >= 2,
            max: hits <= 2,
            exact: hits === 2,
          };
          assert.equal(
            testMachine(
              machine,
              seq.map((d) => 1 << (d - 1)),
            ).accepted,
            expected[amount],
            [seq, scope, join, amount].join(" "),
          );
        }
      }
});

test("a generated line is a portable, solver-enforced constraint", () => {
  const rule = { ...pairs, tests: [{ measure: "first", comparison: "le", value: 2 }] };
  const p = blank(4);
  const solutions = new Engine(p).search(300, 300).samples;
  const expected = solutions.filter((s) => s[0] <= 2 && s[1] <= 2);
  assert.ok(expected.length > 0 && expected.length < solutions.length);
  p.elements.push({
    kind: "machine",
    label: "Low start",
    description: ruleText(rule),
    cells: [0, 1, 2],
    machine: buildMachine(rule, 4),
  });
  assert.equal(new Engine(validate(JSON.parse(JSON.stringify(p)))).search(300).count, expected.length);
  const big = compileMachine(buildMachine({ ...pairs, amount: "min", count: 0 }, 16), 16);
  assert.equal(testMachine(big, readSequence("AGF", 16)).accepted, true);
});

test("invalid or oversized programs surface an error before conversion", () => {
  assert.throws(() => buildMachine({ ...pairs, count: -1 }, 9), /count/);
  assert.throws(() => buildMachine({ ...pairs, count: 20 }, 9), /128/);
  assert.throws(() => buildMachine({ ...pairs, count: 17 }, 4), /longest/);
  assert.throws(() => buildMachine({ ...pairs, tests: [] }, 9), /test/);
  assert.throws(
    () =>
      buildMachine({ ...pairs, amount: "all", tests: [{ measure: "sum", comparison: "eq", value: 19 }] }, 9),
    /No line/,
  );
  assert.throws(
    () =>
      buildMachine(
        { ...pairs, scope: "digits", count: 1, tests: [{ measure: "digit", comparison: "ge", value: 1 }] },
        9,
      ),
    /No line/,
  );
});

test("nested groups count true branches once with all threshold comparisons", () => {
  const leaf = (measure, value) => ({ measure, comparison: "eq", value });
  const tests = [
    { join: "any", tests: [leaf("sum", 5), leaf("gap", 1)] },
    { join: "all", tests: [{ join: "none", tests: [leaf("first", 4)] }, leaf("second", 3)] },
    { join: "one", tests: [leaf("first", 2), leaf("second", 3)] },
  ];
  for (const [operator, compare] of Object.entries({
    eq: (n) => n === 1,
    ne: (n) => n !== 1,
    lt: (n) => n < 1,
    le: (n) => n <= 1,
    ge: (n) => n >= 1,
    gt: (n) => n > 1,
  })) {
    const rule = { ...pairs, amount: "all", join: "count", threshold: 1, operator, tests };
    const machine = compileMachine(buildMachine(rule, 4), 4);
    for (let a = 1; a <= 4; a++)
      for (let b = 1; b <= 4; b++) {
        const hits = [
          a + b === 5 || Math.abs(a - b) === 1,
          a !== 4 && b === 3,
          (a === 2) !== (b === 3),
        ].filter(Boolean).length;
        assert.equal(
          testMachine(machine, readSequence("" + a + b, 4)).accepted,
          compare(hits),
          [operator, a, b].join(" "),
        );
      }
  }
  assert.throws(() => buildMachine({ ...pairs, tests: [{ join: "all", tests: [] }] }, 9), /test/);
  assert.throws(() => buildMachine({ ...pairs, join: "count", threshold: -1 }, 9), /count/);
});
