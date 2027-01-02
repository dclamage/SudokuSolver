import test from "node:test";
import assert from "node:assert/strict";
import { choiceCounts } from "../dist/choice-counts.js";
import { ruleGroup, blank, range } from "../dist/model.js";
import { bit, compileElement, distinct } from "../dist/rules.js";
import { generateMachine } from "../dist/formula.js";
import { Engine } from "../dist/engine.js";

function frequency(n, cells, d, count) {
  return {
    kind: "machine",
    cells,
    machine: generateMachine(
      {
        start: "0",
        next: `d!=${d}?s:s==${count}?-1:s+1`,
        accept: `s==${count}`,
      },
      n,
    ),
  };
}
const marker = (i, ...numbers) => ({ kind: "values", cells: [i], numbers });
function choice(n, alternatives) {
  const e = ruleGroup(
    "any",
    alternatives.map((a) => ruleGroup("all", a)),
  );
  const rules = compileElement(blank(n), e);
  assert.equal(rules.length, 1);
  return rules[0];
}
test("Selector-controlled count lists preserve every support under all partial domains", () => {
  const n = 4,
    cells = [0, 1, 2];
  const r = choice(n, [
    [marker(3, 1), frequency(n, cells, 1, 2), frequency(n, cells, 3, 1)],
    [frequency(n, cells, 2, 2), marker(3, 1, 3), frequency(n, cells, 1, 1)],
    [marker(3, 2), frequency(n, cells, 3, 3)],
  ]);
  const unit = distinct([0, 1], 4);
  const [fast] = choiceCounts(n, [r, unit]);
  assert.notEqual(fast, r);
  const answers = [];
  for (let i = 0; i < 256; i++) {
    const board = Uint16Array.from(range(4), (j) => 1 << ((i >> (2 * j)) & 3));
    if (r.filter(board.slice()) && unit.filter(board.slice())) answers.push(board);
    assert.equal(fast.filter(board.slice()), r.filter(board.slice()) && unit.filter(board.slice()));
  }
  assert.ok(answers.length > 0);
  const masks = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
  for (const a of masks)
    for (const b of masks)
      for (const c of masks)
        for (const d of masks) {
          const board = Uint16Array.of(a, b, c, d);
          const allowed = answers.filter((s) => s.every((m, i) => m & board[i]));
          const valid = fast.filter(board);
          if (allowed.length) assert.ok(valid);
          for (const s of allowed) assert(s.every((m, i) => m & board[i]));
        }
});
test("Wide count lists rule out selectors by house capacity without generating arrangements", () => {
  const n = 16,
    cells = range(16);
  const r = choice(n, [
    [marker(16, 1), frequency(n, cells, 16, 16)],
    [marker(16, 2), ...range(4).map((i) => frequency(n, cells, i + 1, 4))],
    [marker(16, 3), frequency(n, cells, 1, 5), frequency(n, cells, 2, 11)],
  ]);
  const filters = [r, ...range(4).map((i) => distinct(cells.slice(4 * i, 4 * i + 4), n))];
  const domains = new Uint16Array(17).fill(65535);
  const engine = new Engine({ uniformDigits: true, symbols: n, filters, domains });
  const b = engine.root.slice();
  assert.ok(engine.propagate(b));
  assert.equal(b[16], bit(2));
  assert(b.subarray(0, 16).every((m) => m === 15));
  assert.equal(engine.boundedSearch(2, 1, 100)?.capped, true);
  const [withoutHouses] = choiceCounts(n, [r]);
  domains[16] = 1;
  assert(withoutHouses.filter(domains));
  assert(domains.subarray(0, 16).every((m) => m === bit(16)));
});
test("Incomplete counts, different selectors and position scopes retain ordinary branch evaluation", () => {
  const a = frequency(4, [0, 1], 1, 2);
  for (const row of [
    [marker(3, 2), frequency(4, [0, 1], 2, 1)],
    [marker(4, 1), a],
    [marker(3, 2), frequency(4, [1, 0], 2, 2)],
    [marker(3, 2), frequency(4, [0, 1], 2, 1), frequency(4, [0, 1], 2, 1)],
    [a],
  ]) {
    const r = choice(4, [[marker(3, 1), a], row]);
    assert.equal(choiceCounts(4, [r])[0], r);
  }
});

test("a disjunction of totals and frequencies keeps every witness on partial domains", () => {
  const cells = [0, 1, 2], reversed = [2, 1, 0];
  const total = (value) => ({ kind: "sum", cells, value });
  const generic = choice(4, [
    [total(6), frequency(4, reversed, 2, 1)],
    [frequency(4, cells, 3, 2), total(8)],
    [total(6), frequency(4, cells, 1, 2)],
    [total(8), frequency(4, cells, 4, 0)],
  ]);
  for (const units of [[], [distinct([0, 1], 4)], [distinct(cells, 4)]]) {
    const [fast] = choiceCounts(4, [generic, ...units]);
    assert.notEqual(fast, generic);
    const answers = [];
    for (let k = 0; k < 64; k++) {
      const ds = cells.map((j) => 1 + ((k >> (2 * j)) & 3));
      const sum = ds[0] + ds[1] + ds[2];
      const times = (d) => ds.filter((v) => v === d).length;
      const valid =
        (sum === 6 && (times(2) === 1 || times(1) === 2)) ||
        (sum === 8 && (times(3) === 2 || !times(4)));
      const board = Uint16Array.from(ds, bit);
      if (!units.every((unit) => unit.filter(board.slice()))) continue;
      assert.equal(fast.filter(board.slice()), valid, ds.join());
      assert.equal(generic.filter(board.slice()), valid, ds.join());
      if (valid) answers.push(board);
    }
    assert.ok(answers.length);
    for (let a = 1; a < 16; a++) for (let b = 1; b < 16; b++) for (let c = 1; c < 16; c++) {
      const input = Uint16Array.of(a, b, c), output = input.slice();
      const ok = fast.filter(output);
      for (const solution of answers) {
        if (!solution.every((mask, i) => mask & input[i])) continue;
        assert.ok(ok && solution.every((mask, i) => mask & output[i]), [a, b, c, solution].join());
      }
    }
  }
});

test("frequency sums require matching scopes, simple sums and verified single-digit machines", () => {
  const n = 4, cells = [0, 1, 2];
  const sum = { kind: "sum", cells, value: 6 };
  const count = frequency(n, cells, 2, 1);
  const ordered = generateMachine({ start: "0", next: "d", accept: "s==1" }, n);
  for (const other of [
    [{ ...sum, cells: [0, 1, 1] }, count],
    [sum, { ...count, cells: [0, 2, 3] }],
    [sum, { ...count, machine: ordered }],
    [sum, count, marker(0, 1)],
    [{ ...sum, kind: "killer" }, count],
  ]) {
    const generic = choice(n, [[sum, count], other]);
    assert.equal(choiceCounts(n, [generic])[0], generic);
  }
  const wide = range(6), branch = (d) => [{ kind: "sum", cells: wide, value: 24 }, frequency(9, wide, d, 2)];
  const generic = choice(9, [branch(2), branch(7)]);
  assert.equal(choiceCounts(9, [generic])[0], generic);
  assert.notEqual(choiceCounts(9, [generic, distinct(wide, 9)])[0], generic);
});
