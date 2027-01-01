import test from "node:test";
import assert from "node:assert/strict";
import { framedGrid, checkGrid, gridEngine, publicGrid } from "../dist/custom-grid.js";
import { gridExample } from "../dist/grid-workspace.js";
import { gridSVG } from "../dist/grid-svg.js";
import { analyzeGrid } from "../dist/grid-analysis.js";
import { setLink } from "../dist/grid-loops.js";
import { loopCounter } from "../dist/loop-search.js";
import { surveyLoopClues } from "../dist/loop-survey.js";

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

// Read turns by walking the two physical edges at each visited center.
// This reference never inspects the solver's continuation masks.
function matchesPearls(edges, path, pearls) {
  const adjacent = new Map();
  edges.forEach(([a, b], i) => {
    if (path[i] !== 1) return;
    for (const [u, v] of [
      [a, b],
      [b, a],
    ]) {
      if (!adjacent.has(u)) adjacent.set(u, []);
      adjacent.get(u).push(v);
    }
  });
  function turns(i) {
    const [a, b] = adjacent.get(i);
    return a + b !== 2 * i;
  }
  return Object.entries(pearls).every(([id, color]) => {
    const i = +id;
    if (!adjacent.has(i)) return false;
    return color === "black"
      ? turns(i) && !adjacent.get(i).some(turns)
      : !turns(i) && adjacent.get(i).some(turns);
  });
}
function compareSingle(p, all) {
  const g = checkGrid(p),
    graph = g.loops,
    game = p.loops;
  const edges = graph[game.only];
  const expected = all.filter((path) => {
    if (game.marks.some((m) => path[graph.slot(m)] !== m.value)) return false;
    if (game.only === "cells") return matchesPearls(edges, path, game.pearls);
    return Object.entries(game.numbers).every(([id, n]) => {
      const corners = [+id, +id + 1, +id + 64, +id + 65];
      return (
        edges.filter(([a, b], i) => path[i] === 1 && corners.includes(a) && corners.includes(b)).length === n
      );
    });
  });
  const engine = gridEngine(p, g);
  assert.equal(engine.root.length, edges.length);
  const r = engine.search(10000, 10000);
  assert.deepEqual(r.samples.map(String).sort(), expected.map(String).sort());
  const report = analyzeGrid({ grid: p, candidates: true, cap: 3 });
  assert.equal(report.count, Math.min(3, expected.length));
  if (!expected.length) return;
  for (let i = 0; i < edges.length; i++)
    for (const v of [1, 2]) {
      const count = expected.filter((path) => path[i] === v).length;
      assert.equal(report.frequency[i * 16 + v - 1], Math.min(count, 3));
      assert.equal(!!(report.masks[i] & v), count > 0);
    }
}

test("Masyu checks both neighbors of every pearl, including edges and cutouts", () => {
  for (const holes of [[], [65], [0, 195]]) {
    const p = framedGrid("masyu", 4, 4);
    p.holes = holes;
    const g = checkGrid(p);
    const all = cycles(g.loops.cells);
    assert.ok(all.length > 0);
    for (const i of g.active)
      for (const color of ["white", "black"]) {
        p.loops.pearls = { [i]: color };
        compareSingle(p, all);
      }
    if (!holes.length) {
      p.loops.pearls = { 0: "black", 1: "white", 195: "black" };
      compareSingle(p, all);
      p.loops.marks.push({ layer: "cells", edge: [0, 1], value: 2 });
      compareSingle(p, all);
    }
  }
});
test("Slitherlink counts only border cycles, including zero and rectangular cutouts", () => {
  for (const holes of [[], [64]]) {
    const p = framedGrid("slitherlink", 3, 2);
    p.holes = holes;
    const g = checkGrid(p);
    const all = cycles(g.loops.borders);
    assert.ok(all.length > 0);
    for (const id of g.active)
      for (let v = 0; v <= 4; v++) {
        p.loops.numbers = { [id]: v };
        compareSingle(p, all);
      }
    p.loops.numbers = { 0: 2, 66: 2 };
    p.loops.marks.push({ layer: "borders", edge: [0, 1], value: 1 });
    compareSingle(p, all);
  }
});
test("single-loop documents isolate clues and public copies exclude intentions", () => {
  const p = framedGrid("masyu", 3, 3);
  p.loops.pearls = { 0: "black" };
  p.loops.intentions.push({ layer: "cells", edge: [0, 1], value: 1 });
  const published = publicGrid(p);
  assert.deepEqual(published.loops.intentions, []);
  assert.equal(published.loops.only, "cells");
  assert.deepEqual(published.loops.pearls, p.loops.pearls);
  checkGrid(JSON.parse(JSON.stringify(published)));
  assert.throws(() => checkGrid({ ...p, format: "sudoform-grid-1" }));
  for (const patch of [
    { numbers: { 1: 2 } },
    { only: "rings" },
    { separate: true },
    { portals: [[0, 2]] },
    { pearls: { 999: "black" } },
    { pearls: { 0: "red" } },
  ])
    assert.throws(() => checkGrid({ ...p, loops: { ...p.loops, ...patch } }));
  const q = framedGrid("slitherlink", 3, 3);
  q.loops.marks = [{ layer: "cells", edge: [0, 1], value: 1 }];
  assert.throws(() => checkGrid(q));
});

test("multiple adjacent counts and pearls agree with independent cycles after cuts and private marks", () => {
  const sky = framedGrid("masyu", 4, 4);
  sky.loops.pearls = { 0: "black", 2: "white", 64: "white", 195: "black" };
  const paths = cycles(checkGrid(sky).loops.cells);
  compareSingle(sky, paths);
  sky.loops.intentions.push({ layer: "cells", edge: [0, 1], value: 2 });
  compareSingle(sky, paths);
  const p = framedGrid("slitherlink", 3, 3);
  for (const holes of [[], [65], [0, 130]]) {
    p.holes = holes;
    p.loops.numbers = {};
    const g = checkGrid(p);
    const graph = g.loops,
      all = cycles(graph.borders);
    for (let j = 0; j < all.length; j += 7) {
      const answer = all[j];
      for (const i of g.active) {
        if ((i + j) % 3 === 0) delete p.loops.numbers[i];
        else p.loops.numbers[i] = graph.rings.get(i).filter((k) => answer[k] === 1).length;
      }
      compareSingle(p, all);
      p.loops.numbers[1] = (answer[0] + j) % 4;
      compareSingle(p, all);
    }
  }
});

test("distinct loop witnesses count once at each cap, including beyond the shared pool cutoff", () => {
  const p = framedGrid("slitherlink", 4, 4);
  const g = checkGrid(p),
    all = cycles(g.loops.borders);
  assert.ok(all.length > 1024);
  const engine = gridEngine(p, g);
  for (const cap of [1, 8, 128, 129]) {
    const result = engine.trueCandidates(cap);
    for (let i = 0; i < engine.root.length; i++)
      for (const v of [1, 2]) {
        const expected = all.filter((a) => a[i] === v).length;
        assert.equal(result.frequency[16 * i + v - 1], Math.min(cap, expected));
      }
  }
});

test("loop maps and selected cells count additions, swaps and deletions against independent cycles", () => {
  for (const kind of ["masyu", "slitherlink"]) {
    const grid = framedGrid(kind, kind === "masyu" ? 4 : 3, kind === "masyu" ? 4 : 2);
    const game = grid.loops,
      graph = checkGrid(grid).loops,
      layer = game.only,
      edges = graph[layer];
    const all = cycles(edges);
    const pearl = kind === "masyu";
    const clues = pearl ? ["white", "black"] : [0, 1, 2, 3, 4];
    const field = pearl ? "pearls" : "numbers";
    game[field][0] = pearl ? "black" : 2;
    game[field][1] = pearl ? "white" : 0;
    game.intentions = [
      { layer, edge: edges[0], value: 1 },
      { layer, edge: edges[4], value: 2 },
    ];
    const before = structuredClone(grid);
    for (const cap of [1, 1000]) {
      for (const request of [
        ...clues.concat("erase").map((brush) => ({ brush })),
        { cell: 0 },
        { cell: 1 },
        { cell: 65 },
      ]) {
        const report = surveyLoopClues({ grid, cap, ...request });
        assert.equal(report.options.length, report.size);
        for (const { cell, clue, total, intended } of report.options) {
          const changes = { ...game[field] };
          if ("brush" in request)
            assert.equal(clue, changes[cell] === request.brush ? "erase" : request.brush);
          if (clue === "erase") delete changes[cell];
          else changes[cell] = clue;
          const ok = all.filter((path) =>
            pearl
              ? matchesPearls(edges, path, changes)
              : Object.entries(changes).every(([i, n]) => {
                  const vertices = [+i, +i + 1, +i + 64, +i + 65];
                  return (
                    edges.filter(([a, b], k) => path[k] === 1 && vertices.includes(a) && vertices.includes(b))
                      .length === n
                  );
                }),
          );
          assert.deepEqual(total, { count: Math.min(cap, ok.length), capped: ok.length > cap });
          assert.equal(
            intended,
            ok.some((path) => path[0] === 1 && path[4] === 2),
          );
        }
      }
    }
    assert.deepEqual(grid, before);
  }
});

test("clue surveys recover a dead loop and reject unrelated or ambiguous requests", () => {
  const grid = framedGrid("masyu", 4, 4);
  grid.loops.pearls[0] = "white";
  const report = surveyLoopClues({ grid, cap: 1, cell: 0 });
  assert.equal(report.current.count, 0);
  assert.deepEqual(
    report.options.map((o) => o.total.count),
    [0, 1, 1],
  );
  for (const request of [
    {},
    { cell: 4 },
    { brush: 3 },
    { cell: 1, brush: "black" },
    { brush: "white", cap: 0 },
  ])
    assert.throws(() => surveyLoopClues({ grid, cap: 1, ...request }));
  assert.throws(() => surveyLoopClues({ grid: framedGrid("loops", 4, 4), cap: 1, cell: 0 }));
});

test("shared witnesses after a cap agree with fresh edits and are private in exported artwork", () => {
  for (const kind of ["masyu", "slitherlink"]) {
    const grid = framedGrid(kind, 5, 5),
      g = checkGrid(grid),
      game = grid.loops;
    const layer = game.only;
    game.intentions.push({ layer, edge: g.loops[layer][3], value: 1 });
    const brush = kind === "masyu" ? "white" : 2;
    const report = surveyLoopClues({ grid, brush, cap: 4 });
    assert.equal(report.current.capped, true);
    for (const row of report.options) {
      const q = structuredClone(grid);
      q.loops[kind === "masyu" ? "pearls" : "numbers"][row.cell] = brush;
      const { count, capped } = gridEngine(q).search(4, 0);
      assert.deepEqual(row.total, { count, capped });
      assert.equal(row.intended, !!gridEngine(q, checkGrid(q), true).firstAnswer().length);
    }
    const privateSvg = gridSVG(grid, g, { private: true, loopSurvey: report });
    assert.match(privateSvg, /solutions/);
    assert.equal(gridSVG(grid, g, { loopSurvey: report }), gridSVG(grid, g));
  }
});

test("loop count retries discard partial answers and restore the normal branch choice", () => {
  const grid = framedGrid("slitherlink", 16, 16);
  const g = checkGrid(grid);
  const base = gridEngine(grid, g);
  const counter = loopCounter(grid.loops, g.loops);
  const first = base.search(1, 1);
  const answers = counter.count(128, 128);
  assert.equal(answers.capped, true);
  assert.equal(answers.count, 128);
  assert.equal(new Set(answers.samples.map(String)).size, 128);
  for (const answer of answers.samples) assert(base.propagate(Uint16Array.from(answer)));
  assert.deepEqual(counter.engine.search(1, 1).samples, first.samples);
  assert.deepEqual(analyzeGrid({ grid, cap: 128 }).examples, answers.samples.slice(0, 10));
});

// Enumerate geometry alone and derive the complement of each cycle.
// This oracle never branches on shading or calls the arrow propagator.
function yajilinAnswers(p) {
  const { active, index, loops: g } = checkGrid(p),
    game = p.loops.yajilin;
  const answers = [];
  for (const edges of cycles(g.cells)) {
    const visited = new Set(g.cells.filter((_, k) => edges[k] === 1).flat());
    const black = new Set(active.filter((i) => !visited.has(i) && !game.arrows[i]));
    if (g.cells.some(([a, b]) => black.has(a) && black.has(b))) continue;
    if (
      Object.entries(game.arrows).some(([key, a]) => {
        const id = +key;
        if (visited.has(id)) return true;
        if (a === "block") return false;
        const count = Array.from(black).filter((i) => {
          const row = Math.floor(i / 64) === Math.floor(id / 64),
            column = i % 64 === id % 64;
          switch (a.direction) {
            case "left":
              return row && i < id;
            case "right":
              return row && i > id;
            case "up":
              return column && i < id;
            case "down":
              return column && i > id;
          }
        }).length;
        return count !== a.count;
      })
    )
      continue;
    const values = edges.concat(active.map((i) => (black.has(i) ? 1 : 2)));
    if (p.loops.marks.some((m) => values[g.slot(m)] !== m.value)) continue;
    if (Object.entries(game.marks).some(([id, v]) => values[edges.length + index.get(+id)] !== v)) continue;
    answers.push(values);
  }
  return answers;
}

function compareYajilin(p) {
  const g = checkGrid(p),
    all = yajilinAnswers(p);
  const actual = gridEngine(p, g).search(all.length + 1, all.length + 1);
  assert.deepEqual(
    new Set(actual.samples.map(String)),
    new Set(all.map(String)),
    JSON.stringify(p.loops.yajilin),
  );
  const cap = 2,
    result = analyzeGrid({ grid: p, cap, candidates: true });
  assert.equal(result.count, Math.min(cap, all.length));
  assert.equal(result.capped, all.length > cap);
  if (all.length)
    for (let i = 0; i < all[0].length; i++) {
      assert.equal(
        result.masks[i],
        all.reduce((s, a) => s | a[i], 0),
      );
      for (const d of [1, 2])
        assert.equal(result.frequency[i * 16 + d - 1], Math.min(cap, all.filter((a) => a[i] === d).length));
    }
}
test("Yajilin arrows change the loop footprint and count across clues and holes", () => {
  for (const [width, height] of [
    [2, 2],
    [3, 3],
    [4, 3],
    [3, 4],
  ]) {
    const p = framedGrid("yajilin", width, height),
      active = checkGrid(p).active;
    compareYajilin(p);
    for (const id of active) {
      for (const direction of ["left", "right", "up", "down"])
        for (const count of [0, 1, 2]) {
          p.loops.yajilin.arrows = { [id]: { direction, count } };
          compareYajilin(p);
        }
      p.loops.yajilin.arrows = { [id]: "block" };
      compareYajilin(p);
    }
  }
  const p = framedGrid("yajilin", 5, 3),
    y = p.loops.yajilin;
  y.arrows = { 0: { direction: "right", count: 1 }, 1: "block" };
  assert.ok(yajilinAnswers(p).length);
  compareYajilin(p);
  delete y.arrows[1];
  p.holes = [1];
  compareYajilin(p);
  y.marks[2] = 2;
  compareYajilin(p);
  p.loops.marks.push({ layer: "cells", edge: [3, 4], value: 2 });
  compareYajilin(p);
});
test("Yajilin shade and segment intentions use independent private addresses", () => {
  const p = framedGrid("yajilin", 4, 4);
  const y = p.loops.yajilin;
  const all = yajilinAnswers(p);
  assert.ok(all.length > 2);
  y.intentions[0] = 1;
  p.loops.intentions = [{ layer: "cells", edge: [0, 1], value: 1 }];
  const res = analyzeGrid({ grid: p, cap: 1 });
  assert.deepEqual(res.privateAnswer, []);
  assert.deepEqual(
    res.goals.map((g) => [g.id, !!g.shade, g.status]),
    [
      [0, false, "open"],
      [0, true, "open"],
    ],
  );
  y.marks[0] = 2;
  const published = publicGrid(p);
  assert.deepEqual(published.loops.yajilin, { arrows: {}, marks: { 0: 2 }, intentions: {} });
  assert.deepEqual(published.loops.intentions, []);
  assert.equal(analyzeGrid({ grid: p, cap: 1 }).goals[1].status, "impossible");
});
test("Yajilin rejects mixed formats and masks, and public arrows contain only clues", () => {
  const p = framedGrid("yajilin", 3, 3),
    y = p.loops.yajilin;
  for (const a of [
    false,
    "left",
    null,
    { direction: "up", count: 16 },
    { direction: "left", count: -1 },
    { direction: "constructor", count: 0 },
  ]) {
    y.arrows[0] = a;
    assert.throws(() => checkGrid(p));
  }
  y.arrows[0] = { direction: "right", count: 1, note: "private" };
  assert.deepEqual(publicGrid(p).loops.yajilin.arrows[0], { direction: "right", count: 1 });
  y.marks[0] = 2;
  assert.throws(() => checkGrid(p));
  y.marks = { 1: 3 };
  assert.throws(() => checkGrid(p));
  y.marks = {};
  assert.throws(() => checkGrid({ ...p, format: "pencilshire-grid-5" }));
  assert.throws(() => checkGrid({ ...p, loops: { ...p.loops, pearls: {} } }));
});

test("Yajilin surveys recompute playable cells, reuse only gray answers and respect joint intentions", () => {
  for (const cap of [1, 200]) {
    const p = framedGrid("yajilin", 4, 3),
      y = p.loops.yajilin;
    y.arrows[1] = { direction: "right", count: 0 };
    y.intentions[0] = 1;
    p.loops.intentions = [{ layer: "cells", edge: [128, 129], value: 1 }];
    const original = JSON.stringify(p),
      g = checkGrid(p);
    const before = new Set(yajilinAnswers(p).map(String));
    for (const options of [
      { cell: 1 },
      { cell: 65 },
      { cell: 3 },
      { cell: 0 },
      { brush: { direction: "right", count: 0 } },
      { brush: "block" },
      { brush: "erase" },
    ]) {
      const r = surveyLoopClues({ grid: p, cap, ...options });
      assert.equal(r.goals, true);
      assert.equal(r.size, r.options.length);
      assert.equal(
        r.options.some((o) => o.cell === 0),
        false,
      );
      if (options.cell === 1) {
        assert.ok(r.options.some((o) => o.clue === "erase"));
        assert.ok(r.options.some((o) => o.clue === "block"));
      }
      if (options.brush?.direction === "right")
        assert.equal(r.options.find((o) => o.cell === 1).clue, "erase");
      for (const { cell, clue, total, intended, disjoint } of r.options) {
        const q = structuredClone(p);
        if (clue === "erase") delete q.loops.yajilin.arrows[cell];
        else q.loops.yajilin.arrows[cell] = clue;
        const all = yajilinAnswers(q);
        assert.deepEqual(total, { count: Math.min(cap, all.length), capped: all.length > cap });
        assert.equal(
          intended,
          all.some((a) => a[g.loops.cells.length] === 1 && a[g.loops.slot(p.loops.intentions[0])] === 1),
        );
        if (disjoint) assert.ok(!all.some((a) => before.has(String(a))));
      }
      assert.equal(JSON.stringify(p), original);
    }
  }
});
test("A Yajilin arrow can restore solutions after a contradiction, and erasing never reuses its count", () => {
  const p = framedGrid("yajilin", 3, 3);
  p.loops.yajilin.arrows[1] = { direction: "down", count: 2 };
  const r = surveyLoopClues({ grid: p, cap: 20, cell: 1 });
  assert.equal(r.current.count, 0);
  const replacement = r.options.find((o) => o.clue.direction === "down" && o.clue.count === 0);
  assert.equal(replacement.total.count, 1);
  assert.equal(replacement.disjoint, true);
  assert.equal(r.options.find((o) => o.clue === "erase").total.count, 5);
  p.loops.yajilin.arrows[1] = { direction: "down", count: 0 };
  const q = surveyLoopClues({ grid: p, cap: 1, brush: "erase" });
  assert.deepEqual(q.current, { count: 1, capped: false });
  assert.deepEqual(q.options[0].total, { count: 1, capped: true });
  assert.throws(() => surveyLoopClues({ grid: p, cap: 1, brush: "white" }));
  assert.throws(() => surveyLoopClues({ grid: p, cap: 1, brush: { direction: "toString", count: 0 } }));
  assert.throws(() => surveyLoopClues({ grid: p, cap: 1, brush: "erase", cell: 0 }));
});
