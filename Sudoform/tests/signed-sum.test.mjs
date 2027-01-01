import test from "node:test";
import assert from "node:assert/strict";
import { blank, range, ruleGroup, validate } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { signedSum } from "../dist/signed-sum.js";
import { distinctSubtotals, signedPartitions } from "../dist/house-sums.js";
import { bit, compileElement, distinct } from "../dist/rules.js";
import { linkedClue } from "../dist/link-presets.js";
import { linkProgram, testLinked } from "../dist/linked.js";
import { settingExamples } from "../dist/setting-examples.js";
import { sumClue, plainSum, sumSlots, subtotals } from "../dist/sum-clue.js";
import { findTotals } from "../dist/sum-totals.js";
import { scl } from "../dist/scene.js";
import { stepVariables } from "../dist/route.js";
import { groupedProblem } from "../dist/answer-groups.js";
import { stampAt } from "../dist/library.js";

const comparisons = {
  "==": (x, y) => x === y,
  "!=": (x, y) => x !== y,
  ">": (x, y) => x > y,
  "<": (x, y) => x < y,
  ">=": (x, y) => x >= y,
  "<=": (x, y) => x <= y,
};
test("signed partitions count a shared digit once and preserve independent high-bit terms", () => {
  const houses = [[0, 1, 2], [1, 2, 3], [3, 4]].map((cells) => distinct(cells, 16));
  const options = [[1, 2, 3], [1, 2, 3], [1, 2, 3], [2, 9, 16], [1, 9, 16], [1, 2, 16]];
  const domains = Uint16Array.from(options, (ds) => ds.reduce((m, d) => m | bit(d), 0));
  const vectors = range(3 ** 6)
    .map((code) => options.map((ds, i) => ds[Math.floor(code / 3 ** i) % 3]))
    .filter((v) => houses.every(({ cells }) => new Set(cells.map((i) => v[i])).size === cells.length));
  for (const weights of [[1, 1, 1, -1, -1, -1], [-1, -1, -1, -1, 1, 1]]) {
    for (const target of [-28, -11, 0, 3, 9, 18]) {
      const sum = signedSum(range(6), weights, target);
      const filters = [...houses, sum];
      const engine = new Engine({ filters, symbols: 16, uniformDigits: true, domains });
      const expected = vectors.filter((v) => v.reduce((total, d, i) => total + d * weights[i], 0) === target);
      assert.deepEqual(engine.search(1000, 1000).samples.map(String).sort(), expected.map(String).sort());
      const tc = engine.trueCandidates(3);
      for (const i of range(6))
        for (const d of options[i])
          assert.equal(tc.frequency[i * 16 + d - 1], Math.min(3, expected.filter((v) => v[i] === d).length));
    }
  }
  const impossible = signedSum(range(4), [1, 1, 1, -1], -13);
  assert.ok(impossible.filter(domains.slice()));
  assert.equal(signedPartitions([...houses, impossible]).at(-1).filter(domains.slice()), false);
  const weighted = signedSum(range(4), [1, 1, 1, -2], 1);
  assert.equal(signedPartitions([...houses, weighted]).at(-1), weighted);
});

test("an outside selector sees the complement of an explicit house with nonconsecutive symbols", () => {
  const branch = (cells, value, numbers) => ruleGroup("all", [
    { kind: "values", cells: [5], numbers },
    { kind: "sum", cells, value },
  ]);
  const digits = [2, 4, 9, 11, 16];
  const mask = digits.reduce((m, d) => m | bit(d), 0);
  const domains = new Uint16Array([mask, mask, mask, mask, mask, 7]);
  const p = blank(16);
  const sum = (branches, length) => new Engine({
    domains,
    symbols: 16,
    uniformDigits: true,
    filters: [distinct(range(length), 16), ...compileElement(p, ruleGroup("any", branches))],
  });
  const options = [branch(range(4), 26, [1, 2]), branch(range(4), 38, [2, 3])];
  const engine = sum(options, 5);
  const b = domains.slice();
  assert(engine.propagate(b));
  assert.equal(b[4], bit(16) | bit(4));
  const r = engine.search(200, 200);
  assert.equal(r.count, 96);
  for (const v of r.samples) assert(v[4] === 16 ? v[5] <= 2 : v[4] === 4 && v[5] >= 2);
  b[4] = bit(4);
  assert(engine.propagate(b, 4));
  assert.equal(b[5], 6);
  const tc = engine.trueCandidates(100);
  assert.deepEqual(tc.frequency.slice(5 * 16, 5 * 16 + 3), [24, 48, 24]);
  assert.equal(sum(options, 4).search(1000).count, 480);
  // An inconsistent repeated term rules out only its own alternative.
  const moving = [branch([0, 0], 5, [1]), branch([1], 2, [2]), branch([2], 4, [3])];
  assert.equal(sum(moving, 5).search(200).count, 48);
});

const positions = [0, 2, 3, 0];
test("signed bounds preserve every witness across all masks, comparisons, repeats and constants", () => {
  const vectors = range(27).map((i) => [(i % 3) + 1, 0, (Math.floor(i / 3) % 3) + 1, Math.floor(i / 9) + 1]);
  const b = new Uint16Array(4);
  for (const weights of [
    [3, -4, 2, -1],
    [2, -2, 4, -2],
    [0, 0, 0, 0],
    [-10, -1, 1, 9],
  ]) {
    for (const [op, test] of Object.entries(comparisons))
      for (let goal = -5; goal <= 5; goal++) {
        const rule = signedSum(positions, weights, goal, op);
        const valid = vectors.filter((v) =>
          test(
            positions.reduce((s, x, j) => s + v[x] * weights[j], 0),
            goal,
          ),
        );
        for (let i = 0; i < 343; i++) {
          const input = [(i % 7) + 1, 8, (Math.floor(i / 7) % 7) + 1, Math.floor(i / 49) + 1];
          b.set(input);
          const ok = rule.filter(b);
          const witnesses = valid.filter((v) => positions.every((k) => input[k] & bit(v[k])));
          if (witnesses.length) assert(ok);
          for (const v of witnesses) assert(positions.every((k) => b[k] & bit(v[k])));
          if (positions.every((k) => !(input[k] & (input[k] - 1)))) assert.equal(ok, !!witnesses.length);
          assert.equal(b[1], 8);
        }
      }
  }
  const hi = Uint16Array.of(65535, bit(16));
  assert(signedSum([0, 1], [-100, 5], -1520).filter(hi));
  assert.equal(hi[0], bit(16));
  assert.throws(() => signedSum([0, 1], [1], 0));
  assert.throws(() => signedSum([0], [0.1], 0));
});

const all = new Engine(blank(4)).search(300, 300).samples;
function compare(p, expected) {
  validate(p);
  const e = new Engine(p);
  const result = e.search(400, 400);
  assert.equal(result.count, expected.length);
  assert.deepEqual(result.samples.map(String).sort(), expected.map(String).sort());
  const { frequency, masks } = e.trueCandidates(3);
  for (let i = 0; i < 16; i++)
    for (let d = 1; d <= 4; d++) {
      const hits = expected.filter((x) => x[i] === d).length;
      assert.equal(frequency[16 * i + d - 1], Math.min(3, hits));
      assert.equal(!!(masks[i] & bit(d)), hits > 0);
    }
}

test("the linked compiler combines scalar, decimal and repeated-cell reads while preserving general expressions", () => {
  const p = blank(4);
  const paths = [
    [0, 1, 4, 0],
    [4, 5, 6],
    [0, 5],
  ];
  for (const [check, predicate] of [
    ["sum(A)-sum(B)==3", (v) => 2 * v[0] + v[1] - v[5] - v[6] === 3],
    ["(sum(A) - B1)*-2 >= -12", (v) => 2 * v[0] + v[1] <= 6],
    ["number(C) == 2 * sum(B)", (v) => 10 * v[0] + v[5] === 2 * (v[4] + v[5] + v[6])],
    ["n + len(C) - at(B,1) < sum(A)", (v) => 6 - v[4] < 2 * v[0] + v[1] + v[4]],
    ["A1 - A4 != 0", () => false],
    ["A1 - A4 == 0", () => true],
    ["A1 * A2 == B", (v) => v[0] * v[1] === v[4]],
    ["9007199254740991*A1-9007199254740991*A1==0", (v) => v[0] === 1],
  ]) {
    p.elements = [linkedClue("Balance", "", paths, check)];
    compare(p, all.filter(predicate));
  }
  const e = linkedClue("Shared", "", paths, "sum(A) == sum(B)");
  assert.deepEqual(linkProgram(p, e).rule.cells, [0, 1, 5, 6]);
  assert.equal(testLinked(p, e, "12.1 .22 12").complete, false);
  assert.throws(() => testLinked(p, e, "1211 222 12"), /conflicts/);
});

test("wide sums propagate before branching and canceled terms stay true or false inside alternatives", () => {
  const p = blank(9);
  const path = range(81);
  const wide = linkedClue("Wide", "", [path, path.slice(1)], "sum(A) - sum(B) == 7");
  const b = new Uint16Array(81).fill(511);
  const r = linkProgram(p, wide).rule;
  assert.deepEqual(r.cells, [0]);
  assert(r.filter(b));
  assert.equal(b[0], bit(7));
  const fully = linkedClue("Complete house", "", [range(9)], "sum(A)==9");
  assert(testLinked(p, fully, "111111111").valid);
  p.elements = [fully];
  assert.equal(new Engine(p).search(1).count, 0);
  p.houses = { rows: false, columns: false, regions: false };
  assert.equal(new Engine(p).search(1).count, 1);
  for (const target of [0, 1]) {
    const q = blank(4);
    const c = linkedClue("Always", "", [[1], [1]], "A-B==" + target);
    const x = linkedClue("Choice", "", [[0]], "A==2");
    q.elements = [ruleGroup("any", [c, x])];
    compare(
      q,
      all.filter((v) => !target || v[0] === 2),
    );
    q.elements = [ruleGroup("one", [c, x])];
    compare(
      q,
      all.filter((v) => (target ? v[0] === 2 : v[0] !== 2)),
    );
  }
});

test("long signed sums and pill numbers keep every 4x4 answer under house reduction", () => {
  const p = blank(4);
  const path = [0, 1, 2, 3, 4, 8, 9, 10, 11, 15];
  for (const total of [-20, -9, 0, 10, 17]) {
    p.elements = [linkedClue("Pill", "", [path, [12, 13]], "sum(A)-number(B)==" + total)];
    compare(
      p,
      all.filter((v) => path.reduce((s, i) => s + v[i], 0) - 10 * v[12] - v[13] === total),
    );
  }
  const e = linkedClue("Row", "", [[0, 1, 2], [6]], "sum(A)==2*B");
  assert(compileElement(p, e, true)[0].cells.includes(3));
  p.elements = [e];
  compare(
    p,
    all.filter((v) => v[0] + v[1] + v[2] === 2 * v[6]),
  );
});

test("a helper can witness a signed total without multiplying answer counts", () => {
  const problem = groupedProblem(
    [
      { id: "a", role: "answer", domains: [7] },
      { id: "b", role: "helper", domains: [7, 7] },
    ],
    (slot) => [signedSum([slot("a", 0), slot("b", 1), slot("b", 0)], [1, -1, 1], 1)],
  );
  const e = new Engine(problem);
  assert.equal(e.search(100).count, 3);
  assert.deepEqual(e.trueCandidates(8).frequency.slice(0, 3), [1, 1, 1]);
});

const demo = (id) => settingExamples.find((x) => x.tool === id).make();
test("target survey removes the old rule and reports complete, capped and partial lists distinctly", () => {
  const p = demo("balance");
  assert.equal(new Engine(p).search(100).count, 4);
  const e = p.elements.pop(),
    d = plainSum(p, e);
  const totals = findTotals(p, d.terms);
  assert(totals.complete);
  assert.deepEqual(
    totals.rows.map((r) => [r.total, r.count]),
    [
      [-3, 1],
      [-2, 2],
      [-1, 5],
      [0, 4],
      [1, 2],
      [3, 1],
      [4, 2],
      [5, 1],
    ],
  );
  for (const r of totals.rows) {
    assert(r.exact);
    const q = { ...p, elements: [sumClue(p, { ...d, target: r.total })] };
    assert.equal(new Engine(q).search(100).count, r.count);
  }
  const q = blank(9);
  const one = { ...d.terms[0], cells: [0] };
  const open = findTotals(q, [one]);
  assert(open.complete);
  assert.equal(open.rows.length, 9);
  assert(open.rows.every((r) => r.count === 100 && !r.exact));
  const many = findTotals(q, [{ ...one, cells: [0, 1, 2], mode: "number" }]);
  assert(!many.complete && many.rows.length);
  assert(many.rows.every((r) => !r.exact));
  const impossible = { ...p, givens: p.givens.slice() };
  impossible.givens[1] = 1;
  assert.deepEqual(findTotals(impossible, d.terms), { complete: true, rows: [] });
});

test("binary shading, visits and edges use their own addresses even when the marks overlap", () => {
  const p = demo("connected");
  p.elements = [];
  const witnesses = new Engine(p).search(200, 200).samples;
  const terms = [
    { read: "field", mode: "second", weight: 2, cells: [0, 1, 2, 3] },
    { read: "visit", mode: "first", weight: -1, cells: [0, 1, 2, 3] },
    { read: "step", mode: "first", weight: 3, cells: [4, 5, 6, 7] },
  ];
  const slots = sumSlots(p, terms);
  const edges = stepVariables(p, [4, 5, 6, 7]);
  const histogram = new Map();
  for (const v of witnesses) {
    const expected = [
      v.slice(0, 4).filter((x) => x === 2).length,
      v.slice(16, 20).filter((x) => x === 1).length,
      edges.filter((i) => v[i] === 1).length,
    ];
    assert.deepEqual(subtotals(terms, slots, v), expected);
    const t = 2 * expected[0] - expected[1] + 3 * expected[2];
    if (!histogram.has(t)) histogram.set(t, []);
    histogram.get(t).push(v);
  }
  const found = findTotals(p, terms);
  assert.equal(found.rows.length, histogram.size);
  for (const { total, count } of found.rows) {
    const spec = { terms, target: total, op: "==" };
    const e = sumClue(p, spec);
    assert.deepEqual(plainSum(p, e), spec);
    const expected = histogram.get(total);
    assert.equal(count, expected.length);
    const q = validate({ ...p, elements: [e] });
    assert.deepEqual(new Engine(q).search(200, 200).samples.map(String).sort(), expected.map(String).sort());
    const layouts = new Set(expected.map((x) => String(x.slice(0, 16))));
    assert.equal(new Engine(q, undefined, ["layout"]).search(200).count, layouts.size);
  }
});

test("rotating a number keeps its leading digit, equation and SudokuPad start circle together", () => {
  const p = blank(4);
  const clue = sumClue(p, {
    terms: [
      { cells: [0, 1], read: "digit", mode: "number", weight: 1 },
      { cells: [2, 3, 4, 5, 6], read: "digit", mode: "sum", weight: -1 },
    ],
    op: "==",
    target: 0,
  });
  const moved = stampAt(clue, 4, 1, 1);
  p.elements.push(moved);
  assert.deepEqual(
    plainSum(p, moved).terms.map((t) => t.cells),
    [
      [1, 5],
      [9, 13, 0, 4, 8],
    ],
  );
  const out = scl(p);
  assert.deepEqual(out.overlays[0].center, [0.5, 1.5]);
  assert.deepEqual(out.lines[0].wayPoints, [
    [0.5, 1.5],
    [1.5, 1.5],
  ]);
  assert.equal(out.overlays[0].borderColor, out.lines[0].color);
  assert.match(out.metadata.rules, /circled end/);
  const answers = new Engine(validate(p)).search(300, 300).samples;
  assert(answers.length > 0);
  assert(answers.every((a) => 10 * a[1] + a[5] === a[9] + a[13] + a[0] + a[4] + a[8]));
});

test("quick editor retains signed weights and leaves modified artwork and wording in the full editor", () => {
  const p = demo("balance");
  const e = p.elements[0];
  const d = plainSum(p, e);
  assert.deepEqual(sumClue(p, d), e);
  for (const op of Object.keys(comparisons)) {
    const spec = { ...d, op, target: -13, terms: d.terms.map((t, i) => ({ ...t, weight: i ? 10 : -2 })) };
    assert.deepEqual(plainSum(p, sumClue(p, spec)), spec);
  }
  assert.match(scl(p).metadata.rules, /A − B = 0/);
  assert.equal(scl(p).cages.filter((c) => c.borderColor).length, 2);
  assert(!plainSum(p, { ...e, description: "Custom" }));
  const edited = structuredClone(e);
  edited.linked.inputs[0].color = "#123456";
  assert(!plainSum(p, edited));
  assert.throws(() => sumClue(p, { ...d, target: 0.5 }));
});

test("distinct variable totals preserve every placement and frequency, including high symbols", () => {
  const house = distinct([0, 1, 2], 16);
  for (const high of [9, 16])
    for (const weights of [
      [1, 1, 1, -1],
      [1, 1, 1, -1, -16],
      [1, 1, 1, -3, -5],
    ]) {
      const ds = [
        [1, 3, high],
        [1, 4, high],
        [2, 3, high],
        [1, 5, 16],
        [1, 2, 4],
      ].slice(0, weights.length);
      const domains = Uint16Array.from(ds, (values) => values.reduce((m, d) => m | bit(d), 0));
      const rows = range(3 ** weights.length)
        .map((code) => ds.map((values, i) => values[Math.floor(code / 3 ** i) % 3]))
        .filter((v) => new Set(v.slice(0, 3)).size === 3);
      for (const target of [-29, -16, -6, 0, 3, 11]) {
        const equation = signedSum(range(weights.length), weights, target);
        const rules = distinctSubtotals([house, equation]);
        assert.notEqual(rules[1], equation);
        const expected = rows.filter((v) => v.reduce((s, d, i) => s + d * weights[i], 0) === target);
        const engine = new Engine({ filters: rules, domains, symbols: 16, uniformDigits: true });
        assert.deepEqual(engine.search(500, 500).samples.map(String).sort(), expected.map(String).sort());
        const tc = engine.trueCandidates(2);
        for (const i of range(weights.length))
          for (const d of ds[i])
            assert.equal(
              tc.frequency[16 * i + d - 1],
              Math.min(2, expected.filter((v) => v[i] === d).length),
            );
      }
    }
  const sum = signedSum(range(4), [1, 1, 1, -1], 0);
  assert.equal(distinctSubtotals([distinct([0, 1, 3], 16), sum])[1], sum);
  const b = Uint16Array.from([7, 7, 7, 65535]);
  assert(distinctSubtotals([house, sum])[1].filter(b));
  assert.equal(b[3], bit(6));
});

test("conditional subtotals can exclude house members but keep other branches independent", () => {
  const p = blank(10);
  const house = distinct([0, 1, 2, 3], 10);
  const domains = Uint16Array.from([15, 15, 15, 15, bit(1) | bit(10), 3]);
  const gate = { kind: "values", cells: [5], numbers: [1] };
  const sum = { kind: "sum", cells: [0, 1, 2], value: 6 };
  const weighted = signedSum(range(5), [1, 1, 1, -1, -1], 1);
  const probe = domains.slice();
  assert(distinctSubtotals([weighted], [house])[0].filter(probe));
  assert.equal(probe[4], bit(1));
  assert.equal(probe[3], bit(4));
  const filters = [house, ...compileElement(p, ruleGroup("any", [gate, sum]))];
  const engine = new Engine({ domains, filters, symbols: 10, uniformDigits: true });
  const result = engine.search(200, 200);
  assert.equal(result.count, 60);
  for (const [a, b, c, d, , f] of result.samples) {
    assert.equal(new Set([a, b, c, d]).size, 4);
    assert(f === 1 || a + b + c === 6);
  }
  assert.equal(engine.trueCandidates(100).frequency[16 * 5 + 1], 12);
});
