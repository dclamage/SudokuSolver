import test from "node:test";
import assert from "node:assert/strict";
import { blank, defaultGap, validate, ruleGroup, ruleFor } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { bit, compileElement } from "../dist/rules.js";
import { impact } from "../dist/impact.js";
import { scene, scl } from "../dist/scene.js";
import { parameterSlots } from "../dist/library.js";
import { checkGrid, framedGrid, gridEngine, includeZero } from "../dist/custom-grid.js";
import { gridSVG } from "../dist/grid-svg.js";
import { optionalClue } from "../dist/deconstruction.js";
import { exteriorCell, spot } from "../dist/exterior.js";
import { startLogic, movesFor } from "../dist/logic.js";

const clue = (cells, value = 2) => ({ kind: "lockout", cells, value });
const matches = (a, d) =>
  Math.abs(a[0] - a.at(-1)) >= d &&
  a.slice(1, -1).every((x) => x < Math.min(a[0], a.at(-1)) || x > Math.max(a[0], a.at(-1)));

test("a lockout has a minimum gap, strict interior exclusions, and no restriction between interior digits", () => {
  for (const n of [4, 9, 16]) {
    for (const d of new Set([1, defaultGap("lockout", n), n - 1])) {
      const rule = compileElement(blank(n), clue([0, 1, 2, 3], d))[0];
      for (let a = 1; a <= n; a++)
        for (let b = 1; b <= n; b++)
          for (let c = 1; c <= n; c++) {
            const v = [a, c, c, b];
            assert.equal(rule.filter(Uint16Array.from(v, bit)), matches(v, d));
          }
    }
  }
  for (const d of [0, 2.5, 4, undefined]) {
    assert.throws(() => validate({ ...blank(4), elements: [{ kind: "lockout", cells: [0, 1], value: d }] }));
  }
});
test("all 4×4 placements agree with an independent check on every solution", () => {
  const p = blank(4);
  const grids = new Engine(p).search(300, 300).samples;
  assert.equal(grids.length, 288);
  const r = impact(p, clue([0, 1, 2]), 3, true, 0, 300);
  assert.equal(r.tested, 5);
  for (const { cells, count, capped } of r.placements) {
    assert(!capped);
    assert.equal(
      count,
      grids.filter((a) =>
        matches(
          cells.map((i) => a[i]),
          2,
        ),
      ).length,
    );
  }
  assert.deepEqual(r.placements.map((x) => x.count).sort(), [24, 48, 48, 48, 48]);
  const group = ruleGroup("any", [clue([0, 1, 2]), { kind: "between", cells: [0, 1, 2] }]);
  p.elements = [group];
  const outside = grids.filter((a) => matches(a.slice(0, 3), 2) || (a[1] - a[0]) * (a[1] - a[2]) < 0);
  assert.equal(new Engine(validate(p)).search(300).count, outside.length);
  assert.equal(parameterSlots(group)[0].value, 2);
});
test("logical candidates and exported rules distinguish endpoints from interior positions", () => {
  const p = blank(9);
  p.givens[0] = 3;
  p.givens[2] = 7;
  p.elements = [clue([0, 1, 2], 4)];
  const m = movesFor(p, startLogic(p)).find((x) => x.title === "Lockout line");
  assert(m);
  assert.match(m.reason, /diamonds.*R1C1.*R1C3.*excludes 3 through 7.*R1C2 can be 1 or 2 or 8 or 9/i);
  const b = new Uint16Array(81).fill(511);
  b[0] = 4;
  b[2] = 64;
  assert(compileElement(p, p.elements[0])[0].filter(b));
  assert.equal(b[1], bit(1) | bit(2) | bit(8) | bit(9));
  assert.match(ruleFor(p.elements[0], p), /at least 4/);
});
test("the exported line connects exactly to two closed diamonds on any bearing", () => {
  const e = { ...clue([0, 5, 6, 10]), color: "#b2544a", width: 4 };
  const p = validate({ ...blank(4), elements: [e] });
  const data = scl(p);
  assert.match(data.metadata.rules, /diamonds differ by at least 2/);
  assert.deepEqual(data.lines, scene(4, [e]).lines);
  const [line, a, z] = data.lines;
  for (const end of [a, z]) {
    assert.equal(end.wayPoints.length, 5);
    assert.deepEqual(end.wayPoints[0], end.wayPoints[4]);
    assert.equal(end.color, e.color);
    assert.equal(end.thickness, e.width);
  }
  assert.deepEqual(line.wayPoints[0], [0.69, 0.69]);
  assert.deepEqual(line.wayPoints.at(-1), [2.12, 2.5]);
  const outside = spot(4, -1, 1);
  p.elements = [];
  p.exterior = { cells: [exteriorCell(4, outside, "free")], paths: [clue([0, outside, 2])] };
  assert(new Engine(validate(p)).search().count > 0);
});
test("zero-based custom grids use the same gap and deconstruction skips only empty interior cells", () => {
  const p = framedGrid("rectangle", 3, 2);
  includeZero(p, true);
  p.clues = [clue([0, 1, 2])];
  p.givens = { 0: 1, 2: 3 };
  const g = checkGrid(p);
  assert.equal(gridEngine(p, g).trueCandidates(4).masks[1], bit(4));
  assert.equal((gridSVG(p, g, {}).match(/#9679cd/g) || []).length, 3);
  const rules = optionalClue(clue([0, 1, 2]), [0, 1, 2], 4);
  const valid = (values) => {
    const b = Uint16Array.from(values, bit);
    return rules.every((r) => r.filter(b));
  };
  assert(valid([1, 5, 4]));
  assert(!valid([5, 1, 4]));
  assert(!valid([1, 2, 4]));
});
