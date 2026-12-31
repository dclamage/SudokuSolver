import assert from "node:assert/strict";
import test from "node:test";
import { blank, ruleGroup, validate } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { edgeValue, compareEdge, editEdge } from "../dist/edge-analysis.js";
import { preset } from "../dist/recipe-presets.js";
import {
  blankEdges,
  draftFamilies,
  isUndecided,
  markerFamily,
  openCount,
  reconcileDrafts,
  undecidedEdges,
  withUndecided,
} from "../dist/undecided.js";
import { brushes, paintMarkers } from "../dist/draft-markers.js";
import { analyzeDraft, countDraftEdge } from "../dist/draft-analysis.js";
import { completeMarkers, withMarkers } from "../dist/marker-completion.js";
import { scl } from "../dist/scene.js";
import { Workspace } from "../dist/session.js";

const solution = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
const rule = (kind, numbers) => ({ kind, cells: [], numbers });
const dots = () => [rule("negativeDifference"), rule("negativeRatio")];
const paint = (p, brush, cells = [0, 1], family = "dot") => paintMarkers(p, family, [{ brush, cells }]);
function draft(n = 4, elements = dots()) {
  let p = blank(n);
  p.elements = elements;
  for (const family of draftFamilies(p).keys()) p = withUndecided(p, family, blankEdges(p, family));
  return validate(p);
}
const answers = (p) =>
  new Engine(validate(p))
    .search(300, 300)
    .samples.map((a) => a.join(""))
    .sort();
const classic = answers(blank(4));

test("undecided edges lift only their negatives and preserve true candidates and frequencies", () => {
  for (const n of [4, 6, 9, 16]) assert.equal(openCount(draft(n)), 2 * n * (n - 1));
  const p = draft();
  assert.deepEqual(answers(p), classic);
  assert.deepEqual(new Engine(p).trueCandidates(100), new Engine(blank(4)).trueCandidates(100));
  const q = paint(p, "blank", [1, 0]);
  assert.equal(openCount(q), 23);
  assert.deepEqual(
    answers(q),
    classic.filter((a) => Math.abs(+a[0] - a[1]) !== 1 && +a[0] !== 2 * a[1] && +a[1] !== 2 * a[0]),
  );
  assert.deepEqual(answers(paint(q, "open")), classic);
  assert.equal(openCount(p), 24);
  assert.equal(answers(draft(4, [...dots(), { kind: "values", cells: [0], numbers: [2] }])).length, 72);
});

test("one decision cannot silently settle a different family, even on the same edge", () => {
  const p = draft(4, [...dots(), rule("negativeXV")]);
  const v = paint(p, "v", [0, 1], "xv");
  assert.equal(openCount(v), 47);
  assert.equal(edgeValue(v, "dot", [0, 1]), -1);
  assert.equal(edgeValue(v, "xv", [0, 1]), 5);
  assert.deepEqual(
    answers(v),
    classic.filter((a) => +a[0] + +a[1] === 5),
  );
  const q = paint(v, "white");
  assert.deepEqual(
    answers(q),
    classic.filter((a) => ["23", "32"].includes(a.slice(0, 2))),
  );
  assert.equal(openCount(q), 46);
  assert.deepEqual(answers(paint(q, "open")), answers(v));
  const s = paint(q, "blank");
  assert.equal(edgeValue(s, "xv", [0, 1]), 5);
  assert.equal(edgeValue(s, "dot", [0, 1]), 0);
  assert.equal(answers(s).length, 48);
});

test("choice counts agree with every fresh 4×4 edit across all edges, ties and numbered dot settings", () => {
  for (const p of [
    draft(),
    { ...draft(), eitherDotColor: false },
    draft(4, [rule("negativeRatio", [2, 3]), rule("negativeDifference", [1, 2])]),
    draft(4, [rule("negativeXV")]),
  ]) {
    const [{ family, edges }] = p.undecided;
    const a = analyzeDraft(p, family, false);
    assert.equal(a.total.count, 288);
    for (const [i, cells] of edges.entries()) {
      const tools = brushes(p, family);
      const expected = tools.map(
        (t) => new Engine(validate(paint(p, t.id, cells, family))).search(300, 0).count,
      );
      assert.deepEqual(a.counts[i], expected);
    }
    assert.equal(a.forced.length, 0);
    if (a.proposal) {
      const finished = paintMarkers(p, family, a.proposal);
      assert.equal(openCount(finished), 0);
      assert.ok(answers(finished).includes(a.answer.join("")));
      assert.deepEqual(finished.givens, p.givens);
    }
  }
});

test("decisions that keep every public answer can be applied together, leaving ambiguous 1–2 open", () => {
  const p = draft();
  p.givens = solution;
  const a = analyzeDraft(p, "dot", false);
  assert.deepEqual(a.counts[0], [0, 1, 1]);
  assert.equal(a.forced.length, 20);
  const q = paintMarkers(p, "dot", a.forced);
  assert.equal(openCount(q), 4);
  assert.deepEqual(answers(q), [solution.join("")]);
  assert.ok(isUndecided(q, "dot", [1, 0]));
  const strict = { ...q, eitherDotColor: false };
  const b = analyzeDraft(strict, "dot", false);
  assert.equal(b.proposal, undefined);
  assert.deepEqual(b.counts[0], [0, 0, 0]);
  assert.equal(b.blocked.length, 4);
  assert.equal(answers(paint(strict, "white")).length, 0);
  assert.equal(answers(paint(strict, "black")).length, 0);
});

test("a capped or incomplete list never proves a forced choice from its sample", () => {
  const p = draft(9);
  const a = analyzeDraft(p, "dot", false);
  assert.ok(a.total.capped);
  assert.equal(a.counts, undefined);
  assert.deepEqual(a.forced, []);
  assert.equal(a.proposal.length, 144);
  assert.ok(countDraftEdge(p, "dot", [0, 1]).every((t) => t.capped));
  p.givens[0] = 2;
  p.givens[1] = 4;
  const fixed = analyzeDraft(p, "dot", false);
  assert.ok(fixed.total.capped);
  assert.ok(fixed.forced.some((d) => String(d.cells) === "0,1" && d.brush === "black"));
  assert.deepEqual(
    countDraftEdge(p, "dot", [0, 1]).map((t) => t.count),
    [0, 0, 512],
  );
});

test("private intentions select the displayed witness, leaving public counts and forced decisions alone", () => {
  const p = draft();
  p.intentions = [{ layer: "digits", mask: 8, mode: "every", cells: [0], count: 0 }];
  const a = analyzeDraft(validate(p), "dot", true);
  assert.equal(a.answer[0], 4);
  assert.equal(a.total.count, 288);
  assert.equal(a.forced.length, 0);
  p.intentions.push({ ...p.intentions[0], mask: 2 });
  assert.equal(analyzeDraft(p, "dot", true).proposal, undefined);
  assert.ok(analyzeDraft(p, "dot", false).proposal);
});

test("custom pair families cover only their declared area and preserve sibling stamps", () => {
  const mark = (label, formula, negative) => {
    const e = preset("dots", 4);
    return {
      ...e,
      label,
      marks: [],
      recipe: { ...e.recipe, formula, negative, area: "inside", family: "Test" },
    };
  };
  const ratio = mark("Double", "b==2*a", true);
  const sibling = mark("Sum 3", "a+b==3", false);
  const p = draft(4, [ratio, sibling]);
  const family = markerFamily(ratio);
  assert.equal(openCount(p), 16);
  assert.deepEqual(answers(p), classic);
  assert.throws(() => paint(p, "open", [1, 2], family), /covered/);
  const a = analyzeDraft(p, family, false);
  assert.deepEqual(a.counts[0], [192, 96, 48]);
  const q = paint(p, "stamp1", [0, 1], family);
  assert.equal(openCount(q), 15);
  assert.deepEqual(
    answers(q),
    classic.filter((s) => +s[0] + +s[1] === 3),
  );
  assert.deepEqual(answers(paint(q, "open", [1, 0], family)), classic);
  assert.ok(answers(paintMarkers(p, family, a.proposal)).includes(a.answer.join("")));
  ratio.recipe.family = "";
  const separate = draft(4, [ratio]);
  assert.equal(answers(paint(separate, "blank", [0, 1], markerFamily(ratio))).length, 192);
});

test("compare distinguishes an open edge from a confirmed blank with zero gained answers", () => {
  const p = draft();
  const r = compareEdge(p, { kind: "dot", cells: [0, 1], cap: 300 });
  assert.equal(r.current, -1);
  assert.deepEqual(
    r.options.map((o) => [o.value, o.public.count]),
    [
      [-1, 288],
      [0, 96],
      [1, 144],
      [2, 96],
    ],
  );
  for (const row of r.options.slice(1)) {
    assert.equal(row.change.gained.count, 0);
    assert.equal(row.change.kept.count, row.public.count);
    assert.equal(row.change.lost.count, 288 - row.public.count);
    assert.equal(openCount(editEdge(p, "dot", [0, 1], row.value)), 23);
  }
});

test("complete markers never repairs a confirmed blank in an active draft, and can finish without adding clues", () => {
  const p = draft();
  p.givens = solution;
  const req = { kind: "dot", black: false, protect: false };
  const bad = paint(p, "blank");
  assert.equal(completeMarkers(bad, req).plans.length, 0);
  assert.deepEqual(analyzeDraft(bad, "dot", false).forced, []);
  const solved = withMarkers(p, completeMarkers(p, req).plans[0]);
  assert.deepEqual(answers(solved), [solution.join("")]);
  assert.equal(openCount(solved), 0);
  const last = paint(solved, "open", [0, 4]);
  const plan = completeMarkers(last, req).plans[0];
  assert.equal(plan.additions.length, 0);
  assert.equal(openCount(withMarkers(last, plan)), 0);
});

test("open markers survive editable round trips and cannot leak into a published puzzle", () => {
  const p = draft();
  assert.deepEqual(answers(JSON.parse(JSON.stringify(p))), classic);
  assert.throws(() => scl(p), /undecided/);
  assert.doesNotThrow(() => scl(withUndecided(p, "dot", [])));
  for (const edges of [
    [[1, 0]],
    [
      [0, 1],
      [0, 1],
    ],
    [[0, 5]],
    [[3, 4]],
    [[0, 16]],
    [[0]],
    [[0, 1.1]],
  ])
    assert.throws(() => validate(withUndecided(p, "dot", edges)));
  assert.throws(() => validate({ ...p, undecided: p.undecided.concat(p.undecided) }));
  assert.throws(() => validate({ ...p, elements: [] }));
  const marked = { ...p, elements: [...p.elements, { kind: "dot", cells: [0, 1], value: 2 }] };
  assert.throws(() => validate(marked));
  reconcileDrafts(marked);
  assert.equal(openCount(validate(marked)), 23);
  marked.elements = [];
  reconcileDrafts(marked);
  assert.equal(marked.undecided, undefined);
});

test("ordinary palette placement, undo, redo, save and reload keep the correct pending count", () => {
  const store = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
  });
  try {
    const w = new Workspace();
    const p = draft();
    w.create(p);
    w.commit({ ...p, elements: p.elements.concat({ kind: "dot", cells: [0, 1], value: 2 }) });
    assert.equal(openCount(w.puzzle), 23);
    assert.ok(w.history(false));
    assert.equal(openCount(w.puzzle), 24);
    assert.ok(w.history(true));
    assert.equal(openCount(new Workspace().puzzle), 23);
  } finally {
    delete globalThis.localStorage;
  }
});

test("paint preserves styles on unchanged clues and refuses to remove grouped or stacked artwork", () => {
  const white = { kind: "dot", cells: [0, 1], value: 1, color: "#ee9900" };
  const p = draft(4, [...dots(), white]);
  assert.equal(paint(p, "white"), p);
  assert.equal(openCount(p), 23);
  assert.equal(undecidedEdges(p, "dot").length, 23);
  const q = draft(4, [...dots(), white, { kind: "ratio", cells: [0, 1], value: 2 }]);
  assert.throws(() => paint(q, "open"), /stacked/);
  const g = draft(4, [...dots(), ruleGroup("any", [white, { kind: "values", cells: [0], numbers: [3] }])]);
  assert.throws(() => paint(g, "open"), /group/);
  const conditional = draft(4, [
    ...dots(),
    ruleGroup("any", [rule("negativeRatio"), { kind: "values", cells: [0], numbers: [3] }]),
  ]);
  assert.equal(analyzeDraft(conditional, "dot", false).manual, true);
});
