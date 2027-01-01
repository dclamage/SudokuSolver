import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { blank, validate, ruleGroup, range } from "../dist/model.js";
import { scl } from "../dist/scene.js";
import { shadeRule } from "../dist/shading.js";
import { yinYang } from "./catalog/references.mjs";

const possible = new Engine(blank(4)).search(300, 300).samples;

function largeChoice(conditions) {
  const p = blank(9);
  const parity = ruleGroup("any", [{ kind: "odd", cells: [21] }, { kind: "even", cells: [21] }]);
  const options = conditions.map((condition) =>
    ruleGroup("all", [
      condition,
      parity,
      { kind: "unique", cells: range(9) },
      { kind: "unique", cells: range(9).map((i) => i + 9) },
    ]),
  );
  p.elements = [ruleGroup("any", options)];
  return validate(p);
}

test("True Candidates can reject each alternative of a wide OR independently", () => {
  // Each alternative places equal digits in a different row. No individual
  // cell loses a candidate while the three branches are still combined.
  const p = largeChoice([0, 9, 18].map((i) => ({ kind: "palindrome", cells: [i, i + 1] })));
  const engine = new Engine(p);
  assert.equal(engine.boundedSearch(0, 0, 16), undefined);
  const checks = [];
  const result = engine.trueCandidates(8, 0, { checked: (r) => checks.push(r) });
  assert.ok(engine.visits > 16 && engine.visits < 100);
  assert.deepEqual(checks.map(({ count, capped }) => [count, capped]), [[0, false]]);
  assert.ok(!result.masks.some(Boolean) && !result.frequency.some(Boolean));
});

test("overlapping alternatives keep the current root when an early branch fails", () => {
  const p = largeChoice([
    { kind: "palindrome", cells: [0, 1] },
    { kind: "values", cells: [0], numbers: [1, 2] },
    { kind: "values", cells: [0], numbers: [2, 3] },
  ]);
  const engine = new Engine(p);
  const control = blank(9);
  control.elements = [{ kind: "values", cells: [0], numbers: [1, 2, 3] }];
  const ordinary = new Engine(control);
  for (const value of [2, 3]) {
    ordinary.root[0] = engine.root[0] = 1 << (value - 1);
    assert.equal(engine.boundedSearch(0, 0, 16), undefined);
    assert.deepEqual(engine.trueCandidates(2), ordinary.trueCandidates(2));
  }
});

test("a wide OR counts each answer once even when two branches accept it", () => {
  const p = blank(4);
  const either = ruleGroup("any", [{ kind: "odd", cells: [7] }, { kind: "even", cells: [7] }]);
  const branches = [[1, 2], [2, 3], [1, 3]].map((numbers) =>
    ruleGroup("all", [
      either,
      { kind: "values", cells: [0], numbers },
      { kind: "unique", cells: [0, 1, 2, 3] },
      { kind: "unique", cells: [4, 5, 6, 7] },
    ]),
  );
  p.elements = [ruleGroup("any", branches)];
  const answers = possible.filter((a) => a[0] < 4);
  const counts = new Engine(validate(p)).trueCandidates(128).frequency;
  for (let i = 0; i < 16; i++)
    for (let d = 1; d <= 4; d++)
      assert.equal(counts[i * 16 + d - 1], answers.filter((a) => a[i] === d).length);
});

const cage = { kind: "killer", cells: [0, 6], value: 5 };
const rising = { kind: "thermo", cells: [6, 5, 4] };
const parity = { kind: "odd", cells: [0, 4] };
const first = { kind: "values", cells: [0], numbers: [1, 2] };
const clauses = [cage, ruleGroup("all", [rising, first]), parity];
const hits = (a) =>
  [a[0] + a[6] === 5, a[6] < a[5] && a[5] < a[4] && a[0] <= 2, a[0] % 2 && a[4] % 2].filter(Boolean).length;
function check(group, ok) {
  const p = blank(4);
  p.elements = [group];
  const engine = new Engine(validate(JSON.parse(JSON.stringify(p))));
  const actual = engine.search(300, 300);
  const expected = possible.filter(ok);
  assert.equal(actual.count, expected.length);
  assert.deepEqual(new Set(actual.samples.map(String)), new Set(expected.map(String)));
  assert.deepEqual(
    engine.trueCandidates().masks,
    range(16).map((i) => expected.reduce((m, a) => m | (1 << (a[i] - 1)), 0)),
  );
}
test("each branch counts once even with shared cells and multiple compiled filters", () => {
  for (const [join, ok] of Object.entries({
    all: (n) => n === 3,
    any: (n) => n > 0,
    none: (n) => !n,
    one: (n) => n === 1,
  }))
    check(ruleGroup(join, clauses), (a) => ok(hits(a)));
  for (const [operator, ok] of Object.entries({
    eq: (n) => n === 2,
    ne: (n) => n !== 2,
    lt: (n) => n < 2,
    le: (n) => n <= 2,
    gt: (n) => n > 2,
    ge: (n) => n >= 2,
  })) {
    const group = ruleGroup("count", clauses);
    Object.assign(group.group, { operator, threshold: 2 });
    check(group, (a) => ok(hits(a)));
  }
});
test("small nested choices, vacuous rules and full-board branches retain exact semantics", () => {
  check(ruleGroup("none", [first]), (a) => a[0] > 2);
  check(ruleGroup("one", [first, { kind: "even", cells: [0] }]), (a) => a[0] === 1 || a[0] === 4);
  check(ruleGroup("none", [{ kind: "unique", cells: [0] }]), () => false);
  check(
    ruleGroup("any", [first, { kind: "diag", cells: [] }]),
    (a) => a[0] <= 2 || new Set([a[0], a[5], a[10], a[15]]).size === 4,
  );
  check(ruleGroup("any", [first, first]), (a) => a[0] <= 2);
  const g = ruleGroup("any", [ruleGroup("none", [cage]), rising]);
  check(g, (a) => a[0] + a[6] !== 5 || (a[6] < a[5] && a[5] < a[4]));
});
test("conditional cages keep labels without unconditional sum or uniqueness in SudokuPad", () => {
  const p = blank(4);
  p.elements = [ruleGroup("any", clauses)];
  const out = scl(validate(p));
  assert.equal(out.cages[0].value, "5");
  assert.equal(out.cages[0].sum, undefined);
  assert.equal(out.cages[0].unique, false);
  assert.match(out.metadata.rules, /Any · OR.*r1c1.*All · AND.*Thermometer/);
  assert.equal(out.lines.length, 1);
});
test("document rejects malformed or over-deep trees and invalid shading", () => {
  const p = blank(4);
  const invalid = (e) => assert.throws(() => validate({ ...p, elements: [e] }));
  invalid(ruleGroup("any", []));
  invalid(ruleGroup("one", [{ kind: "shade", cells: [0] }]));
  invalid(ruleGroup("bad", [first]));
  invalid({ ...ruleGroup("all", clauses), cells: [0] });
  invalid(ruleGroup("any", [{ ...first, numbers: [5] }]));
  let g = first;
  for (let i = 0; i < 17; i++) g = ruleGroup("all", [g]);
  invalid(g);
  invalid({ kind: "shading", cells: [], shading: { ...shading(), dark: [1, 2, 3, 4] } });
  assert.throws(() => validate({ ...p, shadeSketch: { ...shading(), clues: [0] } }));
});
function shading() {
  return { connected: 3, noSquare: 3, clues: Array(16).fill(0), dark: [1, 3] };
}
function sketch(s) {
  const engine = new Engine(blank(4), [shadeRule(4, s, false)]);
  engine.root.fill(3);
  return engine;
}
test("standalone connectivity and square propagation agree with flood fill on every 4×4 coloring", () => {
  assert.ok(yinYang(Array.from("000101111", Number), 3));
  assert.ok(!yinYang(Array.from("010101010", Number), 3));
  const all = sketch(shading()).search(65536, 65536);
  const seen = new Set(all.samples.map((a) => a.map((d) => d - 1).join("")));
  assert.equal(all.count, seen.size);
  for (let m = 0; m < 65536; m++) {
    const colors = range(16).map((i) => (m >> i) & 1);
    assert.equal(seen.has(colors.join("")), yinYang(colors, 4));
  }
});
test("mandatory bridges, disconnected clues and one-color restrictions", () => {
  const s = shading();
  s.connected = 1;
  s.noSquare = 0;
  s.clues[0] = s.clues[2] = 1;
  s.clues[4] = 2;
  const e = sketch(s);
  assert.ok(e.propagate(e.root));
  assert.equal(e.root[1], 1);
  s.clues[1] = 2;
  assert.equal(sketch(s).search().count, 0);
  const p = blank(4);
  p.shadeSketch = s;
  assert.equal(new Engine(p).search(300).count, 288);
  assert.equal(scl(p).overlays.length, 0);
  p.elements = [{ kind: "shading", cells: [], shading: s }];
  assert.equal(new Engine(validate(p)).search(300).count, 0);
  assert.equal(scl(p).overlays.length, 4);
  assert.match(scl(p).metadata.rules, /dark cells form one orthogonally connected area/);
});

test("Area sum choices subtract complete houses and count repeated branches", () => {
  for (const cells of [
    [0, 1, 2, 3],
    [0, 1, 2, 3, 6],
    [0, 1, 4, 5, 9, 10, 15],
    [...range(8), 8, 10],
    [1, 6, 8, 11, 14],
  ]) {
    const sum = (grid) => cells.reduce((total, i) => total + grid[i], 0);
    const goal = sum(possible[0]);
    const arms = [goal, goal - 1, goal].map((value, i) => ({
      kind: "sum",
      cells: i === 0 ? cells : cells.toReversed(),
      value,
    }));
    check(ruleGroup("any", arms), (g) => sum(g) === goal || sum(g) === goal - 1);
    check(ruleGroup("one", arms), (g) => sum(g) === goal - 1);
    check(ruleGroup("none", arms), (g) => sum(g) !== goal && sum(g) !== goal - 1);
    const twice = ruleGroup("count", arms);
    Object.assign(twice.group, { operator: "eq", threshold: 2 });
    check(twice, (g) => sum(g) === goal);
  }
});

test("Area sums allow repeats outside houses and leave mixed footprints independent", () => {
  const p = blank(4);
  p.houses = { rows: false, columns: false, regions: false };
  p.givens.fill(1, 4);
  p.elements = [
    ruleGroup(
      "any",
      [4, 6].map((value) => ({ kind: "sum", cells: range(4), value })),
    ),
  ];
  const engine = new Engine(validate(p));
  const result = engine.search(20, 20);
  assert.equal(result.count, 11);
  assert.ok(result.samples.every((s) => [4, 6].includes(s[0] + s[1] + s[2] + s[3])));
  assert.deepEqual(engine.trueCandidates(8).frequency.slice(0, 4), [7, 3, 1, 0]);
  const a = { kind: "sum", cells: [0, 1, 4, 5, 9], value: 11 };
  const b = { kind: "sum", cells: [0, 1, 4, 5, 10], value: 11 };
  check(ruleGroup("any", [a, b]), (g) => g[9] === 1 || g[10] === 1);
});

test("Two disjoint rows project area totals onto the two uncovered cells", () => {
  const p = blank(4);
  const areas = [
    [0, 2, 4],
    [1, 5, 6],
  ];
  p.elements = areas.map((cells) =>
    ruleGroup(
      "any",
      [6, 9].map((value) => ({ kind: "sum", cells, value })),
    ),
  );
  const engine = new Engine(validate(p));
  const expected = possible.filter((g) =>
    areas.every((cells) => [6, 9].includes(cells.reduce((s, i) => s + g[i], 0))),
  );
  assert.ok(expected.length);
  assert.deepEqual(new Set(engine.search(300, 300).samples.map(String)), new Set(expected.map(String)));
  for (let d = 1; d <= 4; d++) {
    const b = engine.root.slice();
    b[3] = 1 << (d - 1);
    assert.ok(engine.propagate(b));
    assert.equal(b[7], 1 << (4 - d));
  }
});

test("layout probes preserve overlapping answers, capped frequencies and a changed start", () => {
  const p = blank(4);
  const layouts = range(8).map((i) =>
    ruleGroup("all", [
      { kind: "unique", cells: range(4) },
      { kind: "unique", cells: range(4).map((i) => i + 4) },
      { kind: "values", cells: [i % 3], numbers: [1] },
      { kind: "odd", cells: [6] },
    ]),
  );
  p.elements = [ruleGroup("any", layouts)];
  const e = new Engine(validate(p));
  assert(e.rules.some((r) => r.alternatives?.layouts));
  const saved = e.root.slice();
  const valid = possible.filter((g) => g[3] !== 1 && g[6] % 2);
  assert(valid.length > 2 && valid.length < possible.length);
  const short = e.search(2);
  assert(short.capped);
  const visited = [];
  assert.deepEqual(
    e.visitAnswers(300, (a) => visited.push(a.join(""))),
    {
      count: valid.length,
      capped: false,
    },
  );
  assert.deepEqual(visited.sort(), valid.map((a) => a.join("")).sort());
  const tc = e.trueCandidates(19);
  for (let i = 0; i < 16; i++)
    for (let d = 1; d <= 4; d++)
      assert.equal(tc.frequency[i * 16 + d - 1], Math.min(19, valid.filter((a) => a[i] === d).length));
  const start = saved.slice();
  start[0] = 1;
  const expected = valid.filter((g) => g[0] === 1);
  assert.deepEqual(e.search(300, 300, start).samples.map(String).sort(), expected.map(String).sort());
  assert.deepEqual(e.root, saved);
  assert.equal(e.boundedSearch(300, 300, 0), undefined);
  assert.equal(e.search(300).count, valid.length);
});

test("contradiction checks do not carry a rejected layout across edits", () => {
  const options = range(8).map((i) => ({ kind: "palindrome", cells: [i * 9, i * 9 + 1] }));
  const p = largeChoice(options);
  const e = new Engine(p);
  assert(e.rules.some((r) => r.alternatives?.layouts));
  assert.equal(e.search().count, 0);
  assert(e.trueCandidates(8).masks.every((m) => !m));
  const q = largeChoice([...options.slice(0, 7), { kind: "values", cells: [0], numbers: [1] }]);
  const live = new Engine(q);
  live.root[0] = 2;
  assert.equal(live.search().count, 0);
  live.root[0] = 1;
  assert(live.search(1).capped);
});
