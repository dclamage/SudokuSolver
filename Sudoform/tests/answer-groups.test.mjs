import { emptyChaos } from "../dist/chaos.js";
import { normalizeRegions } from "../dist/region-plan.js";
import { exteriorCell, spot } from "../dist/exterior.js";
import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { blank, validate } from "../dist/model.js";
import { newField } from "../dist/fields.js";
import { answerOptions, answerParts, resolveScope, savedScopes } from "../dist/answer-scope.js";
import { emptyRoute, edgeId, routeEdges } from "../dist/route.js";
import { bit } from "../dist/rules.js";
import { groupedProblem, puzzleGroups } from "../dist/answer-groups.js";

const project = (p, ...groups) => new Engine(p, undefined, groups);
const witnesses = {
  symbols: 2,
  domains: Uint16Array.of(3, 3),
  filters: [],
  groups: [
    { id: "grid", length: 1, role: "answer" },
    { id: "hint", length: 1, role: "helper" },
  ],
};

test("a second helper witness cannot exhaust the public answer cap", () => {
  const engine = new Engine(witnesses);
  const exact = engine.search(2, 10);
  assert.equal(exact.count, 2);
  assert.equal(exact.capped, false);
  assert.deepEqual(
    exact.samples.map((a) => a[0]),
    [1, 2],
  );
  assert.equal(engine.search(1).capped, true);
  assert.equal(project(witnesses, "grid", "hint").search(5).count, 4);
  engine.root[0] = 1;
  assert.equal(engine.search(1).capped, false);
  assert.deepEqual(engine.trueCandidates(8).masks, [1, 3]);
  assert.equal(engine.trueCandidates(8).frequency[0], 1);
});

// Use full assignments as an independent set oracle. A candidate in an
// uncounted group can occur in more than one witness for the same answer.
function compare(engine, full, key, caps = [1, 2, 8, 500]) {
  const expected = new Set(full.map(key));
  const search = engine.search(expected.size, expected.size + 2);
  assert.equal(search.count, expected.size);
  assert(!search.capped);
  assert.deepEqual(new Set(search.samples.map(key)), expected);
  const grid = engine.root.length;
  const freq = Array.from({ length: grid * 16 }, () => new Set());
  for (const s of full) {
    const id = key(s);
    s.forEach((digit, i) => freq[i * 16 + digit - 1].add(id));
  }
  for (const cap of caps) {
    const { masks, frequency } = engine.trueCandidates(cap);
    assert.deepEqual(
      frequency,
      freq.slice(0, frequency.length).map((keys) => Math.min(keys.size, cap)),
    );
    assert.deepEqual(
      masks,
      masks.map((_, i) => full.reduce((m, s) => m | bit(s[i]), 0)),
    );
  }
  const parts = [0, 1, 2].map((i) => engine.countPart(100000, i, 3));
  assert.equal(
    parts.reduce((n, s) => n + s.count, 0),
    expected.size,
  );
}

test("named groups share one variable across rules, with independent answer and design counts", () => {
  const p = groupedProblem(
    [
      { id: "operation", role: "choice", domains: [3] },
      { id: "grid", role: "answer", domains: [3, 3] },
      { id: "hint", role: "helper", domains: [3] },
      { id: "copy", role: "derived", domains: [3] },
    ],
    (slot) => {
      const a = slot("grid"),
        b = slot("grid", 1),
        op = slot("operation"),
        h = slot("hint"),
        d = slot("copy");
      const imply = (i, j) => ({
        cells: [i, j],
        filter(x) {
          return x[i] !== 1 || x[j] !== 2;
        },
      });
      return [imply(a, h), imply(h, b), imply(op, a), imply(b, d), imply(d, b)];
    },
  );
  const full = [];
  for (const op of [1, 2])
    for (const a of [1, 2])
      for (const b of [1, 2])
        for (const h of [1, 2]) if (op >= a && a >= h && h >= b) full.push([op, a, b, h, b]);
  compare(new Engine(p), full, (s) => s.slice(1, 3).join());
  compare(project(p, "operation"), full, (s) => String(s[0]));
  compare(project(p, "operation", "grid"), full, (s) => s.slice(0, 3).join());
  compare(project(p, "hint", "copy"), full, (s) => s.slice(3).join());
  const contradiction = structuredClone(witnesses);
  contradiction.domains[1] = 0;
  compare(new Engine(contradiction), [], () => 0);
});

test("a large witness space requires only one completion per projected answer", () => {
  const p = groupedProblem(
    [
      { id: "private", role: "helper", domains: Array(80).fill(3) },
      { id: "public", role: "answer", domains: [7] },
    ],
    () => [],
  );
  const e = new Engine(p);
  assert.equal(e.boundedSearch(3, 1, 20), undefined);
  const result = e.boundedSearch(3, 3, 260);
  assert.equal(result.count, 3);
  assert.equal(result.capped, false);
  assert.deepEqual(
    e.estimate(8, () => 0),
    { estimate: 3, hits: 8, trials: 8 },
  );
  assert.equal(e.sampleSpace(2, 7).samples.length, 3);
  assert.equal(new Set(e.variedSamples(20).map((s) => s.at(-1))).size, 3);
  assert.equal(e.partition(32).length, 3);
});
test("invalid groups and answer selections never silently change identity", () => {
  for (const ids of [[], ["grid", "grid"], ["missing"]]) assert.throws(() => project(witnesses, ...ids));
  assert.throws(() => new Engine({ ...witnesses, groups: witnesses.groups.slice(1) }));
  const g = { id: "a", role: "answer", domains: [3] };
  assert.throws(() => groupedProblem([g, g], () => []));
  assert.throws(() => groupedProblem([g], (at) => [at("a", 1)]));
  assert.throws(() => groupedProblem([{ ...g, domains: [65536] }], () => []));
  assert.throws(() => project(blank(4), "layout"));
});

test("Star Battle hybrid counts digit grids and star patterns, including overlapping witnesses", () => {
  const p = blank(4);
  p.field = newField(4, "stars", true);
  p.field.allowed = [1, 3];
  const joint = new Engine(validate(p)).search(500, 500);
  assert.equal(joint.count, 104);
  const grids = project(p, "digits"),
    stars = project(p, "layout");
  assert.equal(grids.search(100).count, 100);
  assert.equal(stars.search(100).count, 2);
  compare(grids, joint.samples, (s) => s.slice(0, 16).join());
  compare(stars, joint.samples, (s) => s.slice(16).join());
  const summary = [];
  stars.trueCandidates(8, 0, { checked: (r) => summary.push([r.count, r.capped]) });
  assert.deepEqual(summary, [[2, false]]);
});

test("Escape the Grid counts by outside values without treating helpers as forced", () => {
  const p = blank(4);
  p.exterior = { cells: [exteriorCell(4, spot(4, -1, 1), "room")], paths: [] };
  const joint = new Engine(validate(p)).search(400, 400);
  assert.equal(joint.count, 288);
  compare(project(p, "exterior"), joint.samples, (s) => s[16]);
  compare(project(p, "digits"), joint.samples, (s) => s.slice(0, 16).join(), [1, 200]);
});

test("route edges distinguish loops on the same cells and shape labels do not multiply regions", () => {
  const p = blank(4);
  p.givens = Array.from("2134342112434312", Number);
  p.field = newField(4, "stars", true);
  p.route = emptyRoute(4, "loop", true);
  p.chaos = emptyChaos();
  const joint = new Engine(validate(p)).search(10000, 10000);
  assert(!joint.capped);
  assert.equal(project(p, "route").search(10).count, 6);
  assert.deepEqual(
    puzzleGroups(p).map((g) => g.length),
    [16, 16, 40, 16],
  );
  for (const ids of [
    ["digits"],
    ["layout"],
    ["route"],
    ["regions"],
    ["layout", "regions"],
    ["digits", "route", "layout"],
  ]) {
    function key(s) {
      return JSON.stringify([
        ids.includes("digits") && s.slice(0, 16),
        ids.includes("layout") && s.slice(16, 32),
        ids.includes("route") && s.slice(48, 72),
        ids.includes("regions") && normalizeRegions(s.slice(72)),
      ]);
    }
    compare(project(p, ...ids), joint.samples, key, [1, 8]);
  }
});

test("multi-layer selection survives reload per document without entering the puzzle or history", async (t) => {
  const { Workspace } = await import("../dist/session.js");
  const { selection, toggleGroup, knownMultiplicity } = await import("../dist/answer-picker.js");
  const store = new Map();
  const old = globalThis.localStorage;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
  });
  t.after(() => {
    if (old === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = old;
  });
  const w = new Workspace(),
    p = blank(4);
  p.chaos = emptyChaos();
  p.field = newField(4, "stars", true);
  w.create(p);
  const before = JSON.stringify(w.puzzle);
  const groups = puzzleGroups(w.puzzle);
  let ids = toggleGroup(groups, undefined, "digits");
  assert.deepEqual(ids, ["digits"]);
  ids = toggleGroup(groups, ids, "regions");
  assert.deepEqual(ids, ["digits", "regions"]);
  w.countGroups = ids;
  const group = { id: "scope-1", label: "First two", n: 4, marks: { digits: [0, 1] } };
  assert(w.saveScopes([group]));
  assert.deepEqual(new Workspace().answerScopes, [group]);
  assert.deepEqual(new Workspace().countGroups, ids);
  assert.equal(JSON.stringify(w.puzzle), before);
  assert.equal(w.canUndo, false);
  w.create(blank(4));
  assert.equal(w.countGroups, undefined);
  assert.deepEqual(w.answerScopes, []);
  w.open(1);
  assert.deepEqual(w.answerScopes, [group]);
  assert.deepEqual(w.countGroups, ids);
  assert.equal(toggleGroup(groups, ids, "layout"), undefined);
  assert.equal(selection(puzzleGroups({ ...p, chaos: undefined }), ids), undefined);
  const a = Array.from({ length: 48 }, (_, i) => (i < 32 ? 1 : (i % 4) + 1));
  const b = a.map((v, i) => (i < 32 ? v : 5 - v));
  b[20] = 2;
  const result = { samples: [a, b], count: 2, capped: false };
  assert.equal(knownMultiplicity(groups, ids, result), "Unique");
  assert.equal(knownMultiplicity(groups, ["layout"], result), "Multiple");
  assert.equal(knownMultiplicity(groups, ids, { ...result, capped: true }), undefined);
});

test("the editable star example fixes one grid but admits two patterns", async () => {
  const { settingExamples } = await import("../dist/setting-examples.js");
  const p = validate(settingExamples.find((e) => e.tool === "answers").make());
  assert.equal(new Engine(p).search(5).count, 2);
  assert.equal(project(p, "digits").search(5).count, 1);
  assert.equal(project(p, "layout").search(5).count, 2);
});

test("a rule can read one scalar more times than there are slots or filters", () => {
  let calls = 0;
  const p = groupedProblem([{ id: "flag", role: "answer", domains: [3] }], (at) => [
    {
      cells: [at("flag"), at("flag"), at("flag")],
      filter(board) {
        assert.ok(++calls <= 3, "unchanged reads must not requeue the filter");
        return this.cells.every((i) => board[i] === board[0]);
      },
    },
  ]);
  assert.equal(new Engine(p).search(2).count, 2);
  assert.equal(calls, 3);
});

test("one shared dot budget distinguishes possible grids from possible designs", () => {
  // Two independent edges have a fixed 1 at one end. With all dots given,
  // 1–2 permits white or black, and 1–4 requires an unmarked edge.
  const p = groupedProblem(
    [
      { id: "ends", role: "answer", domains: [bit(2) | bit(4), bit(2) | bit(4)] },
      { id: "marks", role: "choice", domains: [7, 7] },
    ],
    (at) => {
      const blank = bit(1);
      const dots = bit(2) | bit(3);
      const rules = [0, 1].map((i) => {
        const end = at("ends", i),
          mark = at("marks", i);
        return {
          cells: [end, mark],
          filter(b) {
            return !!((b[end] & bit(2) && b[mark] & dots) || (b[end] & bit(4) && b[mark] & blank));
          },
        };
      });
      const l = at("marks"),
        r = at("marks", 1);
      rules.push({
        cells: [l, r],
        filter(b) {
          return !!((b[l] & blank && b[r] & dots) || (b[l] & dots && b[r] & blank));
        },
      });
      return rules;
    },
  );
  const full = [
    [2, 4, 2, 1],
    [2, 4, 3, 1],
    [4, 2, 1, 2],
    [4, 2, 1, 3],
  ];
  compare(new Engine(p), full, (s) => s.slice(0, 2).join());
  compare(project(p, "marks"), full, (s) => s.slice(2).join());
  const both = new Engine(p);
  both.root[0] = both.root[1] = bit(2);
  assert.equal(both.search(1).count, 0);
});

test("selected cells give the right distinct counts and candidate frequencies even on a symmetric grid", () => {
  const p = blank(4);
  for (const given of [0, 1]) {
    p.givens[0] = given;
    const full = new Engine(p).search(400, 400).samples;
    for (const positions of [[0], [0, 1], [2, 6, 9], [1, 5, 9, 13], [0, 4, 8, 12, 1, 5, 9, 13]]) {
      const selected = project(p, { group: "digits", positions });
      compare(selected, full, (s) => positions.map((i) => s[i]).join());
    }
  }
});

test("mixed selected digits and layout witnesses count once even when all other cells vary", () => {
  const p = blank(4);
  p.field = newField(4, "stars", true);
  p.field.allowed = [1, 3];
  const full = new Engine(p).search(400, 400).samples;
  for (const [digits, layout] of [
    [[0], [1]],
    [
      [1, 2, 3, 4],
      [2, 5, 9],
    ],
    [
      [1, 5],
      [1, 5],
    ],
  ]) {
    const engine = project(p, { group: "digits", positions: digits }, { group: "layout", positions: layout });
    compare(engine, full, (s) => [...digits.map((i) => s[i]), ...layout.map((i) => s[16 + i])].join());
  }
});
test("selected visits and links are independent of route completions", () => {
  const p = blank(4);
  p.route = emptyRoute(4);
  p.route.cover = "some";
  p.houses = { rows: false, columns: false, regions: false };
  const search = new Engine(validate(p)).search(10000, 10000);
  assert(!search.capped);
  for (const positions of [[0], [0, 1, 5, 6], [16, 17], [1, 16, 18, 24]]) {
    compare(project(p, { group: "route", positions }), search.samples, (s) =>
      positions.map((i) => s[i]).join(),
    );
  }
});
test("unknown, duplicate or unstable positions cannot silently change the count", () => {
  const p = blank(4);
  for (const positions of [[], [0, 0], [16], [-1], [1.5], ["2"]])
    assert.throws(() => project(p, { group: "digits", positions }));
  assert.throws(() => project(p, "digits", { group: "digits", positions: [0] }));
  p.chaos = emptyChaos();
  assert.throws(() => project(p, { group: "regions", positions: [1] }), /whole/);
});

test("a filled pattern cache and collisions preserve distinct frequencies above and below the cap", () => {
  const problem = groupedProblem([{ id: "digits", domains: [31, 31, 31, 31, 7], role: "answer" }], () => []);
  const full = new Engine(problem).search(2000, 2000);
  assert.equal(full.count, 1875);
  const publicCells = [0, 1, 2, 3];
  compare(
    project(problem, { group: "digits", positions: publicCells }),
    full.samples,
    (s) => s.slice(0, 4).join(),
    [1, 2, 8, 125, 128, 129, 625, 640],
  );
});

test("answer groups use physical outside addresses even after another clue is inserted or removed", () => {
  const p = blank(4);
  const a = exteriorCell(4, spot(4, -1, 2), "room"),
    b = exteriorCell(4, spot(4, -1, 0), "room");
  p.exterior = { cells: [a, b], paths: [] };
  const s = { id: "scope-1", label: "Top", n: 4, marks: { exterior: [a.id] } };
  for (const order of [[a, b], [b, a], [a]]) {
    p.exterior.cells = order;
    const choice = resolveScope(validate(p), s);
    assert.deepEqual(choice.parts, [{ group: "exterior", positions: [order.indexOf(a)] }]);
    const full = new Engine(p).search(400, 400);
    compare(new Engine(p, undefined, choice.parts), full.samples, (t) => t[16 + order.indexOf(a)]);
  }
  p.exterior.cells = [b];
  assert.equal(resolveScope(p, s), undefined);
});

test("visits and portal links stay distinct across route edits and missing links disable a group", () => {
  const p = blank(4);
  p.route = emptyRoute(4, "loop", true);
  p.route.portals = [[0, 15]];
  const s = {
    id: "scope-2",
    label: "Endpoints",
    n: 4,
    marks: { visits: [0, 15], links: [edgeId(15, 0), edgeId(1, 0)] },
  };
  for (const diagonal of [false, true]) {
    p.route.diagonal = diagonal;
    const edges = routeEdges(p.n, p.route);
    const spot = edges.findIndex(([a, b]) => a === 0 && b === 15);
    assert.deepEqual(resolveScope(p, s).parts, [
      { group: "route", positions: [0, 15, 16 + spot, 16 + edges.findIndex(([a, b]) => a === 0 && b === 1)] },
    ]);
  }
  p.route.portals = [];
  assert.equal(resolveScope(p, s), undefined);
  assert.equal(resolveScope(blank(9), s), undefined);
});

test("saved selections, live status, names and small exhaustive proofs use the same answer identity", async () => {
  const { answerPicker, knownMultiplicity, toggleGroup, selection } =
    await import("../dist/answer-picker.js");
  const { candidatesFromCheck } = await import("../dist/session.js");
  const p = blank(4);
  p.field = newField(4, "stars", true);
  const item = { id: "scope-1", label: "<Pair> & test", n: 4, marks: { digits: [0], layout: [4] } };
  const list = savedScopes([
    null,
    item,
    item,
    { ...item, id: "bad" },
    { ...item, id: "scope-2", marks: { digits: [0, 0] } },
    { ...item, id: "scope-3", marks: { digits: [] } },
  ]);
  assert.deepEqual(list, [item]);
  const options = answerOptions(p, list);
  const ids = toggleGroup(options, ["layout"], item.id);
  assert.deepEqual(selection(options, ids), [item.id]);
  assert.deepEqual(toggleGroup(options, ids, "digits"), ["digits"]);
  assert.equal(toggleGroup(options, ids, item.id), undefined);
  assert.equal(selection(options, ["layout", item.id]), undefined);
  assert.match(answerPicker(options, ids, ""), /&lt;Pair&gt; &amp; test/);
  assert.equal(selection(answerOptions(blank(4), list), ids), undefined);
  const parts = answerParts(options, ids);
  const sample = new Engine(p).search(1).solution;
  const copy = sample.slice();
  copy[5] = copy[5] === 1 ? 2 : 1;
  const proof = { count: 2, capped: false, samples: [sample, copy] };
  assert.equal(knownMultiplicity(options, ids, proof), "Unique");
  assert.equal(candidatesFromCheck(p, proof, 8, parts).frequency[sample[0] - 1], 1);
  copy[20] = copy[20] === 1 ? 2 : 1;
  assert.equal(knownMultiplicity(options, ids, proof), "Multiple");
  assert.equal(candidatesFromCheck(p, proof, 8, parts).frequency[sample[0] - 1], 2);
});
