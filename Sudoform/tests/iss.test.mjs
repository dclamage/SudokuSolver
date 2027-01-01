import { blank, checkExpandedRules, validate } from "../dist/model.js";
import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { compileMachine, testMachine, readSequence } from "../dist/machine.js";
import { translate, translateForSearch, pairTable, convertNFA, Unsupported } from "./iss/translate.mjs";
import { liveWidth } from "./iss/profile.mjs";
import { weighted } from "./iss/weighted.mjs";

function parsed(...constraints) {
  const g = {
    numRows: 4,
    numCols: 4,
    numValues: 4,
    gridType: "Sudoku",
    valueOffset: 0,
    constructor: {
      boxRegions: () => [
        [0, 1, 4, 5],
        [2, 3, 6, 7],
        [8, 9, 12, 13],
        [10, 11, 14, 15],
      ],
    },
    parseCellId: (name) => ({ cellIndex: +name.slice(1) }),
  };
  return { getGeometry: () => g, constraints };
}
test("ISS bridge rejects the whole puzzle on an unsupported nested rule", () => {
  assert.throws(
    () => translate(parsed({ type: "And", constraints: [{ type: "Or", constraints: [] }] })),
    Unsupported,
  );
  assert.throws(() => translate(parsed({ type: "Var" })), Unsupported);
  assert.throws(() => translate(parsed({ type: "YinYang" })), Unsupported);
  assert.throws(
    () =>
      translate(parsed({ type: "NFA", segments: [["c1", "c2"]] }), {
        NFASerializer: { deserialize: () => ({ numStates: () => 129 }) },
      }),
    Unsupported,
  );
});

test("ISS pair order and row-major six-bit packing are preserved", () => {
  const codec = { decodeTo6BitArray: () => [0b000010, 0b100000] };
  assert.deepEqual(pairTable("a", 4, codec), [2, 0, 8, 0]);
  const puzzle = translate(parsed({ type: "Pair", key: "a", cells: ["c0", "c1"] }), { Base64Codec: codec });
  const engine = new Engine(puzzle),
    result = engine.search(300, 300);
  assert.equal(result.count, 48);
  assert.ok(result.samples.every((a) => a[1] === a[0] + 1 && a[0] % 2 === 1));
});

test("ISS automata preserve nondeterminism and segment separators", () => {
  const arcs = [
    [
      [1, 1],
      [1, 2],
    ],
    [[5, 2]],
    [[2, 3]],
    [],
  ];
  const graph = {
    numStates: () => 4,
    getStartIds: () => new Set([0]),
    isAccepting: (i) => i === 3,
    getTransitions: (i) => arcs[i].map(([value, state]) => ({ symbol: { value }, state })),
  };
  const m = compileMachine(convertNFA(graph, 4, true), 4);
  for (const [input, ok] of [
    ["12", true],
    ["1|2", true],
    ["1|1", false],
    ["2|1", false],
  ])
    assert.equal(testMachine(m, readSequence(input, 4, true)).accepted, ok);
  const repeated = translate(parsed({ type: "NFA", segments: [["c0"], ["c0"]] }), {
    NFASerializer: { deserialize: () => graph },
  });
  assert.deepEqual(repeated.elements[0].cells, [0, 0]);
  assert.equal(new Engine(repeated).search(1).count, 0);
});
test("ISS sums preserve multiplicity, cancellation, ordered pill digits and constant branches", () => {
  const all = new Engine(blank(4)).search(300, 300).samples;
  const check = (rule, accepts) => {
    const p = translate(parsed(rule));
    const expected = all.filter(accepts);
    assert(expected.length > 0);
    const actual = new Engine(p).search(300, 300).samples;
    assert.deepEqual(actual.map(String).sort(), expected.map(String).sort());
    return p.elements[0];
  };
  const overlap = check(
    {
      type: "EqualSum",
      segments: [
        ["c0", "c1", "c2"],
        ["c2", "c4", "c5"],
      ],
    },
    (a) => a[0] + a[1] === a[4] + a[5],
  );
  assert.equal(overlap.kind, "segmentSum");
  assert.deepEqual(overlap.cells, [0, 1, 4, 5]);
  assert.deepEqual(overlap.cuts, [2]);
  const weighted = { type: "Sum", cells: ["c0", "c1", "c1", "c2"], coeffs: [2, 1, -1, -1], sum: 2 };
  check(weighted, (a) => 2 * a[0] - a[2] === 2);
  check(
    { type: "PillArrow", pillSize: 2, cells: ["c1", "c0", "c2", "c3", "c4", "c5", "c6"] },
    (a) => 10 * a[0] + a[1] === a[2] + a[3] + a[4] + a[5] + a[6],
  );
  for (const repeated of [false, true]) {
    const eq = { type: "EqualSum", segments: [["c1", "c1"], repeated ? ["c1", "c1"] : ["c1"]] };
    check({ type: "Or", constraints: [weighted, eq] }, (a) => repeated || 2 * a[0] - a[2] === 2);
  }
});

test("zero-cell sums keep their truth through AND and OR without inventing a reference cell", () => {
  const yes = { type: "Sum", cells: [], sum: 0 };
  const no = { ...yes, sum: 2 };
  const given = { type: "Given", cell: "c0", values: [1] };
  const or = (...constraints) => ({ type: "Or", constraints });
  const and = (...constraints) => ({ type: "And", constraints });
  const count = (c) => new Engine(translate(parsed(c))).search(300).count;
  assert.equal(count(or(and(no, given), and(yes, { ...given, values: [2] }))), 72);
  assert.equal(count(or(and(yes, yes), given)), 288);
  assert.equal(count(and(or(yes, no), given)), 72);
  assert.equal(count(or(or(no, no), given)), 72);
  assert.throws(() => count(or(yes, { type: "Var" })), Unsupported);
  assert.throws(() => count(and(no, given)), Unsupported);
});

test("ISS weighted equations honor signed coefficients and the state limit", () => {
  const machine = compileMachine(weighted([-10, -1, 1, 1], 0, 9), 9);
  let accepted = 0;
  for (let a = 1; a <= 9; a++)
    for (let b = 1; b <= 9; b++)
      for (let c = 1; c <= 9; c++)
        for (let d = 1; d <= 9; d++) {
          const ok = testMachine(
            machine,
            [a, b, c, d].map((x) => 1 << (x - 1)),
          ).accepted;
          assert.equal(ok, a * 10 + b === c + d);
          accepted += Number(ok);
        }
  assert.ok(accepted > 0);
  assert.throws(() => weighted(Array(60).fill(1), 250, 9), Unsupported);
});

test("ISS overlapping restrictions and multiplicity survive Sudoform validation", () => {
  const cells = ["c0", "c6", "c9", "c15"];
  const p = translate(
    parsed(
      { type: "Given", cell: "c0", values: [1, 2, 3] },
      { type: "Given", cell: "c0", values: [2, 3, 4] },
      { type: "ContainExact", cells, values: "2_2" },
    ),
  );
  const engine = new Engine(p);
  assert.equal(engine.root[0], 6);
  const accepted = engine.search(300, 300).samples;
  assert.ok(accepted.length > 0 && accepted.length < 288);
  assert.ok(accepted.every((x) => [x[0], x[6], x[9], x[15]].filter((d) => d === 2).length === 2));
});

test("OR keeps candidate restrictions local and preserves AND subtrees", () => {
  const p = translate(
    parsed({
      type: "Or",
      constraints: [
        {
          type: "And",
          constraints: [
            { type: "Given", cell: "c0", values: [1, 3] },
            { type: "Thermo", cells: ["c5", "c2"] },
          ],
        },
        { type: "Sum", cells: ["c0", "c4"], sum: 5 },
      ],
    }),
  );
  assert.ok(!p.givenMarks);
  assert.ok(!p.givens.some(Boolean));
  const all = new Engine(blank(4)).search(300, 300).samples;
  const expected = all.filter((a) => (a[0] % 2 && a[5] < a[2]) || a[0] + a[4] === 5);
  assert.deepEqual(
    new Set(new Engine(p).search(300, 300).samples.map(String)),
    new Set(expected.map(String)),
  );
});

test("opposite weighted sums use the same visual rule as consecutive segment sums", () => {
  const sum = (target, coeffs = [1, -1, 1, -1, 1]) => ({
    type: "Sum", cells: ["c1", "c3", "c6", "c8", "c11"], coeffs, sum: target,
  });
  const all = new Engine(blank(4)).search(300, 300).samples;
  for (const choices of [[1, -1], [-2, 2], [1], [-1], [0], [-1, 3]]) {
    const terms = choices.map((d) => sum(d));
    const p = translate(parsed(terms.length === 1 ? terms[0] : { type: "Or", constraints: terms }));
    const [rule] = p.elements;
    if (choices.length === 2 && choices[0] === -choices[1]) {
      assert.equal(rule.recipe?.compare, "gap");
      assert.equal(rule.value, Math.abs(choices[0]));
    } else if (choices.length === 1) assert.equal(rule.recipe?.compare, "rise");
    else assert.equal(rule.kind, "group");
    const expected = all.filter((v) => choices.includes(v[1] + v[6] + v[11] - v[3] - v[8]));
    assert.deepEqual(new Engine(p).search(300, 300).samples.map(String).sort(), expected.map(String).sort());
  }
  const mixed = translate(parsed({ type: "Or", constraints: [sum(1), sum(-1, [1, -1, -1, 1, 1])] }));
  assert.equal(mixed.elements[0].kind, "group");
});

test("reordered complementary weighted sums can also form a single gap", () => {
  const cells = ["c0", "c1", "c7", "c11"];
  const compare = (sum, second) => translate(parsed({
    type: "Or",
    constraints: [
      { type: "Sum", sum: 2, cells, coeffs: [1, 1, -1, -1] },
      { type: "Sum", sum, cells: second, coeffs: [1, 1, -1, -1] },
    ],
  })).elements[0];
  const reversed = ["c11", "c7", "c0", "c1"];
  const gap = compare(2, reversed);
  assert.equal(gap.recipe?.compare, "gap");
  assert.equal(gap.value, 2);
  assert.equal(compare(1, reversed).kind, "group");
  assert.equal(compare(-2, reversed).kind, "group");
  assert.equal(compare(2, cells).kind, "group");
});

test("ISS machine width matches exhaustive accepting paths, including separators and dead states", () => {
  let random = 1234;
  const next = (n) => ((random = (Math.imul(1664525, random) + 1013904223) >>> 0) >>> 6) % n;
  for (let i = 0; i < 1000; i++) {
    const states = Array.from({ length: next(8) + 1 }, (_, k) => k);
    const starts = states.filter(() => next(3) === 0),
      accepts = states.filter(() => next(2) === 0);
    const trans = states.map(() =>
      Array.from({ length: next(6) }, () => ({ state: next(states.length), symbol: { value: next(4) + 1 } })),
    );
    const steps = Array.from({ length: 1 + next(7) }, () => next(4) === 0);
    const live = Array.from({ length: steps.length + 1 }, () => new Set());
    function walk(path) {
      const at = path.length - 1;
      const current = path[at];
      if (at === steps.length) {
        if (accepts.includes(current)) path.forEach((v, j) => live[j].add(v));
        return;
      }
      for (const {
        state,
        symbol: { value },
      } of trans[current])
        if (steps[at] ? value === 3 : value === 1 || value === 2) walk([...path, state]);
    }
    for (const start of starts) walk([start]);
    const m = {
      getStartIds: () => starts,
      getTransitions: (s) => trans[s],
      isAccepting: (s) => accepts.includes(s),
    };
    assert.equal(liveWidth(m, steps, 2), Math.max(...live.map((x) => x.size)));
  }
});

test("short and empty automata preserve local alternatives without creating givens", () => {
  const graph = {
    numStates: () => 2,
    getStartIds: () => new Set([0]),
    isAccepting: (i) => i === 1,
    getTransitions: (i) => (i === 0 ? [{ symbol: { value: 2 }, state: 1 }] : []),
  };
  const api = { NFASerializer: { deserialize: (key) => (key ? graph : { numStates: () => 0 }) } };
  const nfa = { type: "NFA", encodedNFA: "one", segments: [["c0"]] };
  const empty = { ...nfa, encodedNFA: "", segments: [["c0", "c1"]] };
  const given = { type: "Given", cell: "c0", values: [1] };
  const or = (...constraints) => ({ type: "Or", constraints });
  const rule = translate(parsed(nfa), api);
  assert.equal(rule.elements[0].kind, "values");
  assert.equal(rule.givens[0], 0);
  const count = (c) => new Engine(translate(parsed(c), api)).search(300).count;
  assert.equal(count(or(empty, nfa, given)), 144);
  assert.equal(count(or({ type: "And", constraints: [nfa, empty] }, given)), 72);
  assert.throws(() => count(or(empty, empty)), Unsupported);
  for (const type of ["ContainExact", "ContainAtLeast"])
    assert.equal(count(or({ type, cells: ["c0"], values: "3" }, nfa)), 144);
  assert.equal(count(or({ type: "CountingCircles", cells: ["c0"] }, nfa)), 144);
  assert.throws(() => count(or(nfa, { type: "Var" })), Unsupported);
});

test("short lines and self-edges preserve identity and contradictions inside a choice", () => {
  const api = { Base64Codec: { decodeTo6BitArray: () => [1] } };
  const given = { type: "Given", cell: "c0", values: [4] };
  function count(c) {
    const p = translate(parsed({ type: "Or", constraints: [c, given] }), api);
    return new Engine(p).search(300).count;
  }
  assert.equal(count({ type: "Pair", key: "", cells: ["c0", "c0"] }), 144);
  assert.equal(count({ type: "PairX", key: "", cells: ["c0", "c0"] }), 144);
  assert.equal(count({ type: "Modular", mod: 3, cells: ["c0", "c0"] }), 72);
  assert.equal(count({ type: "SameValues", cells: ["c0", "c0"], numSets: 2 }), 288);
  assert.equal(count({ type: "Palindrome", cells: ["c0", "c1", "c0"] }), 288);
  assert.equal(count({ type: "Palindrome", cells: ["c0", "c1", "c2", "c0"] }), 72);
  assert.equal(count({ type: "Renban", cells: ["c0"] }), 288);
  assert.equal(count({ type: "Zipper", cells: ["c0", "c1"] }), 288);
  assert.equal(count({ type: "XSum", value: 99 }), 72);
  assert.equal(count({ type: "Quad", topLeftCell: "c0", values: [0] }), 72);
  assert.equal(count({ type: "ContainExact", values: "3_3", cells: ["c0"] }), 72);
});

test("SameValues compares long repeated inputs inside a choice and cancels only shared visits", () => {
  const ids = (...cells) => cells.map((i) => "c" + i);
  const input = [
    [...Array(10).fill("c0"), ...ids(1, 4, 1)],
    [...Array(10).fill("c10"), ...ids(4, 1, 11)],
  ];
  const same = { type: "SameValues", cells: input.flat(), numSets: 2, splitCells: () => input };
  const other = { type: "Given", cell: "c0", values: [2] };
  const p = translate(parsed({ type: "Or", constraints: [same, other] }));
  const supported = new Engine(blank(4)).search(300, 300).samples
    .filter((g) => g[0] === 2 || (g[0] === g[10] && g[1] === g[11]));
  assert(supported.length > 72 && supported.length < 288);
  assert.equal(new Engine(p).search(300).count, supported.length);
});

test("partial jigsaws use explicit houses and leave the background free to repeat", () => {
  const noBoxes = { type: "NoBoxes" };
  const ids = cells => cells.map(i => "c" + i);
  const piece = { type: "Jigsaw", cells: ids([0, 1, 4, 5]) };
  const short = { type: "AllDifferent", cells: ids([7, 10, 11]) };
  const line = { type: "RegionSumLine", cells: ids([1, 2, 3]) };
  const solve = p => new Engine(p).search(600, 600).samples;
  const all = solve(translate(parsed(noBoxes)));
  assert.equal(all.length, 576);
  const p = translate(parsed(noBoxes, piece, short));
  assert.equal(p.houses.regions, false);
  assert.equal(p.elements.filter(e => e.kind === "unique").length, 2);
  const subset = all.filter(g => [[0, 1, 4, 5], [7, 10, 11]].every(
    a => new Set(a.map(i => g[i])).size === a.length));
  assert(subset.length && subset.length < all.length);
  assert.deepEqual(solve(p).map(String).sort(), subset.map(String).sort());
  const split = translate(parsed(noBoxes, piece, short, line));
  const expected = subset.filter(g => g[1] === g[2] + g[3]);
  assert(expected.length && expected.length < subset.length);
  assert.deepEqual(solve(split).map(String).sort(), expected.map(String).sort());
  assert.throws(() => translate(parsed(noBoxes, { ...piece, cells: ids([0, 1, 2]) })), Unsupported);
  const groups = translate(parsed(noBoxes, piece, { type: "DisjointSets" }));
  assert.deepEqual(groups.elements.slice(1).map(e => e.cells), [
    [0, 2, 8, 10], [1, 3, 9, 11], [4, 6, 12, 14], [5, 7, 13, 15],
  ]);
});

test("solver-only replication preserves address checks and editable document limits", () => {
  const rule = { type: "AllDifferent", cells: ["c1", "c4"] };
  const spread = parsed(...Array(2001).fill(rule));
  assert.throws(() => translate(spread), Unsupported);
  const p = translateForSearch(spread);
  assert.equal(p.elements.length, 2001);
  assert.throws(() => validate(p));
  assert.throws(() => translateForSearch(parsed({ ...rule, cells: ["c0", "c16"] })), Unsupported);
  assert.throws(() => checkExpandedRules({ ...p, elements: [{ kind: "even", cells: [16] }] }));
});

test("malformed SameValues sets stop translation before the reference splitter", () => {
  for (const numSets of [0, 1.5, 2, "not a count"]) {
    const t = {
      type: "SameValues",
      numSets,
      cells: ["c0", "c1", "c2"],
      splitCells: () => assert.fail("Invalid partition reached the reference splitter"),
    };
    assert.throws(() => translateForSearch(parsed(t)), Unsupported);
  }
});
