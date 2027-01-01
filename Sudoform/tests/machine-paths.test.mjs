import test from "node:test";
import assert from "node:assert/strict";
import { blank, range, ruleGroup, validate } from "../dist/model.js";
import { bit, compile } from "../dist/rules.js";
import { Engine } from "../dist/engine.js";
import {
  compileMachine,
  machineRule,
  machineRules,
  maxVisits,
  readSequence,
  testMachine,
  visitOrder,
} from "../dist/machine.js";
import { prepareHouseMachines } from "../dist/house-machines.js";
import { ForbiddenTuples } from "../dist/forbidden-tuples.js";
import { stampAt } from "../dist/library.js";
import { exteriorCell, spot } from "../dist/exterior.js";
import { scl } from "../dist/scene.js";

const all = new Engine(blank(4)).search(300, 300).samples;

function machine(count, transitions, accept, boundary) {
  return {
    boundary,
    states: range(count).map((i) => ({ name: String(i), start: i === 0, accept: accept.includes(i) })),
    transitions: transitions.map(([from, on, to]) => ({ from, on, to })),
    examples: [],
  };
}

const once = machine(
  2,
  [
    [0, "odd", 1],
    [0, "even", 0],
    [1, "even", 1],
  ],
  [1],
);
const line = (cells, machine = once, cuts) => ({
  kind: "machine",
  machine,
  cells,
  cuts,
  label: "One odd visit",
  description: "Read exactly one odd digit.",
});

function compare(elements, accepts) {
  const p = validate({ ...blank(4), elements });
  const expected = all.filter(accepts);
  const engine = new Engine(p);
  const answers = engine.search(300, 300);
  assert.deepEqual(answers.samples.map(String).sort(), expected.map(String).sort());
  assert.equal(answers.count, expected.length);
  if (!answers.count) return;
  for (const cap of [1, 8, 255]) {
    const tc = engine.trueCandidates(cap);
    for (let i = 0; i < 16; i++) {
      let mask = 0;
      for (let d = 1; d <= 4; d++) {
        const count = expected.filter((row) => row[i] === d).length;
        if (count) mask |= bit(d);
        assert.equal(tc.frequency[i * 16 + d - 1], Math.min(cap, count));
      }
      assert.equal(tc.masks[i], mask);
    }
  }
}

test("returning to the bulb shares one digit, including across choices and repeated tests", () => {
  const e = line([0, 1, 0]);
  const accepts = (s) => s[0] % 2 === 0 && s[1] % 2 === 1;
  compare([e], accepts);
  const other = { kind: "values", numbers: [1], cells: [6] };
  compare([ruleGroup("any", [e, other])], (s) => accepts(s) || s[6] === 1);
  const exact = ruleGroup("count", [e, other]);
  Object.assign(exact.group, { operator: "eq", threshold: 1 });
  compare([exact], (s) => accepts(s) !== (s[6] === 1));
  compare([line([2, 2])], () => false);
  compare([line([0, 1, 0, 1])], () => false);
  compare([line([0, 4, 5, 4, 0])], (s) => s[0] % 2 === 0 && s[4] % 2 === 0 && s[5] % 2 === 1);
});

test("the tester shares question marks, keeps free examples independent and never guesses on a budget", () => {
  const visits = visitOrder([7, 15, 7]);
  assert.deepEqual(visits, [0, 1, 0]);
  const a = compileMachine(once, 4);
  const check = (text, order = visits) => testMachine(a, readSequence(text, 4), order);
  assert.ok(testMachine(a, readSequence("122", 4)).accepted);
  assert.equal(check("122").accepted, false);
  assert.deepEqual(check("???").support, [10, 5, 10]);
  assert.deepEqual(check("??2").support, [2, 5, 2]);
  assert.deepEqual(check("?????", [0, 1, 2, 1, 0]).support, [10, 10, 5, 10, 10]);
  assert.equal(check("????", [0, 1, 1, 0]).accepted, false);
  assert.throws(() => check("??"));
  const lots = [...range(16), ...range(16)];
  assert.equal(check("?".repeat(lots.length), lots).accepted, undefined);
  const sample = { input: "???", accept: true, visits };
  compileMachine({ ...once, examples: [sample] }, 4);
  for (const v of [[0, 1], [0, 2, 1], [0, 0, 1], [-1, 1, 2], "012"])
    assert.throws(() => compileMachine({ ...once, examples: [{ ...sample, visits: v }] }, 4));
  const restart = compileMachine({ ...once, boundary: "restart" }, 4);
  assert.deepEqual(
    testMachine(restart, readSequence("??|?2", 4, true), [0, 1, 0, 3]).support,
    [5, 10, 0, 5, 2],
  );
});

test("return support across all pairs of masks survives failed calls, high states and digit 16", () => {
  for (const count of [2, 32, 33, 128]) {
    const t = count - 1;
    const m = machine(
      count,
      [
        [0, "odd", t],
        [0, "even", 0],
        [t, "even", t],
      ],
      [t],
    );
    const r = machineRule(m, 16, [3, 0, 3]);
    assert.deepEqual(r.cells, [3, 0]);
    const masks = [...range(16), 0xffff, 0x8000, 0x4000];
    for (const a of masks)
      for (const b of masks) {
        const board = Uint16Array.of(b, 11, 12, a);
        const ok = !!(a & 0xaaaa && b & 0x5555);
        assert.equal(r.filter(board), ok);
        if (ok) assert.deepEqual([...board], [b & 0x5555, 11, 12, a & 0xaaaa]);
      }
  }
});

test("a segment may reset to a different start with a different set of legal exits", () => {
  const m = machine(
    4,
    [
      [0, "even", 1],
      [1, "|", 2],
      [2, "odd", 3],
      [3, "even", 3],
    ],
    [3],
    "symbol",
  );
  const rules = machineRules(m, 4, [0, 1, 0], [1]);
  assert.deepEqual(
    rules.map((r) => r.cells),
    [[0], [1, 0]],
  );
  compare([line([0, 1, 0], m, [1])], (s) => !(s[0] % 2) && s[1] % 2 === 1);
  const other = structuredClone(m);
  other.transitions.push({ from: 1, on: "|", to: 3 });
  assert.equal(machineRules(other, 4, [0, 1, 0], [1]).length, 1);
  compare([line([0, 1, 0], other, [1])], (s) => !(s[0] % 2));
  compare(
    [line([0, 1, 0, 4], { ...once, boundary: "restart" }, [2])],
    (s) => (s[0] + s[1]) % 2 === 1 && (s[0] + s[4]) % 2 === 1,
  );
});

test("a twice-read house recognizes wraparound words without adding duplicate solutions", () => {
  const m = machine(
    3,
    [
      [0, "*", 0],
      [0, "1", 1],
      [1, "2", 2],
      [2, "*", 2],
    ],
    [2],
  );
  const e = line([...range(4), ...range(4)], m);
  const match = (row) => row[(row.slice(0, 4).indexOf(1) + 1) % 4] === 2;
  compare([e], match);
  const rules = compile({ ...blank(4), elements: [e] });
  let calls = 0;
  const original = rules.at(-1),
    run = original.filter;
  original.filter = (b) => {
    calls++;
    return run(b);
  };
  prepareHouseMachines(4, rules);
  const r = rules.at(-1);
  for (let j = 0; j < 600; j++) assert.ok(r.filter(new Uint16Array(4).fill(15)));
  assert.ok(calls && calls < 600);
  const accepted = all.filter(match);
  for (let code = 0; code < 15 ** 4; code += 7) {
    const b = Uint16Array.from(range(4), (j) => 1 + (Math.floor(code / 15 ** j) % 15));
    const keep = new Uint16Array(4);
    for (const row of accepted)
      if (b.every((m, j) => m & bit(row[j]))) for (let j = 0; j < 4; j++) keep[j] |= bit(row[j]);
    assert.equal(r.filter(b), !!keep[0]);
    if (keep[0]) assert.deepEqual(b, keep);
  }
});

test("independent negative segments reuse the tuple filter with the right endpoints", () => {
  const m = machine(
    4,
    range(4).flatMap((s) => range(4).map((d) => [s, String(d + 1), (s + d + 1) % 4])),
    [1, 2, 3],
    "symbol",
  );
  for (const from of [0, 1, 2]) m.transitions.push({ from, on: "|", to: 2 });
  const cells = [0, 1, 4, 4, 5, 6, 6, 9, 10];
  const parts = machineRules(m, 4, cells, [3, 6]);
  const tables = new ForbiddenTuples(4);
  for (const r of parts) {
    const fast = tables.rule(r);
    assert.ok(fast);
    for (const answer of all) {
      const board = Uint16Array.from(answer, bit);
      const copy = board.slice();
      assert.equal(fast.filter(board), r.filter(copy));
    }
  }
  const sum = (row, j) => row[cells[j]] + row[cells[j + 1]] + row[cells[j + 2]];
  compare(
    [line(cells, m, [3, 6])],
    (s) => sum(s, 0) % 4 !== 3 && (sum(s, 3) + 2) % 4 !== 3 && (sum(s, 6) + 2) % 4 !== 0,
  );
  const [repeated] = machineRules(m, 4, [0, 1, 0, 2, 3, 4], [3]);
  assert.equal(repeated.segment, undefined);
});

test("exceeding the path table budget retains the full language", () => {
  const p = blank(9);
  p.elements = [line([...range(9), 0], machine(1, [[0, "*", 0]], [0]))];
  const rules = compile(p);
  prepareHouseMachines(9, rules);
  const rule = rules.at(-1);
  for (let j = 0; j < 600; j++) assert.ok(rule.filter(new Uint16Array(9).fill(511)));
  assert.ok(rule.filter(Uint16Array.from(range(9), (i) => bit(9 - i))));
});

test("stamps and SudokuPad preserve order and distinguish two passes over one gap", () => {
  const e = line([0, 1, 0], { ...once, boundary: "restart" }, [2]);
  const moved = stampAt(e, 4, 5, 1);
  assert.deepEqual(moved.cells, [5, 9, 5]);
  const p = validate(JSON.parse(JSON.stringify({ ...blank(4), elements: [moved] })));
  const data = scl(p);
  assert.deepEqual(data.lines[0].wayPoints, [
    [1.5, 1.5],
    [2.5, 1.5],
    [1.5, 1.5],
  ]);
  assert.deepEqual(
    data.overlays.map((s) => s.center),
    [[2, 1.5]],
  );
  assert.match(data.metadata.rules, /r2c2 → r3c2 \| r2c2/);
  assert.throws(() => validate({ ...p, elements: [{ kind: "renban", cells: e.cells }] }));
  assert.throws(() => validate({ ...p, elements: [line([0, 1, 16, 0])] }));
  assert.throws(() => validate({ ...p, elements: [line(Array(maxVisits + 1).fill(1))] }));
  const wide = validate({ ...p, elements: [line([...Array(maxVisits - 1).fill(0), 1])] });
  assert.ok(new Engine(wide).search(1).count);
});

test("a playable outside digit can be revisited without creating another answer position", () => {
  const top = spot(4, -1, 0);
  const exterior = { cells: [exteriorCell(4, top, "free")], paths: [line([top, 0, top])] };
  const p = validate({ ...blank(4), exterior });
  const result = new Engine(p).search(600, 600);
  assert.equal(result.count, 288);
  assert.ok(result.samples.every((s) => s[0] % 2 === 1 && s[16] % 2 === 0));
  assert.throws(() => validate({ ...p, exterior: { ...exterior, paths: [line([top, 0, top + 1])] } }));
});

test("Long negative paths skip only provably independent open cells", () => {
  const cells = range(6);
  function residue(mod) {
    return machine(
      mod,
      range(mod).flatMap((s) => range(4).map((d) => [s, String(d + 1), (s + d + 1) % mod])),
      range(mod).slice(1),
    );
  }
  const tables = new ForbiddenTuples(4);
  const e = line(cells, residue(4));
  const fast = tables.rule(e);
  assert.ok(fast.rejectLast);
  // Another digit of the same parity can make two forbidden words
  // differ in just one position. Unrestricted parity is not sparse.
  const even = line(cells, residue(2));
  assert.equal(tables.rule(even), undefined);
  assert.equal(tables.rule({ ...e, cells: [0, 1, 2, 3, 4, 0] }), undefined);
  const unary = cells.map((i) => ({ kind: "values", cells: [i], numbers: [1, 2] }));
  const rules = compile({ ...blank(4), elements: unary });
  const reduced = new ForbiddenTuples(4, rules).rule(even);
  assert.ok(reduced.rejectLast);
  for (const [spec, filter, limit] of [
    [e, fast, 15],
    [even, reduced, 3],
  ]) {
    const original = machineRule(spec.machine, 4, cells);
    for (let code = 0; code < 4096; code++) {
      const base = Uint16Array.from(cells, (i) => 1 << ((code >> (2 * i)) & 3));
      for (let j = 0; j < 8; j++) {
        const b = base.slice();
        if (j < 6) b[j] = 15;
        if (j === 6) b[1] = b[2] = 15;
        const expected = b.map((m) => m & limit);
        const valid = expected.every(Boolean) && original.filter(expected);
        assert.equal(filter.filter(b), valid);
        if (valid) assert.deepEqual(b, expected);
      }
    }
  }
});
test("Negative path propagation follows newly fixed cells and keeps candidate counts exact", () => {
  const p = blank(4);
  p.houses = { rows: false, columns: false, regions: false };
  p.givens.fill(1, 7);
  const odd = machine(
    2,
    [
      [0, "odd", 1],
      [0, "even", 0],
      [1, "odd", 0],
      [1, "even", 1],
    ],
    [1],
  );
  const digits = range(7);
  p.elements = [{ kind: "values", cells: digits, numbers: [1, 2] }];
  for (let i = 0; i < 7; i++)
    p.elements.push(
      line(
        digits.filter((x) => x !== i),
        odd,
      ),
    );
  assert.equal(new Engine(p).search(200).count, 0);
  p.elements.pop();
  const engine = new Engine(p);
  const actual = engine.search(200, 200);
  const expected = [];
  for (let code = 0; code < 128; code++) {
    const values = digits.map((i) => 1 + ((code >> i) & 1));
    if (p.elements.slice(1).every((e) => e.cells.reduce((s, i) => s + values[i], 0) % 2))
      expected.push(values);
  }
  assert.equal(actual.count, expected.length);
  assert.ok(actual.count > 1);
  const tc = engine.trueCandidates(8);
  for (const i of digits)
    for (const value of [1, 2])
      assert.equal(tc.frequency[16 * i + value - 1], expected.filter((s) => s[i] === value).length);
});

test("After deleting domain clues, remaining machines can independently prove a negative path sparse", () => {
  const p = blank(4);
  p.houses = { rows: false, columns: false, regions: false };
  p.givens.fill(1, 6);
  const cells = range(6);
  const parity = line(
    cells,
    machine(
      2,
      [
        [0, "odd", 1],
        [0, "even", 0],
        [1, "odd", 0],
        [1, "even", 1],
      ],
      [1],
    ),
  );
  const binary = machine(1, [[0, "12", 0]], [0]);
  p.elements = [parity, line([0, 1, 2], binary), line([3, 4, 5], binary)];
  const fast = new ForbiddenTuples(4, compile(p)).rule(parity);
  assert.ok(fast?.rejectLast);
  const engine = new Engine(p);
  // A first search restricted to one branch must not remove the other.
  const branch = engine.root.slice();
  branch[0] = 1;
  assert.equal(engine.search(64, 1, branch).count, 16);
  assert.equal(engine.search(64, 1).count, 32);
  const c = engine.trueCandidates(32);
  for (const i of cells) assert.deepEqual(c.frequency.slice(i * 16, i * 16 + 4), [16, 16, 0, 0]);
  p.elements.pop();
  assert.equal(new ForbiddenTuples(4, compile(p)).rule(parity), undefined);
  assert.equal(new Engine(p).search(300).count, 256);
});
