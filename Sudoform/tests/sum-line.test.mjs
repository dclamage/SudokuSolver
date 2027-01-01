import test from "node:test";
import assert from "node:assert/strict";
import { blank, range, ruleGroup, validate } from "../dist/model.js";
import { bit, compile, compileElement } from "../dist/rules.js";
import { sumLine } from "../dist/sum-line.js";
import { preset } from "../dist/recipe-presets.js";
import { testGroups } from "../dist/group-rules.js";
import { Engine } from "../dist/engine.js";
import { movesFor, startLogic } from "../dist/logic.js";
import { scene, scl } from "../dist/scene.js";
import { parameterSlots } from "../dist/library.js";
import { impact, loopPlacements } from "../dist/impact.js";

function line(n, cells, loop = true, value = 10) {
  const e = preset("ten", n);
  e.cells = cells;
  if (loop) e.recipe.shape = "loop";
  e.value = value;
  return e;
}
// Independent oracle. Enumerate every subset of edges as boundaries and
// walk the resulting groups in order, never interpreting bit-mask states.
function valid(ds, target, loop) {
  const len = ds.length;
  for (let edges = 1; edges < 2 ** len; edges++) {
    if (!loop && !(edges & 1)) continue;
    const first = ds.findIndex((_, i) => edges & (1 << i));
    let sum = 0;
    for (let j = 0; j < len; j++) {
      const i = (first + j) % len;
      if (j && edges & (1 << i)) {
        if (sum !== target) {
          sum = -1;
          break;
        }
        sum = 0;
      }
      sum += ds[i];
    }
    if (sum === target) return true;
  }
  return false;
}

test("a segment can wrap across the drawn join but partial sums cannot change midway", () => {
  const p = blank(),
    cells = [0, 1, 10, 9],
    ds = [6, 2, 8, 4];
  assert(!testGroups(p, line(9, cells, false), ds).ok);
  assert.throws(() => testGroups(p, line(9, cells), [6, 4]), /three digits/);
  const witness = testGroups(p, line(9, cells), ds);
  assert(witness.ok);
  assert.equal(witness.start, 1);
  assert.deepEqual(witness.cuts, [2]);
  assert.deepEqual(witness.totals, [10, 10]);
  const r = compileElement(p, line(9, cells))[0];
  for (const [values, ok] of [
    [ds, true],
    [[9, 9, 1, 1], true],
    [[2, 2, 2, 2], false],
    [[1, 2, 3, 4], true],
    [[6, 6, 6, 2], false],
  ]) {
    const b = new Uint16Array(81);
    cells.forEach((i, j) => (b[i] = bit(values[j])));
    assert.equal(r.filter(b), ok);
  }
});
test("forward and backward support agrees with every segmentation, including zero, 31 and larger targets", () => {
  let seed = 44;
  const random = (n) => (seed = (seed * 16807) % 2147483647) % n;
  for (const loop of [false, true])
    for (const zero of [false, true])
      for (const target of [1, 4, 10, 15, 20, 30, 31, 32, 33, 42, 63]) {
        const cells = [2, 4, 0, 1, 3];
        const rule = sumLine(cells, target, loop, zero);
        for (let j = 0; j < 36; j++) {
          const board = new Uint16Array(cells.length);
          const n = target < 10 ? 4 : 16;
          const domain = cells.map((i) => {
            const list = [...new Set([zero && j % 3 === 0 ? 0 : random(n), random(n), random(n)])];
            for (const d of list) board[i] |= 1 << d;
            return list.map((d) => d + Number(!zero));
          });
          const expected = board.slice().fill(0);
          function walk(ds) {
            if (ds.length < cells.length) {
              for (const d of domain[ds.length]) walk([...ds, d]);
            } else if (valid(ds, target, loop)) {
              ds.forEach((d, i) => (expected[cells[i]] |= bit(d + Number(zero))));
            }
          }
          walk([]);
          const msg = JSON.stringify({ loop, zero, target, domain });
          const ok = rule.filter(board);
          assert.equal(ok, !!expected[0], msg);
          if (ok) assert.deepEqual(board, expected, msg);
        }
      }
});
test("all 4×4 loop placements match complete digit grids without rotational duplicates", () => {
  const p = blank(4),
    e = line(4, []);
  const grids = new Engine(p).search(300, 300).samples;
  for (const [length, count] of [
    [3, 36],
    [4, 13],
    [5, 48],
    [6, 12],
  ]) {
    const paths = [...loopPlacements(4, length)].map((x) => x.cells);
    assert.equal(paths.length, count);
    assert.equal(new Set(paths.map((c) => c.toSorted((a, b) => a - b).join())).size, count);
    for (const cells of paths) {
      assert.equal(new Set(cells).size, length);
      for (let j = 0; j < length; j++) {
        const a = cells[j],
          z = cells[(j + 1) % length];
        assert(a >= 0 && a < 16);
        assert.equal(Math.max(Math.abs((a % 4) - (z % 4)), Math.abs((a >> 2) - (z >> 2))), 1);
      }
    }
    const anchored = [...loopPlacements(4, length, 5)];
    assert.equal(anchored.length, paths.filter((c) => c.includes(5)).length);
    assert(anchored.every((x) => x.cells[0] === 5));
    const scan = impact(p, e, length, false, undefined, 300);
    assert.equal(scan.tested, count);
    for (const cells of paths) {
      const expected = grids.filter((g) =>
        valid(
          cells.map((i) => g[i]),
          10,
          true,
        ),
      );
      const row = scan.placements.find((r) => r.cells.join() === cells.join());
      assert.equal(row?.count ?? 0, expected.length, cells.join());
      assert(!row?.capped);
    }
  }
  const placed = line(4, [0, 1, 5, 4]);
  p.elements = [placed];
  const copies = impact(p, placed, 2, true, undefined, 300, { rotate: true, mirror: true });
  assert.equal(copies.tested, 8);
});
test("a seven-cell Ten Line in a row limits the two remaining digits without leaking out of an alternative", () => {
  const e = line(9, range(7), false);
  const p = blank();
  p.elements = [e];
  const b = new Uint16Array(81).fill(511);
  assert(compile(p).every((r) => r.filter(b)));
  assert.equal(b[7], bit(6) | bit(7) | bit(8) | bit(9));
  assert.equal(b[8], b[7]);
  const m = movesFor(p, startLogic(p)).find((m) => m.title === "Ten Lines");
  assert(m);
  assert.match(m.reason, /at least 28.*at most 3 segments.*45 − 30 = 15.*r1c8.*r1c9/i);
  p.elements = [ruleGroup("any", [e, { kind: "unique", cells: range(7) }])];
  p.givens[8] = 1;
  assert(new Engine(validate(p)).search(1).count > 0);
  p.elements = [e];
  p.houses = { rows: false, columns: false, regions: false };
  assert(new Engine(validate(p)).search(1).count > 0);
});
test("loop validation, rule sharing, and artwork preserve a single visit to each position", () => {
  const e = line(4, [0, 1, 5, 4]),
    p = validate({ ...blank(4), elements: [e] });
  const art = scl(p);
  const points = art.lines[0].wayPoints;
  assert.equal(points.length, 5);
  assert.deepEqual(points[0], points[4]);
  assert.match(art.metadata.rules, /cross the join/);
  assert.equal(e.cells.length, 4);
  const g = ruleGroup("any", [e, line(4, e.cells, true, 5)]);
  g.group.shared = true;
  assert.deepEqual(scene(4, [g]).lines[0].wayPoints, points);
  assert.deepEqual(
    parameterSlots(g).map((s) => s.value),
    [10, 5],
  );
  for (const bad of [
    line(4, [0, 1]),
    line(4, [0, 1, 5], true, 0),
    line(4, [0, 1, 5, 0]),
    { ...e, recipe: { ...e.recipe, calc: "max" } },
  ]) {
    assert.throws(() => validate({ ...p, elements: [bad] }));
  }
});
