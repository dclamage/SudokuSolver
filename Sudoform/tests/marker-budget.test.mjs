import assert from "node:assert/strict";
import test from "node:test";
import { blank, ruleGroup, validate } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { preset } from "../dist/recipe-presets.js";
import {
  blankEdges,
  draftFamilies,
  markedEdges,
  openCount,
  undecidedEdges,
  withUndecided,
} from "../dist/undecided.js";
import { brushes, paintMarkers } from "../dist/draft-markers.js";
import { analyzeDraft, countDraftEdge } from "../dist/draft-analysis.js";
import { savedBudgets, validBudget } from "../dist/marker-target.js";
import { Workspace } from "../dist/session.js";

const solution = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
const rule = (kind, numbers) => ({ kind, cells: [], numbers });
const dots = () => [rule("negativeDifference"), rule("negativeRatio")];
const target = (count, op = "exact") => ({ op, count });
const exact = (count) => ({ count, capped: false });
function draft(n = 4, elements = dots()) {
  let p = blank(n);
  p.elements = elements;
  for (const family of draftFamilies(p).keys()) p = withUndecided(p, family, blankEdges(p, family));
  return validate(p);
}

test("private budgets separate public solutions, compatible answers and distinct marker layouts", () => {
  const p = draft();
  const snapshot = JSON.stringify(p);
  const b = target(14);
  const r = analyzeDraft(p, "dot", false, b);
  assert.deepEqual(r.total, exact(288));
  assert.deepEqual(r.budget.answers, exact(16));
  assert.deepEqual(r.budget.designs, exact(64));
  assert.deepEqual(r.budget.totals, [12, 14, 15, 16, 18]);
  assert.equal(r.budget.exhaustive, true);
  assert.deepEqual(r.counts[0], [8, 4, 4]);
  assert.equal(r.forced.length, 0);
  const q = paintMarkers(p, "dot", r.proposal);
  assert.equal(openCount(q), 0);
  assert.equal(markedEdges(q.elements, "dot").size, 14);
  assert.equal(new Engine(validate({ ...q, givens: r.answer })).search().count, 1);
  assert.deepEqual(analyzeDraft(p, "dot", false, target(16)).budget.designs, { count: 512, capped: true });
  const no = analyzeDraft(p, "dot", false, target(13));
  assert.deepEqual(no.total, exact(288));
  assert.deepEqual(no.budget.answers, exact(0));
  assert.deepEqual(no.budget.designs, exact(0));
  assert.equal(no.proposal, undefined);
  assert.deepEqual(no.forced, []);
  assert.equal(JSON.stringify(p), snapshot);
});

test("required ambiguities are edges, even with two allowed colors or two stacked marks", () => {
  const p = { ...draft(), givens: solution };
  const r = analyzeDraft(p, "dot", false, target(16));
  assert.deepEqual(r.budget.designs, exact(16));
  assert.equal(r.forced.length, 20);
  const q = paintMarkers(
    p,
    "dot",
    r.proposal.filter((d) => (d.cells[0] !== 0 && d.cells[0] !== 6) || d.cells[1] - d.cells[0] !== 1),
  );
  assert.equal(openCount(q), 2);
  const two = analyzeDraft(q, "dot", false, target(16));
  assert.equal(two.budget.placed, 14);
  assert.deepEqual(two.budget.answers, exact(1));
  assert.deepEqual(two.budget.designs, exact(4));
  assert.deepEqual(two.counts, [
    [0, 1, 1],
    [0, 1, 1],
  ]);
  assert.equal(two.forced.length, 0);
  const no = analyzeDraft(q, "dot", false, target(15));
  assert.deepEqual(no.budget.answers, exact(0));
  assert.deepEqual(no.total, exact(1));
  const strict = analyzeDraft({ ...q, eitherDotColor: false }, "dot", false, target(16));
  assert.deepEqual(strict.budget.answers, exact(0));
  const closed = paintMarkers(p, "dot", r.proposal);
  closed.elements.push({ kind: "dot", cells: [0, 1], value: 2 });
  const done = analyzeDraft(validate(closed), "dot", false, target(16));
  assert.deepEqual(done.budget.designs, exact(1));
  assert.equal(done.budget.placed, 16);
  assert.deepEqual(analyzeDraft(closed, "dot", false, target(15)).budget.answers, exact(0));
});

// Independent oracle. Materialize every small layout, solve the painted
// puzzles afresh and union their grids without using marker support tables.
function compare(p, family) {
  const edges = undecidedEdges(p, family);
  const tools = brushes(p, family);
  const layouts = [];
  for (let k = 0; k < tools.length ** edges.length; k++) {
    let bits = k;
    const plan = edges.map((cells) => {
      const i = bits % tools.length;
      bits = Math.floor(bits / tools.length);
      return { cells, brush: tools[i].id };
    });
    const q = validate(paintMarkers(p, family, plan));
    const answers = new Engine(q).search(300, 300).samples.map(String);
    if (answers.length) layouts.push({ plan, answers, n: markedEdges(q.elements, family).size });
  }
  assert(layouts.length);
  const placed = markedEdges(p.elements, family).size;
  for (const op of ["most", "least", "exact"])
    for (let count = placed - 1; count <= placed + edges.length + 1; count++) {
      if (count < 0) continue;
      const eligible = layouts.filter(({ n }) =>
        op === "least" ? n >= count : op === "most" ? n <= count : n === count,
      );
      const r = analyzeDraft(p, family, false, target(count, op));
      const union = (items) => new Set(items.flatMap((l) => l.answers)).size;
      assert.deepEqual(r.budget.answers, exact(union(eligible)));
      assert.deepEqual(r.budget.designs, exact(eligible.length));
      const forced = [];
      for (const [i, cells] of edges.entries()) {
        const counts = tools.map((t) => union(eligible.filter((l) => l.plan[i].brush === t.id)));
        const live = tools.filter((_, k) => counts[k]);
        if (live.length === 1) forced.push({ cells, brush: live[0].id });
        if (eligible.length) assert.deepEqual(r.counts[i], counts);
        assert.deepEqual(countDraftEdge(p, family, cells, target(count, op)), counts.map(exact));
      }
      assert.deepEqual(r.forced, forced);
      if (eligible.length)
        assert(
          eligible.some(
            (l) =>
              l.answers.includes(String(r.answer)) && l.plan.every((d, i) => r.proposal[i].brush === d.brush),
          ),
        );
      else assert(!r.proposal);
    }
}

test("per-edge counts and forced decisions agree with independent enumeration for fixed, flexible and custom costs", () => {
  const stamp = (label, formula, negative) => {
    const e = preset("dots", 4);
    return {
      ...e,
      label,
      marks: [],
      recipe: { ...e.recipe, formula, negative, area: "inside", family: "Test" },
    };
  };
  for (const elements of [
    dots(),
    [rule("negativeRatio")],
    [rule("negativeDifference", [1, 2])],
    [rule("negativeXV")],
    [stamp("Double", "b==2*a", true), stamp("Sum 5", "a+b==5", false)],
  ]) {
    const p = draft(4, elements),
      [family] = draftFamilies(p).keys();
    const r = analyzeDraft(p, family, false);
    const q = paintMarkers(p, family, r.proposal.slice(3));
    compare(q, family);
  }
});

test("intentions choose only the example while other open families stay independent", () => {
  const p = draft(4, [...dots(), rule("negativeXV")]);
  p.intentions = [{ layer: "digits", mask: 8, mode: "every", cells: [0], count: 0 }];
  const a = analyzeDraft(p, "dot", true, target(14));
  assert.equal(a.answer[0], 4);
  assert.equal(openCount(paintMarkers(p, "dot", a.proposal)), 24);
  assert.deepEqual(a.budget.answers, exact(16));
  p.intentions.push({ ...p.intentions[0], mask: 2 });
  const b = analyzeDraft(p, "dot", true, target(14));
  assert.equal(b.proposal, undefined);
  assert.deepEqual(b.budget, a.budget);
  assert.ok(analyzeDraft(p, "dot", false, target(14)).proposal);
});

test("unfinished 9×9 checks prove examples, never treat a sample as a proof of forced choices", () => {
  const p = draft(9);
  for (const count of [1, 20, 42, 60]) {
    const r = analyzeDraft(p, "dot", false, target(count));
    assert.equal(r.budget.exhaustive, false);
    assert.equal(r.budget.answers.capped, true);
    assert.equal(r.budget.designs.capped, true);
    assert.deepEqual(r.forced, []);
    assert(r.budget.observed[0].some((n) => n > 0));
    const q = paintMarkers(p, "dot", r.proposal);
    assert.equal(markedEdges(q.elements, "dot").size, count);
    assert.equal(new Engine(validate({ ...q, givens: r.answer })).search().count, 1);
  }
  const empty = analyzeDraft(p, "dot", false, target(0));
  assert.equal(empty.forced.length, 144);
  assert.deepEqual(empty.budget.designs, exact(1));
});

test("conditional clues and malformed budgets cannot quietly fall back to unrestricted analysis", () => {
  const group = ruleGroup("any", [rule("negativeRatio"), { kind: "values", cells: [0], numbers: [3] }]);
  const p = draft(4, [...dots(), group]);
  const r = analyzeDraft(p, "dot", false, target(14));
  assert.match(r.budget.reason, /ungrouped/);
  assert.equal(r.proposal, undefined);
  assert.deepEqual(countDraftEdge(p, "dot", [0, 1], target(14)), []);
  for (const b of [null, undefined, target(-1), target(1.5), target(481), target(1, "not")])
    assert(!validBudget(b));
  assert.deepEqual(
    [...savedBudgets([null, ["dot", target(1)], ["a", target(2)], ["xv", target(3000)]])],
    [["dot", target(1)]],
  );
});

test("budgets follow the local puzzle without changing undo or serialized puzzle data", () => {
  const store = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
  });
  try {
    const ws = new Workspace(),
      p = draft();
    ws.create(p);
    const saved = new Map([
      ["dot", target(13, "most")],
      ["family:Shared", target(2)],
    ]);
    const doc = JSON.stringify(ws.puzzle);
    assert(ws.saveBudgets(saved));
    assert.equal(JSON.stringify(ws.puzzle), doc);
    assert.equal(ws.canUndo, false);
    assert.deepEqual(new Workspace().markerBudgets, saved);
    ws.create(p);
    assert.equal(ws.markerBudgets.size, 0);
    ws.open(1);
    assert.deepEqual(ws.markerBudgets, saved);
  } finally {
    delete globalThis.localStorage;
  }
});
