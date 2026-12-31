import test from "node:test";
import assert from "node:assert/strict";
import { framedGrid, checkGrid, gridEngine, publicGrid, coordKey } from "../dist/custom-grid.js";
import { gridExample, GridWorkspace } from "../dist/grid-workspace.js";
import { gridSVG } from "../dist/grid-svg.js";
import { analyzeGrid } from "../dist/grid-analysis.js";
import { balances, midpoint, sideAt, pairKey, center } from "../dist/grid-geometry.js";
import { edgeId } from "../dist/route.js";
import { edgeKey } from "../dist/recipe.js";
import { setWall, wallMap } from "../dist/grid-wall-map.js";

test("a physical border has one address on both sides and remains independent of graph layer", () => {
  for (const key of [edgeId, edgeKey]) {
    assert.equal(key(3, 1), 259);
    assert.notEqual(key(0, 258), key(1, 2));
    assert.equal(key(4095, 2048), key(2048, 4095));
  }
  const p = framedGrid("loops", 16, 9);
  p.holes = [65, 131, 260];
  const { mesh, loops } = checkGrid(p);
  for (const side of mesh.inside) {
    const [a, b] = side.cells;
    const [x, y] = midpoint(side.corners);
    assert.deepEqual([x, y], midpoint(side.cells, center));
    for (const d of [-0.21, 0, 0.21]) {
      const dx = a + 1 === b ? d : 0,
        dy = a + 1 === b ? 0 : d;
      assert.equal(sideAt(mesh, x + dx, y + dy), side);
      assert.equal(sideAt(mesh, x + dy, y + dx, true), side);
    }
    assert.notEqual(loops.slots.cells.get(pairKey(a, b)), loops.slots.borders.get(side.key));
  }
  for (const [x, y] of [
    [0, 0],
    [0.5, 0.5],
    [-1, 1],
    [2, 2],
    [100, 30],
  ])
    assert.equal(sideAt(mesh, x, y), undefined);
  assert.equal(new Set([...mesh.sides.values()].map((s) => s.key)).size, mesh.sides.size);
});

test("wall anchors, selected coordinates, givens, goals and paths survive slot renumbering and undo", () => {
  const p = gridExample("runs");
  const end = coordKey(3, 5);
  p.givens[end] = 2;
  p.intentions[197] = 2;
  p.clues.push({ kind: "thermo", cells: [196, 197] });
  p.runs.walls.push([67, 131]);
  const before = checkGrid(p);
  const workspace = new GridWorkspace();
  workspace.add(p);
  workspace.edit((q) => q.holes.push(0));
  const g = checkGrid(workspace.puzzle);
  assert.equal(g.index.get(end), before.index.get(end) - 1);
  assert.deepEqual(g.point(end), before.point(end));
  assert(g.runs.blocked.has(pairKey(67, 131)));
  assert.equal(g.runs.horizontal.member[g.index.get(67)].length, 3);
  assert.deepEqual(workspace.puzzle.clues, p.clues);
  assert.deepEqual(workspace.puzzle.intentions, p.intentions);
  assert.equal(workspace.puzzle.givens[end], 2);
  assert.throws(() => workspace.edit((q) => q.holes.push(197)));
  assert.throws(() => workspace.edit((q) => q.holes.push(67)));
  workspace.undo();
  assert.deepEqual(workspace.puzzle, p);
  workspace.undo(true);
  assert.equal(checkGrid(workspace.puzzle).index.get(end), g.index.get(end));
  const art = gridSVG(publicGrid(p), before);
  assert(!art.includes("data-wall"));
  assert(art.includes("3,1 3,2"));
  assert.deepEqual(publicGrid(p).intentions, {});
});

test("a rectangular draft can be repaired from zero and the map checks private intentions separately", () => {
  const p = gridExample("runs");
  const g = checkGrid(p);
  assert.equal(g.active.length, 20);
  assert.deepEqual([g.width, g.height], [6, 4]);
  const start = analyzeGrid({ grid: p, cap: 8, candidates: true, wallMap: true });
  assert.equal(start.count, 6);
  assert.equal(start.walls.options.length, 8);
  const first = pairKey(67, 131),
    second = pairKey(69, 70);
  const walls = p.runs.walls;
  setWall(walls, g.mesh.sides.get(first), true);
  const result = analyzeGrid({ grid: p, cap: 8, wallMap: true });
  assert.equal(result.count, 0);
  assert(result.walls.complete);
  const count = (key) => result.walls.options.find((o) => o.key === key)?.count;
  assert.equal(count(first), 6);
  assert.equal(count(second), 1);
  setWall(walls, g.mesh.sides.get(second), true);
  const unique = analyzeGrid({ grid: p, cap: 8, candidates: true });
  assert.equal(unique.count, 1);
  assert(unique.masks.every((m) => m && !(m & (m - 1))));
  p.intentions[g.active[0]] = 1 << (unique.examples[0][0] === 1 ? 1 : 0);
  setWall(walls, g.mesh.sides.get(second), false);
  const options = wallMap(p, checkGrid(p), 1);
  assert.equal(options.options.find((o) => o.key === second).intended, false);
  assert.equal(options.options.find((o) => o.key === first).capped, true);
});

// Enumerate every legal assignment directly in row/column coordinates,
// without using the compiler's run extraction or its histogram shortcut.
function enumerate(p) {
  const { width, height } = p.frame;
  const active = [],
    lines = [];
  const stopped = (a, b) => p.runs.walls.some(([x, y]) => x === a && y === b);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = 64 * y + x;
      if (!p.holes.includes(i)) active.push(i);
    }
  for (const d of [1, 64])
    for (const i of active) {
      const cut = (j) => (d === 1 ? stopped(j, j + 64) : stopped(j, j + 1));
      if (active.includes(i - d) && !cut(i)) continue;
      const line = [i];
      for (let j = i + d; active.includes(j) && !cut(j); j += d) line.push(j);
      lines.push(line);
    }
  const digits = {},
    out = [];
  function visit(k) {
    if (k === active.length) {
      out.push(active.map((i) => digits[i]).join());
      return;
    }
    const pos = active[k];
    const local = lines.filter((l) => l.includes(pos));
    for (let d = 1; d <= Math.min(...local.map((l) => l.length)); d++) {
      if (local.some((line) => line.some((i) => digits[i] === d))) continue;
      digits[pos] = d;
      visit(k + 1);
      delete digits[pos];
    }
  }
  visit(0);
  return out.sort();
}

test("every mask and every wall subset on a 3 by 2 frame agrees with enumeration", () => {
  const p = framedGrid("runs", 3, 2);
  const all = checkGrid(p).all;
  let checked = 0;
  for (let mask = 0; mask < 63; mask++) {
    p.holes = all.filter((_, i) => mask & (1 << i));
    p.runs.walls = [];
    const { inside } = checkGrid(p).mesh;
    for (let flags = 0; flags < 1 << inside.length; flags++) {
      p.runs.walls = inside.filter((_, j) => flags & (1 << j)).map((s) => s.corners);
      const g = checkGrid(p);
      const result = gridEngine(p, g).search(100, 100);
      assert(!result.capped);
      assert.deepEqual(result.samples.map(String).sort(), enumerate(p));
      for (const side of inside) {
        const walls = p.runs.walls.slice();
        setWall(walls, side, !g.runs.blocked.has(side.key));
        assert.equal(balances(g.mesh, g.runs, side), checkGrid({ ...p, runs: { walls } }).runs.balanced);
      }
      checked++;
    }
  }
  assert.equal(checked, 490);
});

test("invalid dimensions, hidden givens, dangling anchors and duplicate walls fail validation", () => {
  for (const size of [1, 17, 3.1]) assert.throws(() => checkGrid(framedGrid("runs", 3, size)));
  const p = gridExample("runs");
  for (const walls of [
    [[0, 1]],
    [[0, 65]],
    [
      [67, 131],
      [67, 131],
    ],
    [[131, 67]],
    [[1, 2, 3]],
  ])
    assert.throws(() => checkGrid({ ...p, runs: { walls } }));
  assert.throws(() => checkGrid({ ...p, givens: { 2: 1 } }));
  assert.throws(() => checkGrid({ ...p, frame: undefined }));
});

test("plain rectangles keep their alphabet independent of their physical width and height", () => {
  const p = framedGrid("rectangle", 3, 2);
  p.symbols = 2;
  p.holes = [1];
  p.givens[0] = 2;
  const g = checkGrid(p);
  assert.equal(g.symbols, 2);
  assert.equal(g.active.length, 5);
  assert.equal(gridEngine(p, g).search(20).count, 16);
  p.columns = true;
  assert.equal(gridEngine(p).search(20).count, 4);
  p.clues = [{ kind: "sum", cells: [64, 65, 66], value: 4 }];
  const publicCopy = JSON.parse(JSON.stringify(publicGrid(p)));
  assert.deepEqual(
    gridEngine(publicCopy).search(20, 20).samples.sort(),
    [
      [2, 2, 1, 2, 1],
      [2, 1, 1, 1, 2],
    ].sort(),
  );
});

test("a partial pair scan cannot rule out an intention on unseen partners", () => {
  const p = gridExample("runs");
  p.intentions[0] = 1 << 5;
  const g = checkGrid(p);
  const partial = wallMap(p, g, 8, 500);
  assert(!partial.complete);
  assert(partial.options.length > 0);
  assert(partial.options.every((m) => m.intended === undefined));
  const full = wallMap(p, g, 8);
  assert(full.complete);
  assert(full.options.every((m) => m.intended === false));
});
