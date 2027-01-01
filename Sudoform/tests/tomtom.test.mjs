import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { blank, validate, range } from "../dist/model.js";
import { compileElement, bit } from "../dist/rules.js";
import { scene, scl } from "../dist/scene.js";
import { board } from "../dist/board.js";

const cage = (cells, value, operation) => ({ kind: "tomtom", cells, value, operation });
function arithmetic(digits) {
  const [first, ...others] = [...digits].sort((a, b) => b - a);
  return {
    "+": others.reduce((a, b) => a + b, first),
    "-": others.reduce((a, b) => a - b, first),
    "*": others.reduce((a, b) => a * b, first),
    "/": others.reduce((a, b) => a / b, first),
  };
}
function accepts(e, values) {
  const results = arithmetic(values);
  return (e.operation ? [results[e.operation]] : Object.values(results)).some(
    (t) => Math.abs(t - e.value) < 1e-10,
  );
}
test("TomTom ordered supports match exhaustive digit lists for every operation, signed results and repeats", () => {
  const p = blank(4);
  for (const length of [1, 2, 3, 4, 5]) {
    const cells = range(length);
    const tuples = range(4 ** length).map((code) => cells.map((i) => 1 + ((code >> (2 * i)) & 3)));
    for (const op of [undefined, "+", "-", "*", "/"])
      for (const value of [-3, 0, 1, 2, 3, 4, 6, 8, 12, 64, 256]) {
        const e = cage(cells, value, op);
        const rule = compileElement(p, e)[0];
        const valid = tuples.filter((t) => accepts(e, t));
        for (const mask of [15, 7, 6, 9]) {
          const b = Uint16Array.from(cells, (i) => (i % 2 ? 15 : mask));
          const expected = b.slice().fill(0);
          for (const t of valid)
            if (t.every((d, i) => b[i] & bit(d))) t.forEach((d, i) => (expected[i] |= bit(d)));
          assert.equal(rule.filter(b), !!expected[0], JSON.stringify(e));
          if (expected[0]) assert.deepEqual(b, expected);
        }
      }
  }
});
test("Hidden operators never multiply solutions and cages honor only applicable houses", () => {
  const p = blank(4);
  p.houses = { rows: false, columns: false, regions: false };
  p.givens.fill(1);
  p.givens[1] = p.givens[5] = 2;
  p.elements = [cage([1, 5], 4), cage([0, 3, 2], 1)];
  assert.equal(new Engine(validate(p)).search().count, 1);
  p.givens[5] = 0;
  const result = new Engine(p).trueCandidates(2);
  assert.equal(result.masks[5], bit(2));
  assert.equal(result.frequency[5 * 16 + 1], 1);
  p.houses.columns = true;
  assert.equal(compileElement(p, p.elements[0], true)[0].filter(new Uint16Array(16).fill(2)), false);
});
test("Long cages retain every supported value and reject incorrect final arithmetic", () => {
  const p = blank(9);
  const cells = range(11);
  const digits = [5, 2, 9, 4, 1, 1, 2, 1, 1, 4, 2];
  const values = arithmetic(digits);
  for (const op of [undefined, "+", "-", "*", "/"]) {
    const target = op === "/" ? 1 : values[op ?? "+"];
    const e = cage(cells, target, op);
    const rule = compileElement(p, e)[0];
    const expected = new Uint16Array(11);
    for (const code of range(512)) {
      const trial = digits.map((d, i) => (i < 9 && (code >> i) & 1 ? 1 : d));
      const b = Uint16Array.from(trial, bit);
      const valid = accepts(e, trial);
      assert.equal(rule.filter(b), valid);
      if (valid) for (const i of cells) expected[i] |= b[i];
    }
    const b = Uint16Array.from(digits, (d) => bit(d) | 1);
    if (expected[0]) {
      assert.ok(rule.filter(b));
      assert.ok(b.every((m, i) => (m & expected[i]) === expected[i]));
    }
  }
  const e = cage(cells, 9 ** 11, "*");
  p.elements = [e];
  assert.equal(compileElement(validate(p), e)[0].filter(new Uint16Array(11).fill(bit(9))), true);
});
test("Arithmetic cages validate and export as labels without extra sum or all-different rules", () => {
  const p = blank(4);
  for (const op of ["+", "-", "*", "/", undefined]) {
    const e = cage([0, 1, 5], 3, op);
    p.elements = [e];
    const { cages } = scene(4, [e]);
    assert.equal(cages[0].unique, false);
    assert.equal(cages[0].sum, undefined);
    assert.equal(cages[0].value, "3" + ({ "+": "+", "-": "−", "*": "×", "/": "÷" }[op] ?? ""));
    assert.ok(board(p, { selected: [], hidden: new Set() }).includes(cages[0].value));
    assert.ok(scl(validate(p)));
  }
  for (const e of [
    cage([1], 1, "^"),
    cage([], 3),
    cage([2], NaN),
    cage([2], 1.5),
    cage([0], 2 ** 54),
    { kind: "sum", cells: [1], value: 2, operation: "+" },
  ]) {
    p.elements = [e];
    assert.throws(() => validate(p));
  }
});
