import test from "node:test";
import assert from "node:assert/strict";
import { blank, validate } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { startLogic, movesFor } from "../dist/logic.js";
import { impact } from "../dist/impact.js";
import { scl } from "../dist/scene.js";
import {
  digitSet,
  compileMachine,
  machineRule,
  readSequence,
  testMachine,
  diagnostics,
} from "../dist/machine.js";
import { enterValue, initialNotes } from "../dist/marks.js";
import { bit, digits } from "../dist/rules.js";

test("true candidate limits saturate independently and never change the set of digits", () => {
  const p = blank(4);
  p.givens[0] = 1;
  const engine = new Engine(p);
  const all = engine.search(300, 300).samples;
  for (const cap of [1, 2, 7, 8, 24, 72, 99, 10000]) {
    const { masks, frequency } = engine.trueCandidates(cap);
    for (let i = 0; i < 16; i++)
      for (let d = 1; d <= 4; d++) {
        const count = all.filter((row) => row[i] === d).length;
        assert.equal(frequency[i * 16 + d - 1], Math.min(count, cap));
        assert.equal(!!(masks[i] & bit(d)), !!count);
      }
  }
  for (const cap of [NaN, -1, 0, 1.1, 10001]) assert.throws(() => engine.trueCandidates(cap));
});

test("all dots cover ambiguous edges, independently of XV and strict nonconsecutive", () => {
  const p = blank(4);
  p.givens = new Engine(p).search(1).solution;
  const edges = [];
  for (let i = 0; i < 16; i++)
    for (const j of [i + 1, i + 4]) {
      if (j >= 16 || (j === i + 1 && i % 4 === 3)) continue;
      edges.push([i, j]);
    }
  for (const kind of ["negativeRatio", "negativeDifference", "negativeXV"]) {
    const marker = ([a, b]) => {
      const x = p.givens[a],
        y = p.givens[b];
      if (kind === "negativeXV") return x + y === 5 ? { kind: "xv", value: 5, cells: [b, a] } : undefined;
      const ratio = x === 2 * y || y === 2 * x;
      const diff = Math.abs(x - y) === 1;
      if (kind === "negativeRatio" ? !ratio : !diff) return;
      return {
        kind: "dot",
        value: (ratio && diff ? kind === "negativeDifference" : ratio) ? 2 : 1,
        cells: [b, a],
      };
    };
    p.elements = [{ kind, cells: [] }, ...edges.map(marker).filter(Boolean)];
    assert.equal(new Engine(validate(p)).search().count, 1);
    const removed = p.elements.pop();
    assert.equal(new Engine(p).search().count, 0);
    const report = impact(p, { ...removed, cells: [] }, 2, false);
    assert.equal(report.base, 0);
    assert.ok(
      report.placements.some((x) => x.count === 1 && removed.cells.every((i) => x.cells.includes(i))),
    );
    if (kind === "negativeRatio") {
      p.elements.push({ kind: "ratio", cells: removed.cells, value: 2 });
      assert.equal(new Engine(p).search().count, 1);
    }
    if (kind === "negativeDifference") {
      p.elements.push(removed, { kind: "nc", cells: [] });
      assert.equal(new Engine(p).search().count, 0);
    }
  }
});
test("Kropki color policy controls both kinds of negative rule and placement trials", () => {
  const grid = blank(4);
  grid.givens = new Engine(grid).search(1).solution;
  const edges = [];
  for (let i = 0; i < 16; i++)
    for (const j of [i + 1, i + 4]) {
      if (j >= 16 || (j === i + 1 && j % 4 === 0)) continue;
      const a = grid.givens[i],
        b = grid.givens[j];
      edges.push({ cells: [i, j], ratio: a === 2 * b || b === 2 * a, difference: Math.abs(a - b) === 1 });
    }
  const pair = edges.find((e) => e.ratio && e.difference).cells;
  for (const ratio of [true, false]) {
    const kind = ratio ? "negativeRatio" : "negativeDifference";
    const mark = { kind: "dot", value: ratio ? 2 : 1, cells: pair };
    const other = { ...mark, value: ratio ? 1 : 2 };
    const base = [
      { kind, cells: [] },
      ...edges
        .filter((e) => e.cells !== pair && (ratio ? e.ratio : e.difference))
        .map((e) => ({ ...mark, cells: e.cells })),
    ];
    const p = { ...grid, elements: [...base, other] };
    assert.equal(new Engine(validate(p)).search().count, 1);
    assert.match(scl(p).metadata.rules, /either color/);
    p.eitherDotColor = false;
    assert.equal(new Engine(validate(p)).search().count, 0);
    assert.match(scl(p).metadata.rules, ratio ? /without a black dot/ : /without a white dot/);
    p.elements = [...base, { kind: ratio ? "difference" : "ratio", value: other.value, cells: pair }];
    assert.equal(new Engine(validate(p)).search().count, 0);
    p.elements = [...base, { kind: ratio ? "ratio" : "difference", value: mark.value, cells: pair }];
    assert.equal(new Engine(validate(p)).search().count, 1);
    p.elements = base;
    const possible = (template) =>
      impact(p, template, 2, false).placements.some((x) => pair.every((i) => x.cells.includes(i)));
    assert.equal(possible(mark), true);
    assert.equal(possible(other), false);
    p.eitherDotColor = true;
    assert.equal(possible(other), true);
  }
  assert.throws(() => validate({ ...grid, eitherDotColor: "false" }));
});

test("given center marks restrict solving, private and corner marks never do", () => {
  const p = blank(4),
    options = {};
  enterValue(p, [0], "center", 1, options, undefined, true);
  enterValue(p, [0], "center", 3, options, undefined, true);
  enterValue(p, [0], "corner", 2, options, undefined, true);
  enterValue(p, [1], "center", 4, options);
  const engine = new Engine(validate(p));
  assert.equal(engine.search(300).count, 144);
  assert.equal(startLogic(p).masks[0], 5);
  assert.equal(engine.trueCandidates().masks[0], 5);
  const play = { entries: p.givens.slice(), notes: initialNotes(p) };
  enterValue(p, [0], "center", 1, options, play);
  assert.equal(play.notes.center[0], 4);
  assert.equal(play.notes.center[1], 0);
  assert.equal(p.givenMarks.center[0], 5);
  assert.equal(new Engine({ ...p, givens: [2, ...p.givens.slice(1)] }).search().count, 0);
  assert.deepEqual(scl(p).cells[0].slice(0, 2), [{ centremarks: ["1", "3"], pencilMarks: ["2"] }, {}]);
  p.centerHints = true;
  assert.equal(new Engine(p).search(300).count, 288);
  assert.equal(startLogic(p).masks[0], 15);
  assert.match(scl(p).metadata.rules, /center marks are optional hints/);
});
test("group entry, independent toggle, note recovery, cleanup and active-layer erase", () => {
  const p = blank(4),
    play = { entries: p.givens.slice(), notes: initialNotes(p) };
  const edit = (cells, mode, d, options = {}) => enterValue(p, cells, mode, d, options, play);
  edit([0], "center", 2);
  edit([0, 1], "center", 2);
  assert.deepEqual(play.notes.center.slice(0, 2), [2, 2]);
  edit([0, 1], "center", 2);
  assert.deepEqual(play.notes.center.slice(0, 2), [0, 0]);
  edit([0], "center", 2);
  edit([0, 1], "center", 2, { individual: true });
  assert.deepEqual(play.notes.center.slice(0, 2), [0, 2]);
  edit([1], "corner", 1);
  edit([1], "digit", 3);
  edit([1], "digit", 0);
  assert.equal(play.notes.center[1], 2);
  assert.equal(play.notes.corner[1], 1);
  edit([1], "corner", 0);
  assert.equal(play.notes.center[1], 2);
  edit([5, 6, 8, 12, 15], "corner", 2);
  edit([0], "digit", 2, { clean: true });
  assert.equal(play.notes.center[1], 0);
  assert.deepEqual(
    play.notes.corner.flatMap((x, i) => (x ? [i] : [])),
    [6, 15],
  );
  edit([6], "digit", 4, { discard: true });
  assert.equal(play.notes.corner[6], 0);
});

const machine = {
  states: [
    { name: "Start", start: true, accept: false },
    { name: "Saw 1", start: false, accept: false },
    { name: "Ends 12", start: false, accept: true },
  ],
  transitions: [
    { from: 0, to: 0, on: "*" },
    { from: 0, to: 1, on: "1" },
    { from: 1, to: 2, on: "2" },
  ],
  examples: [{ input: "112", accept: true }],
};
test("branching machines track complete paths and exact support after wildcard inputs", () => {
  const a = compileMachine(machine, 4);
  assert.equal(testMachine(a, readSequence("112", 4)).accepted, true);
  assert.equal(testMachine(a, readSequence("121", 4)).accepted, false);
  assert.deepEqual(testMachine(a, readSequence("???", 4)).support, [15, 1, 2]);
  assert.deepEqual(diagnostics(a), { possible: true, unreachable: [], dead: [] });
  assert.equal(digitSet("!1-3,5", 9), bit(4) | bit(6) | bit(7) | bit(8) | bit(9));
  assert.equal(digitSet("A-G", 16), 65024);
  for (const bad of ["", "!", "6", "4-1", "-", "4-", "No", "!1234"]) assert.throws(() => digitSet(bad, 4));
  for (const bad of [
    { states: [] },
    { transitions: [{ from: 1, to: 3, on: "*" }] },
    { examples: [{ input: "0", accept: true }] },
  ])
    assert.throws(() => compileMachine({ ...machine, ...bad }, 4));
});
test("machine propagation matches exhaustive enumeration for changing domains, multi-start, overlap and cycles", () => {
  const m = structuredClone(machine);
  m.states[1].start = true;
  m.transitions.push({ from: 2, to: 0, on: "odd" }, { from: 1, to: 1, on: "2-4" });
  const rule = machineRule(m, 4, [0, 1, 2, 3]);
  const recurse = (a, j, s, seq, support) => {
    if (j === 4) {
      if (s === 2) seq.forEach((d, i) => (support[i] |= bit(d)));
      return;
    }
    for (const d of digits(a[j])) {
      const next =
        s === 0
          ? d === 1
            ? [0, 1]
            : [0]
          : s === 1
            ? d === 2
              ? [1, 2]
              : d > 2
                ? [1]
                : []
            : d % 2
              ? [0]
              : [];
      for (const t of next) recurse(a, j + 1, t, [...seq, d], support);
    }
  };
  for (let z = 1; z <= 200; z++) {
    const b = Uint16Array.from([
      (z % 15) + 1,
      ((z * 11) % 15) + 1,
      (Math.floor(z / 3) % 15) + 1,
      ((z * 7) % 15) + 1,
    ]);
    const support = [0, 0, 0, 0];
    for (const start of [0, 1]) recurse(b, 0, start, [], support);
    assert.equal(rule.filter(b), !!support[0]);
    if (support[0]) assert.deepEqual([...b], support);
  }
});
test("formulas generate the same language as their integer arithmetic and bounded conditionals", async () => {
  const { generateMachine } = await import("../dist/formula.js");
  const formula = { start: "0", next: "s + d <= 10 ? s + d : -1", accept: "s == 10" };
  const check = (f, s) => testMachine(compileMachine(generateMachine(f, 9), 9), readSequence(s, 9)).accepted;
  assert.equal(check(formula, "136"), true);
  assert.equal(check(formula, "137"), false);
  const mod = { ...formula, next: "(s + d) % 3", accept: "!s" };
  for (let d = 1; d <= 9; d++)
    for (let e = 1; e <= 9; e++) assert.equal(check(mod, "" + d + e), (d + e) % 3 === 0);
  const peaks = { ...formula, next: "d > s && d <= n ? d : -1", accept: "s == n || s == n-1" };
  assert.equal(check(peaks, "128"), true);
  assert.equal(check(peaks, "219"), false);
  assert.equal(check(peaks, "123"), false);
  for (const next of [
    "s + d",
    "s%0",
    "s+",
    "(s",
    "n.foo",
    "x",
    "d ? 0",
    "-2",
    "s = 1",
    "constructor",
    "Infinity",
  ])
    assert.throws(() => generateMachine({ ...formula, next }, 9));
  assert.throws(() => generateMachine({ ...formula, accept: "d" }, 9));
});
test("interchangeable-digit optimization preserves exact and capped counts", () => {
  for (const p of [blank(4), blank(5, 1)]) {
    if (p.n === 5) {
      p.givens[0] = 1;
      p.givens[1] = 2;
    }
    const engine = new Engine(p);
    const all = engine.search(10000, 10000);
    assert.ok(all.count > 128 && !all.capped);
    const exact = new Uint32Array(p.n * p.n * 16);
    for (const row of all.samples) row.forEach((d, i) => exact[16 * i + d - 1]++);
    for (const cap of [3, 100, 10000]) {
      const t = engine.trueCandidates(cap);
      assert.deepEqual(
        t.frequency,
        Array.from(exact, (x) => Math.min(x, cap)),
      );
      assert.deepEqual(t.masks, engine.trueCandidates().masks);
    }
  }
});
test("machine lines travel through logical deductions, export and validation", () => {
  const p = blank(4);
  const line = {
    kind: "machine",
    description: "The line ends with a 1 then a 2.",
    label: "End",
    cells: [0, 1, 2],
    machine,
  };
  p.elements = [line];
  const data = scl(validate(p));
  assert.deepEqual(data.lines[0].wayPoints, [
    [0.5, 0.5],
    [0.5, 1.5],
    [0.5, 2.5],
  ]);
  assert.equal(data.underlays.length, 1);
  assert.match(data.metadata.rules, /ends with a 1/);
  assert.ok(movesFor(p, startLogic(p)).some((m) => m.title === "End" && m.remove.length === 2));
  const masks = new Engine(p).trueCandidates().masks;
  assert.deepEqual(masks.slice(0, 3), [12, 1, 2]);
  for (const bad of [{ machine: null }, { description: "" }, { label: "" }])
    assert.throws(() => validate({ ...p, elements: [{ ...line, ...bad }] }));
  assert.throws(() => validate({ ...p, givenMarks: { center: [1], corner: [2] } }));
});
