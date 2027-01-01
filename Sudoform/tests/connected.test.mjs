import { connectedLayers } from "../dist/connected-layers.js";
import { compileElement } from "../dist/rules.js";
import { areaSizes } from "../dist/area-sizes.js";
import { DigitQueue } from "../dist/digit-queue.js";
import { checkGrid, framedGrid, gridEngine, newGrid, publicGrid } from "../dist/custom-grid.js";
import { gridSVG } from "../dist/grid-svg.js";
import assert from "node:assert/strict";
import test from "node:test";
import { connectedValues, rectangularNeighbors } from "../dist/connected.js";
import { groupedProblem } from "../dist/answer-groups.js";
import { Engine } from "../dist/engine.js";
import { settingExamples } from "../dist/setting-examples.js";
import { linkedClue } from "../dist/link-presets.js";
import { connectionClue, plainConnection } from "../dist/connection-clue.js";
import { testLinked } from "../dist/linked.js";
import { blank, range, groups, validate } from "../dist/model.js";
import { routeEdges } from "../dist/route.js";

function connected(points, width) {
  if (!points.length) return false;
  const reached = new Set([points[0]]);
  for (const i of reached)
    for (const j of points)
      if (Math.abs((i % width) - (j % width)) + Math.abs(Math.floor(i / width) - Math.floor(j / width)) === 1)
        reached.add(j);
  return reached.size === points.length;
}

test("a compiled value set preserves every completion on partial, sparse, permuted scopes", () => {
  // Exhaust all three-valued assignments and all membership patterns.
  // The input has a hole, a boundary between rows and a narrow neck.
  const points = [4, 0, 8, 3, 5, 2],
    slots = [8, 4, 0, 6, 1, 3];
  for (const size of [undefined, 1, 2, 3, 4, 5, 6]) {
    const rule = connectedValues(slots, points, rectangularNeighbors(3), 5, size);
    const answers = [];
    const board = new Uint16Array(9).fill(7);
    for (let code = 0; code < 729; code++) {
      const digits = points.map((_, i) => 1 << (Math.floor(code / 3 ** i) % 3));
      const group = points.filter((_, i) => digits[i] !== 2);
      const ok = (!size || group.length === size) && connected(group, 3);
      if (ok) answers.push(digits);
      for (const [i, j] of slots.entries()) board[j] = digits[i];
      assert.equal(rule.filter(board), ok);
    }
    for (let code = 0; code < 729; code++) {
      const masks = points.map((_, i) => [5, 2, 7][Math.floor(code / 3 ** i) % 3]);
      for (const [i, j] of slots.entries()) board[j] = masks[i];
      const ok = rule.filter(board);
      for (const a of answers)
        if (a.every((d, i) => d & masks[i])) {
          assert(ok);
          assert(a.every((d, i) => d & board[slots[i]]));
        }
      assert.equal(board[2], 7);
    }
  }
});

test("named groups use physical adjacency, force bridges and respect exact capacity", () => {
  const problem = groupedProblem(
    [
      { id: "hidden", role: "helper", domains: [7] },
      { id: "paint", role: "answer", domains: [5, 7, 7, 7, 7, 1, 7] },
    ],
    (slot) => [
      connectedValues(
        range(7).map((i) => slot("paint", i)),
        [0, 1, 2, 3, 5, 6, 8],
        rectangularNeighbors(5),
        5,
        3,
      ),
    ],
  );
  const engine = new Engine(problem);
  assert(engine.propagate(engine.root));
  assert.deepEqual([...engine.root], [7, 5, 7, 2, 2, 7, 1, 2]);
  assert.equal(engine.search(200).count, 8);
  const line = connectedValues([0, 1, 2, 3, 4], [0, 1, 2, 3, 4], rectangularNeighbors(5), 5, 3);
  const b = Uint16Array.of(1, 7, 4, 7, 7);
  assert(line.filter(b));
  assert.deepEqual([...b], [1, 5, 4, 2, 2]);
  const split = Uint16Array.of(7, 2, 7, 7, 7);
  assert(line.filter(split));
  assert.deepEqual([...split], [2, 2, 5, 5, 5]);
});

test("linked checks share positions, use the right input letter and diagnose invalid samples", () => {
  const p = blank(4);
  const e = linkedClue("Neck", "Shared digit", [[1], [0, 2, 1]], "A==1; connected(B,1,3) == 3");
  p.elements = [e];
  validate(p);
  assert(testLinked(p, e, "1 131").valid);
  assert.equal(testLinked(p, e, "1 121").failure, 2);
  assert(!testLinked(p, e, "2 132").valid);
  assert(!plainConnection(p, e));
  for (const line of [
    "connected(C,1)",
    "connected(B,5)",
    "connected(B,1,1)",
    "connected(B,1)==0",
    "connected(B,1)==4",
    "connected(B)",
  ]) {
    e.linked.checks = line;
    assert.throws(() => validate(p));
  }
});

const demo = () => settingExamples.find((e) => e.tool === "connected").make();
// Independently enumerate simple cycles. A visit sets the shading and
// each route is counted only once regardless of start and orientation.
function loops(p, target) {
  const edges = routeEdges(4, p.route);
  const solutions = [];
  for (let start = 0; start < 16; start++) {
    const path = [start];
    function walk(i) {
      for (const j of [i + 1, i + 4, i - 1, i - 4]) {
        if (j < start || j >= 16 || Math.abs((i % 4) - (j % 4)) > 1) continue;
        if (j === start && path.length >= 4 && path[1] < i) {
          const colors = range(16).map((x) => (path.includes(x) ? 1 : 2));
          if (p.field.clues.some((v, k) => v && v !== colors[k])) continue;
          const light = range(16).filter((k) => colors[k] === 2);
          if ((target && light.length !== target) || !connected(light, 4)) continue;
          const links = edges.map(([u, v]) => {
            const k = path.indexOf(u);
            return k >= 0 &&
              (path[(k + 1) % path.length] === v || path[(k + path.length - 1) % path.length] === v)
              ? 1
              : 2;
          });
          solutions.push([...colors, ...colors, ...links]);
        } else if (!path.includes(j)) {
          path.push(j);
          walk(j);
          path.pop();
        }
      }
    }
    walk(start);
  }
  return solutions;
}

test("shading plus loop counts, projections and capped frequencies agree with direct cycle walks", () => {
  for (const [target, count, open] of [
    [4, 2],
    [5, 0],
    [6, 3],
    [undefined, 27],
    [undefined, 82, true],
  ]) {
    const p = demo();
    if (open) p.field.clues.fill(0);
    const full = loops(p, target);
    assert.equal(full.length, count);
    for (const source of ["field", "visit"]) {
      p.elements = [connectionClue(p, source, [2], range(16), target)];
      validate(JSON.parse(JSON.stringify(p)));
      assert.equal(plainConnection(p, p.elements[0]).target, target);
      for (const id of [undefined, "layout", "route"]) {
        const key = (s) => String(id === "layout" ? s.slice(0, 16) : id === "route" ? s.slice(16) : s);
        const expected = new Set(full.map(key));
        const e = new Engine(p, undefined, id ? [id] : undefined);
        const found = e.search(100, 100);
        assert(!found.capped);
        assert.equal(found.count, expected.size);
        assert.deepEqual(new Set(found.samples.map(key)), expected);
        const { masks, frequency } = e.trueCandidates(3);
        for (const [i, m] of masks.entries())
          for (const d of [1, 2]) {
            const n = new Set(full.filter((s) => s[i] === d).map(key)).size;
            assert.equal(!!(m & d), n > 0);
            assert.equal(frequency[i * 16 + d - 1], Math.min(3, n));
          }
      }
    }
  }
});

test("one linked clue combines graph checks on two layers and a shared visit", () => {
  const p = demo();
  const e = linkedClue(
    "Light bank",
    "Six connected light cells, ten connected visits and a visit in the second row.",
    [range(16), range(16).reverse(), [4]],
    "connected(A,2) == 6; connected(B,1) == 10; C == 1",
    "",
    ["none", "none", "ring"],
    [],
    ["field", "visit", "visit"],
  );
  p.elements = [e];
  validate(p);
  const expected = loops(p, 6).filter((s) => s[16 + 4] === 1);
  assert.equal(expected.length, 1);
  assert.deepEqual(new Engine(p).search(5, 5).samples, expected);
  const a = expected[0].slice(0, 16);
  const sample = [a.join(""), a.reverse().join(""), "1"].join(" ");
  assert(testLinked(p, e, sample).valid);
  e.linked.checks = "connected(A,2) == 6; connected(B,1) == 9";
  assert.equal(testLinked(p, e, sample).failure, 2);
  assert.equal(new Engine(p).search(1).count, 0);
});

test("a whole-grid set follows cutouts, scoped values stay inside their anchors, and public files preserve both", () => {
  const p = framedGrid("rectangle", 3, 2);
  p.symbols = 2;
  p.clues = [{ kind: "connected", values: [1], cells: [], value: 3 }];
  p.givens = { 0: 1, 2: 1 };
  assert.equal(gridEngine(p).search(99).count, 1);
  assert.deepEqual(gridEngine(p).trueCandidates(8).masks, [1, 1, 1, 2, 2, 2]);
  p.holes = [1];
  assert.equal(gridEngine(p).search(99).count, 0);
  p.clues[0].value = 5;
  assert.equal(gridEngine(p).search(99).count, 1);
  p.clues[0] = { kind: "connected", values: [1], cells: [2, 0, 64, 66] };
  // An unselected square cannot silently fill the gap between the two arms.
  assert.equal(gridEngine(p).search(99).count, 0);
  p.clues[0].cells.push(65);
  p.intentions[64] = 2;
  const q = JSON.parse(JSON.stringify(publicGrid(p)));
  assert.deepEqual(q.clues, p.clues);
  assert.deepEqual(q.intentions, {});
  assert.equal(gridEngine(q).search(99).count, 1);
  assert.match(gridSVG(q, checkGrid(q)), /#168578/);
  for (const values of [[], [1, 1], [3], [0], ["1"], null])
    assert.throws(() => checkGrid({ ...p, clues: [{ kind: "connected", cells: [], values }] }));
});

test("hexagon axes, square diagonals and wraps stay distinct", () => {
  const hex = newGrid("hex", 3);
  hex.rows = hex.columns = hex.regions = false;
  hex.symbols = 2;
  hex.givens = { 1: 1, 64: 1 };
  hex.clues = [{ kind: "connected", cells: [1, 64], values: [1] }];
  assert.equal(gridEngine(hex).search(100).count, 32);
  const q = framedGrid("rectangle", 3, 2);
  q.symbols = 2;
  q.givens = { 1: 1, 64: 1 };
  q.clues = hex.clues;
  assert.equal(gridEngine(q).search(100).count, 0);
  q.givens = { 2: 1, 64: 1 };
  q.clues = [{ kind: "connected", cells: [2, 64], values: [1] }];
  assert.equal(gridEngine(q).search(100).count, 0);
});
test("exact digit population uses full houses only, independently of scratch tests and layout states", () => {
  const p = blank(4);
  const e = connectionClue(p, "digit", [1, 2, 3], range(16), 11);
  p.elements = [e];
  const result = new Engine(p).search(8);
  assert.equal(result.count, 0);
  assert.equal(result.visits, 0);
  assert(testLinked(p, e, "1111111111144444").valid);
  p.houses = { rows: false, columns: false, regions: false };
  assert.equal(new Engine(p).search(1).count, 1);
  // In a digit + layout puzzle the same house arithmetic does not apply to shading.
  const q = demo();
  q.field.digits = q.route.digits = true;
  q.houses = undefined;
  q.regions = blank(4).regions;
  q.elements = [connectionClue(q, "field", [2], range(16), 6)];
  validate(q);
  assert.equal(new Engine(q).search(1).count, 1);
});

test("digit-set branching preserves house quotas and connectivity on open and impossible drafts", () => {
  // Enumerate binary layouts independently. Every 6x6 row must have
  // three odd digits and overlap the previous row to allow a connection.
  const popcount = range(64).map((x) => x.toString(2).split("1").length - 1);
  const rows = range(64).filter((x) => popcount[x] === 3);
  const columns = range(6);
  const cells = [];
  let layouts = 0;
  function extend(r, previous) {
    if (r === 6) {
      if (connected(cells, 6)) layouts++;
      return;
    }
    for (const row of rows) {
      if (!(row & previous)) continue;
      if (r % 2 && popcount[row & 7] + popcount[previous & 7] !== 3) continue;
      const chosen = columns.filter((c) => row & (1 << c));
      if (chosen.some((c) => columnsUsed[c] === 3)) continue;
      for (const c of chosen) {
        columnsUsed[c]++;
        cells.push(6 * r + c);
      }
      extend(r + 1, row);
      for (const c of chosen) {
        columnsUsed[c]--;
        cells.pop();
      }
    }
  }
  const columnsUsed = columns.map(() => 0);
  extend(0, 63);
  assert.equal(layouts, 0);
  for (const n of [6, 8]) {
    const p = blank(n);
    p.elements = [
      connectionClue(
        p,
        "digit",
        range(n / 2).map((i) => 2 * i + 1),
        range(n * n),
      ),
    ];
    const e = new Engine(p);
    const result = e.boundedSearch(100, 100, 15000);
    assert.equal(result?.count, n === 6 ? 0 : 100);
    assert.equal(result.capped, n === 8);
    assert.equal(new Set(result.samples.map(String)).size, result.count);
    for (const s of result.samples) {
      for (const house of groups(p)) assert.equal(new Set(house.map((i) => s[i])).size, n);
      assert(
        connected(
          range(n * n).filter((i) => s[i] % 2),
          n,
        ),
      );
    }
    assert.equal(e.boundedSearch(100, 0, 15000)?.count, result.count);
  }
});

test("an exact area rejects distant pieces and keeps only reachable extensions from both ends", () => {
  const cells = range(25);
  const rule = connectedValues(cells, cells, rectangularNeighbors(5), 1, 5);
  const b = new Uint16Array(25).fill(3);
  b[0] = b[24] = 1;
  assert(!rule.filter(b));
  b.fill(3);
  b[0] = b[4] = 1;
  assert(rule.filter(b));
  assert.deepEqual([...b], [...Array(5).fill(1), ...Array(20).fill(2)]);
  // A detour around a hole needs more cells than the quota.
  b.fill(3);
  b[0] = b[4] = 1;
  b[2] = 2;
  assert(!rule.filter(b));
  // Traversing cells already claimed must cost nothing.
  b.fill(3);
  b[0] = b[1] = b[2] = b[3] = 1;
  assert(rule.filter(b));
  assert.deepEqual(
    [...b.keys()].filter((i) => b[i] === 3),
    [4, 5, 6, 7, 8],
  );
});

test("sized reach and forced exits preserve every connected subset on arbitrary graphs", () => {
  let seed = 3284;
  const random = (max) => (seed = (seed * 16807) % 2147483647) % max;
  const cells = range(9);
  for (let r = 0; r < 32; r++) {
    const links = cells.map(() => []);
    for (const i of cells)
      for (let j = 0; j < i; j++)
        if (random(5) <= r % 3) {
          links[i].push(j);
          links[j].push(i);
        }
    const complete = cells.map(() => []);
    for (let bits = 1; bits < 512; bits++) {
      const take = cells.filter((i) => bits & (1 << i));
      const seen = new Set([take[0]]);
      for (const i of seen) for (const j of links[i]) if (take.includes(j)) seen.add(j);
      if (seen.size === take.length) complete[seen.size - 1].push(bits);
    }
    for (let size = 1; size <= 9; size++) {
      const rule = connectedValues(cells, cells, (i) => links[i], 5, size);
      for (let t = 0; t < 60; t++) {
        const input = Uint16Array.from(cells, () => [1, 5, 2, 7, 3, 6, 7][random(7)]);
        const valid = complete[size - 1].filter((bits) =>
          cells.every((i) => input[i] & (bits & (1 << i) ? 5 : 2)),
        );
        const b = input.slice();
        let ok = true;
        let prev;
        do {
          prev = b.slice();
          ok = rule.filter(b);
        } while (ok && b.some((v, i) => v !== prev[i]));
        if (!valid.length) continue;
        assert(ok);
        for (const bits of valid)
          for (const i of cells)
            assert.equal(b[i] & (bits & (1 << i) ? 5 : 2), input[i] & (bits & (1 << i) ? 5 : 2));
      }
    }
  }
});

test("connection scheduling reacts to changes in membership only", () => {
  const { cells, connection } = connectedValues([0, 1], [0, 1], rectangularNeighbors(2), 5);
  let calls = 0;
  const queue = new DigitQueue(4, 2, [
    {
      cells,
      connection,
      filter() {
        calls++;
        return true;
      },
    },
  ]);
  for (let start = 1; start < 16; start++)
    for (let subset = start; subset; subset = (subset - 1) & start) {
      if (start === subset) continue;
      calls = 0;
      assert(queue.propagate(Uint16Array.of(subset, 15), 0, start ^ subset));
      const status = (m) => (!(m & 5) ? "out" : m & ~5 ? "both" : "in");
      assert.equal(calls, Number(status(subset) !== status(start)));
    }
});

test("the size picker counts each layout or route once at each supported size", () => {
  const p = demo();
  p.elements = [];
  const answers = loops(p);
  const all = range(16);
  for (const read of ["field", "visit"])
    for (const id of [undefined, "layout", "route"])
      for (const goal of [undefined, 6, 5]) {
        const groups = id ? [id] : undefined;
        p.intentions = goal
          ? [{ layer: "layout", cells: all, mode: "exactly", mask: 2, count: goal }]
          : undefined;
        const saved = JSON.stringify(p);
        const bySize = new Map();
        for (const sol of answers) {
          const size = sol.slice(0, 16).filter((d) => d === 2).length;
          if (goal && size !== goal) continue;
          const key = String(id === "layout" ? sol.slice(0, 16) : id === "route" ? sol.slice(16) : sol);
          if (!bySize.has(size)) bySize.set(size, new Set());
          bySize.get(size).add(key);
        }
        const spec = { read, cells: all, values: [2], groups, protect: true };
        const partial = [];
        const actual = areaSizes(validate(p), spec, (b) => partial.push(b));
        const rows = Array.from(bySize, ([size, keys]) => ({ size, count: keys.size, exact: true })).sort(
          (a, b) => a.size - b.size,
        );
        assert.deepEqual(actual, { complete: true, rows });
        for (const batch of partial)
          for (const r of batch.rows) {
            assert(r.count > 0);
            assert(r.count <= bySize.get(r.size).size);
            if (r.exact) assert.equal(r.count, bySize.get(r.size).size);
          }
        if (goal) assert.equal(areaSizes(p, { ...spec, protect: false }).rows.length, 5);
        assert.equal(JSON.stringify(p), saved);
      }
});

test("a marked scope can contain a partial house and works with row and column rules disabled", () => {
  const p = blank(4);
  const cells = [0, 1, 2, 3, 4, 5];
  for (const open of [false, true]) {
    if (open) {
      p.houses = { rows: false, columns: false, regions: false };
      p.givens.fill(1, 6);
    }
    const boards = new Engine(p).search(5000, 5000).samples;
    for (const values of [[1], [1, 3], [1, 2, 4], [1, 2, 3, 4]]) {
      const counts = new Map();
      for (const b of boards) {
        const inside = cells.filter((i) => values.includes(b[i]));
        if (connected(inside, 4)) counts.set(inside.length, (counts.get(inside.length) ?? 0) + 1);
      }
      const result = areaSizes(p, { read: "digit", cells, values });
      assert(result.complete);
      assert.equal(result.rows.length, counts.size);
      for (const row of result.rows) {
        const count = counts.get(row.size);
        assert.equal(row.count, Math.min(100, count));
        assert.equal(row.exact, count <= 100);
      }
    }
  }
});

test("a bounded sample retains distinct witnesses and resets its visit budget", () => {
  const engine = new Engine(blank(4));
  const early = engine.sampleSpace(4, 250, 30);
  assert(!early.complete);
  assert(early.samples.length > 4 && early.samples.length < 250);
  const all = engine.search(300, 300);
  assert.equal(all.count, 288);
  assert(!all.capped);
  const keys = new Set(all.samples.map((s) => s.join()));
  assert.equal(new Set(early.samples.map((s) => s.join())).size, early.samples.length);
  for (const s of early.samples) assert(keys.has(s.join()));
  const none = engine.sampleSpace(1, 1, 0);
  assert.deepEqual(none, { samples: [], complete: false });
});

test("connected color layers preserve a frame, partial face rules and all label frequencies", () => {
  const width = 5,
    cells = range(25),
    inner = cells.filter((i) => i >= 5 && i < 20 && i % 5 !== 0 && i % 5 !== 4);
  const adjacent = rectangularNeighbors(width);
  const region = (mask, links = adjacent, target) => {
    const r = connectedValues(cells, cells, links, mask, target);
    r.connection.separateLayer = true;
    return r;
  };
  const a = region(2),
    z = region(4);
  const domains = Uint16Array.from(cells, (i) => (inner.includes(i) ? 6 : 4));
  const face = (i, d) =>
    compileElement(blank(4), {
      kind: "machine",
      cells: [i, i + 1, i + 5, i + 6],
      machine: {
        states: [
          { name: "start", start: true, accept: false },
          { name: "seen", accept: true, start: false },
        ],
        transitions: [
          { from: 0, to: 0, on: d === 2 ? "134" : "124" },
          { from: 0, to: 1, on: String(d) },
          { from: 1, to: 1, on: "*" },
        ],
        examples: [],
      },
    })[0];
  const squares = [6, 7, 11, 12].flatMap((i) => [face(i, 2), face(i, 3)]);
  for (const gap of [false, true])
    for (const n of [0, 7, 8]) {
      const root = domains.slice();
      if (gap) root[2] = 6;
      const filters = [a, z, ...squares.slice(0, n)];
      const engine = new Engine({ domains: root, symbols: 4, uniformDigits: true, filters });
      const variables = cells.filter((i) => root[i] === 6);
      const expected = [];
      for (const code of range(1 << variables.length)) {
        const b = root.slice();
        variables.forEach((i, k) => (b[i] = code & (1 << k) ? 2 : 4));
        if (
          ![2, 4].every((m) =>
            connected(
              cells.filter((i) => b[i] === m),
              width,
            ),
          )
        )
          continue;
        if (squares.slice(0, n).some((r, j) => !r.cells.some((i) => b[i] === (j % 2 ? 4 : 2)))) continue;
        expected.push(Array.from(b, (m) => (m === 2 ? 2 : 3)));
      }
      const { samples, capped } = engine.search(2048, 2048);
      assert(!capped);
      assert.deepEqual(samples.map(String).sort(), expected.map(String).sort());
      const tc = engine.trueCandidates(3);
      for (const i of cells)
        for (const d of [2, 3])
          assert.equal(tc.frequency[i * 16 + d - 1], Math.min(3, expected.filter((v) => v[i] === d).length));
      const combined = connectedLayers(4, filters, root);
      assert.equal(combined[0].cells.length, gap ? 25 : 9);
      if (!gap && n === 8) assert.equal(combined.length, 1);
    }
  const extra = domains.slice();
  extra[7] = 7;
  for (const [root, filters] of [
    [extra, [a, z]],
    [domains, [a, region(4, adjacent, 8)]],
    [
      domains,
      [a, region(4, (i) => (i === 0 ? [...adjacent(i), 6] : i === 6 ? [...adjacent(i), 0] : adjacent(i)))],
    ],
    [domains, [a, region(4, (i) => adjacent(i).filter((j) => i + j !== 13))]],
  ])
    assert.equal(connectedLayers(4, filters, root), filters);
});
