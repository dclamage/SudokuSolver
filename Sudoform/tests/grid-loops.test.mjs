import test from "node:test";
import assert from "node:assert/strict";
import { framedGrid, checkGrid, gridEngine, publicGrid } from "../dist/custom-grid.js";
import { gridExample } from "../dist/grid-workspace.js";
import { gridSVG } from "../dist/grid-svg.js";
import { analyzeGrid } from "../dist/grid-analysis.js";
import { setLink } from "../dist/grid-loops.js";

// Walk all simple cycles starting at the smallest point. The same cycle
// walked in reverse has exactly the same set of undirected segments.
function cycles(edges) {
  const adjacency = new Map();
  for (const [k, [a, b]] of edges.entries()) {
    for (const [u, v] of [
      [a, b],
      [b, a],
    ]) {
      if (!adjacency.has(u)) adjacency.set(u, []);
      adjacency.get(u).push([v, k]);
    }
  }
  const result = new Map();
  for (const start of adjacency.keys()) {
    const used = new Set(),
      steps = [];
    function visit(i) {
      used.add(i);
      for (const [j, k] of adjacency.get(i)) {
        if (j < start || (j !== start && used.has(j))) continue;
        if (j === start && steps.length < 2) continue;
        steps.push(k);
        if (j === start) {
          const flags = edges.map((_, t) => (steps.includes(t) ? 1 : 2));
          result.set(flags.join(), flags);
        } else visit(j);
        steps.pop();
      }
      used.delete(i);
    }
    visit(start);
  }
  return [...result.values()];
}

function enumerate(p) {
  const graph = checkGrid(p).loops;
  const answers = [];
  const cells = cycles(graph.cells);
  for (const outer of cycles(graph.borders)) {
    if (
      !Object.entries(p.loops.numbers).every(([key, count]) => {
        const id = +key;
        const vertices = new Set([id, id + 1, id + 64, id + 65]);
        return (
          graph.borders.filter(([a, b], i) => outer[i] === 1 && vertices.has(a) && vertices.has(b)).length ===
          count
        );
      })
    )
      continue;
    for (const inner of cells) {
      if (
        p.loops.separate &&
        graph.inside.some(({ corners }, i) => inner[i] === 1 && outer[graph.borders.indexOf(corners)] === 1)
      )
        continue;
      const answer = inner.concat(outer);
      if (p.loops.marks.every((mark) => answer[graph.slot(mark)] === mark.value)) answers.push(answer);
    }
  }
  return answers;
}

function compare(p, expected) {
  const full = enumerate(p);
  if (expected !== undefined) assert.equal(full.length, expected);
  const g = checkGrid(p),
    offset = g.loops.cells.length;
  const key = (s, layer) =>
    String(layer === "cells" ? s.slice(0, offset) : layer === "borders" ? s.slice(offset) : s);
  for (const layer of [undefined, "cells", "borders"]) {
    const options = new Set(full.map((s) => key(s, layer)));
    const engine = gridEngine(p, g, false, [], layer);
    const proof = engine.search(options.size, options.size + 1);
    assert.equal(proof.capped, false);
    assert.equal(proof.count, options.size);
    assert.deepEqual(new Set(proof.samples.map((s) => key(s, layer))), options);
    const cap = 8;
    const result = analyzeGrid({ grid: p, cap, layer, candidates: true });
    assert.equal(result.count, Math.min(cap, options.size));
    assert.equal(result.capped, options.size > cap);
    if (!full.length) continue;
    for (const [i, mask] of result.masks.entries()) {
      for (const d of [1, 2]) {
        const n = new Set(full.filter((s) => s[i] === d).map((s) => key(s, layer))).size;
        assert.equal(!!(mask & d), n > 0);
        assert.equal(result.frequency[i * 16 + d - 1], Math.min(n, cap));
      }
    }
  }
}

test("each layer closes one loop regardless of traversal order, with optional crossing restrictions", () => {
  const p = gridExample("loops");
  compare(p, 208);
  p.loops.separate = true;
  compare(p, 57);
  const q = framedGrid("loops", 2, 2);
  compare(q, 13);
  q.loops.separate = true;
  compare(q, 1);
  q.loops.numbers[0] = 0;
  compare(q, 0);
});

test("zero forbids incident borders, a missing number leaves the square free, and no digit occupies a center", () => {
  const p = gridExample("loops");
  const g = checkGrid(p);
  const e = gridEngine(p, g);
  assert.equal(e.root.length, 12 + 24);

  assert(e.propagate(e.root));
  for (const i of g.loops.rings.get(65)) assert.equal(e.root[i], 2);
  assert.match(gridSVG(publicGrid(p), g), />0<\/text>/);
  delete p.loops.numbers[65];
  assert(gridEngine(p).search(208, 0).capped);
  assert.doesNotMatch(gridSVG(publicGrid(p), g), />0<\/text>/);
  p.givens[0] = 1;
  assert.throws(() => checkGrid(p));
});

test("a center portal creates new routes and leaves physical neighbors, clue anchors and border endpoints alone", () => {
  const p = gridExample("loops");
  p.holes = [2];
  const before = checkGrid(p);
  p.loops.portals = [[0, 130]];
  const g = checkGrid(p);
  assert.deepEqual(before.neighbors(0), g.neighbors(0));
  assert(!g.neighbors(0).includes(130));
  assert.deepEqual(before.loops.borders, g.loops.borders);
  for (const id of before.active) assert.deepEqual(before.point(id), g.point(id));
  assert.equal(g.loops.cells.length, before.loops.cells.length + 1);
  p.loops.marks.push({ layer: "cells", edge: [0, 130], value: 1 });
  assert(gridEngine(p).search(0).capped);
  compare(p);
  p.loops.separate = true;
  compare(p);
  assert.match(gridSVG(publicGrid(p), g), />A<\/text>/);
});

test("intentions, fixed marks and play entries have separate namespaces even on a shared pair of coordinates", () => {
  const p = gridExample("loops");
  const g = checkGrid(p);
  const cell = { layer: "cells", edge: [0, 1] };
  const border = { layer: "borders", edge: [0, 1] };
  setLink(p.loops.marks, cell, 1);
  setLink(p.loops.intentions, cell, 2);
  setLink(p.loops.intentions, border, 1);
  const zero = { layer: "borders", edge: [65, 66] };
  setLink(p.loops.intentions, zero, 2);
  const r = analyzeGrid({ grid: p, cap: 1000, candidates: true, layer: "borders" });
  assert.equal(r.goals[0].status, "impossible");
  assert.equal(r.goals[1].status, "open");
  assert.equal(r.goals[2].status, "forced");
  assert.deepEqual(r.privateAnswer, []);
  assert.equal(r.count, 16);
  assert(r.goals[0].witness?.length);
  assert.equal(r.goals[0].witness[g.loops.slots.cells.get(1)], 1);
  const q = publicGrid(p);
  assert.deepEqual(q.loops.intentions, []);
  assert.deepEqual(q.loops.marks, p.loops.marks);
  setLink(q.loops.marks, zero, 1);
  assert.equal(gridEngine(q).search(1).count, 0);
  assert.equal(gridEngine(p).search(1).count, 1);
  setLink(p.loops.marks, cell);
  setLink(p.loops.intentions, border);
  setLink(p.loops.intentions, zero);
  const open = analyzeGrid({ grid: p, cap: 1, layer: "borders" });
  assert.equal(open.goals[0].status, "open");
  assert.equal(open.privateAnswer[g.loops.slots.cells.get(1)], 2);
  assert.equal(open.goals[0].witness[g.loops.slots.cells.get(1)], 1);
});

test("the import check rejects invalid loops, repeated ports and anchors on removed cells", () => {
  const p = gridExample("loops");
  for (const portals of [
    [[0, 1]],
    [
      [0, 130],
      [0, 66],
    ],
    [[0, 131]],
    [[1, 1]],
  ])
    assert.throws(() => checkGrid({ ...p, loops: { ...p.loops, portals } }));
  for (const value of [null, -1, true, "0", 5])
    assert.throws(() => checkGrid({ ...p, loops: { ...p.loops, numbers: { 1: value } } }));
  for (const layer of ["cells", "borders", "other"])
    assert.throws(() =>
      checkGrid({ ...p, loops: { ...p.loops, marks: [{ layer, edge: [0, 130], value: 1 }] } }),
    );
  assert.throws(() => checkGrid({ ...p, holes: [65] }));
});

test("cutouts can separate required segments, and one portal across a cut is still a bridge", () => {
  for (const layer of ["cells", "borders"]) {
    const p = framedGrid("loops", 9, 9);
    p.holes = Array.from({ length: 9 }, (_, i) => i * 64 + 4);
    p.loops.marks = [
      [0, 1],
      [6, 7],
    ].map((edge) => ({ layer, edge, value: 1 }));
    for (const scope of [undefined, "cells", "borders"]) {
      const engine = gridEngine(p, undefined, false, [], scope);
      assert.equal(engine.boundedSearch(1, 1, 1)?.count, 0);
    }
  }
  const p = framedGrid("loops", 5, 2);
  p.holes = [2, 66];
  compare(p, 52);
  p.loops.portals = [[1, 3]];
  compare(p, 52);
  p.loops.marks = [{ layer: "cells", edge: [1, 3], value: 1 }];
  compare(p, 0);
  p.loops.portals.push([65, 67]);
  assert(gridEngine(p).search(1).count);
  compare(p);
});
