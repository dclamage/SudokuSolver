// Optional comparison against all 288 classic grids. Every symmetric
// relation on distinct 4x4 neighbors has one of 64 possible graphs.
import assert from "node:assert/strict";
import { edgesOf } from "../dist/chaos.js";
import { compareEdge, stampKey, surveyEdges } from "../dist/edge-analysis.js";
import { blank, validate } from "../dist/model.js";
import { preset } from "../dist/recipe-presets.js";

const digits = [1, 2, 3, 4];
const pairs = digits.flatMap((a) => digits.filter((b) => b > a).map((b) => [a, b]));
const edges = edgesOf(4);
const grids = [];
function enumerate(row) {
  const i = row.length;
  if (i === 16) return grids.push(row);
  for (const d of digits) {
    const conflicts = row.some((v, j) => v === d && ((i >> 2) === (j >> 2) || i % 4 === j % 4 || (i & 10) === (j & 10)));
    if (!conflicts) enumerate([...row, d]);
  }
}
enumerate([]);
assert.equal(grids.length, 288);
const supports = edges.map(([i, j]) => grids.map((grid) => {
  const a = Math.min(grid[i], grid[j]), b = Math.max(grid[i], grid[j]);
  return 1 << pairs.findIndex(([x, y]) => x === a && y === b);
}));
const graph = (label, mask, area) => {
  const e = preset("dots", 4);
  const overrides = pairs.flatMap(([i, j], index) => mask & (1 << index) ? [i * 256 + j] : []);
  return { ...e, marks: [], label, recipe: { ...e.recipe, formula: "0", overrides, family: "F", area, negative: true } };
};
const tally = (n, cap) => ({ count: Math.min(n, cap), capped: n > cap });
const quick = process.argv.includes("--quick");
const masks = Array.from({ length: 64 }, (_, i) => i).filter((m) => !quick || [0, 1, 9, 21, 42, 63].includes(m));
let compared = 0, mapped = 0;
for (const first of masks) {
  for (const second of masks) for (const area of ["inside", "across", "all"]) {
    const a = graph("A", first, area), b = graph("B", second, "all");
    const p = blank(4);
    p.elements = [a, b];
    const kind = stampKey(a);
    // Every other edge is undecided, so a direct pair test suffices.
    // The goal picks out joint counts independently of the public tally.
    p.intentions = [{ layer: "digits", cells: [0], mode: "every", count: 0, mask: 1 }];
    p.undecided = [{ family: "family:F", edges }];
    validate(p);
    for (const { cells: [i, j], status } of surveyEdges(p, kind, 1, true)) {
      const at = edges.findIndex(([x, y]) => x === i && y === j);
      const actual = grids.filter((_, g) => first & supports[at][g]);
      const expected = !actual.length ? "none" : actual.some((s) => s[0] === 1) ? "multiple" : "conflict";
      assert.equal(status, expected);
      mapped++;
    }
    for (const [at, cells] of edges.entries()) {
      const [i, j] = cells;
      const sameBox = (i & 10) === (j & 10);
      const applies = area === "all" || sameBox === (area === "inside");
      const unmarked = 63 & ~(second | (applies ? first : 0));
      const replace = at % 3 === 0;
      const undecided = at % 3 === 1;
      const cap = [1, 8, 300][(first + 3 * second + (at >> 1)) % 3];
      p.undecided[0].edges = undecided ? edges : edges.filter((e) => e !== cells);
      b.marks = replace ? [cells] : [];
      const before = replace ? second : undecided ? 63 : unmarked;
      const report = compareEdge(p, { kind, cells, cap, replace: replace ? stampKey(b) : undefined });
      for (const row of report.options) {
        const after = row.value < 0 ? before : row.value ? first : unmarked;
        let total = 0, joint = 0, kept = 0, gained = 0, lost = 0;
        for (const [g, bit] of supports[at].entries()) {
          if (after & bit) {
            total++;
            if (grids[g][0] === 1) joint++;
            if (before & bit) kept++;
            else gained++;
          } else if (before & bit) lost++;
        }
        const context = [first, second, area, cells, cap, row.value].join(" ");
        assert.deepEqual(row.public, tally(total, cap), context);
        assert.deepEqual(row.joint, tally(joint, cap), context);
        if (row.value !== report.current)
          assert.deepEqual(row.change, { kept: tally(kept, cap), gained: tally(gained, cap), lost: tally(lost, cap) }, context);
      }
      compared++;
    }
  }
  if (!quick && first % 4 === 3) console.log(first + 1, "first graphs checked");
}
assert.equal(compared, masks.length ** 2 * 3 * 24);
assert.equal(mapped, compared);
console.log(compared, "edge comparisons and", mapped, "map positions passed");
