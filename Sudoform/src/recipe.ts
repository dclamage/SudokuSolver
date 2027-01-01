import { pairKey } from "./grid-geometry.js";
import type { ElementSpec } from "./model.js";
import { expression } from "./formula.js";

export const moves = {
  orthogonal: "Orthogonal",
  diagonal: "Diagonal neighbors",
  king: "King",
  knight: "Knight",
  bishop: "Bishop",
  rook: "Rook",
  queen: "Queen",
  leap: "Custom leaper",
  distance: "Taxicab distance",
  taxi: "Digit’s taxicab distance",
  mirror: "Mirror ↘",
  otherMirror: "Mirror ↗",
  rotate: "Half turn",
  offset: "One offset",
};
export const scopes = {
  edge: "Marked edges",
  line: "Along a line",
  group: "Every pair in a group",
  global: "Global move",
};
export const amounts = {
  every: "Every",
  any: "Any",
  none: "None",
  exact: "Exactly",
  min: "At least",
  max: "At most",
};
export type Move = keyof typeof moves;
export type Amount = keyof typeof amounts;
export type Edge = [number, number];
export type Geometry = { move: Move; x: number; y: number };
export interface PairRecipe extends Geometry {
  type: "pair";
  scope: keyof typeof scopes;
  formula: string;
  overrides: number[];
  mark: "solid" | "hollow" | "square" | "text";
  glyph: string;
  negative: boolean;
  family: string;
  area: "all" | "inside" | "across" | "ring";
  trigger: number;
  amount: Amount;
  count: number;
}
export interface NeighborRecipe {
  type: "neighbors";
  trigger: number;
  tests: { x: number; y: number; digit: number }[];
  amount: Amount;
  count: number;
}
export const calculations = {
  sum: "Sum",
  length: "Length",
  odd: "Odd count",
  even: "Even count",
  max: "Maximum",
  min: "Minimum",
  product: "Product",
  renban: "Renban",
  nabner: "Nabner",
};
export const splits = {
  whole: "Whole group",
  dots: "Dots between cells",
  regions: "Region changes",
  infer: "Find a partition",
  window: "Sliding windows",
};
export const comparisons = {
  target: "Each equals",
  same: "All equal",
  gap: "Adjacent gap",
  rise: "Increase by",
};
export const shapes = {
  line: "Line",
  loop: "Loop",
  cage: "Cage",
  outside: "Outside row or column",
  little: "Outside diagonal",
  arrow: "Arrow",
  ray: "Arrow to grid edge",
};
export interface GroupRecipe {
  type: "groups";
  split: keyof typeof splits;
  calc: keyof typeof calculations;
  compare: keyof typeof comparisons;
  span: number;
  shape: keyof typeof shapes;
  distinct: boolean;
}
export const lookups = {
  psycho: "Same position in box d",
  box: "Position d in this box",
  row: "Column d of this row",
  column: "Row d of this column",
  path: "Position d on this line",
};
export const indexedTests = {
  sum: "Referenced sum",
  self: "Return the source position",
  higher: "Greater than d",
  lower: "Less than d",
  equal: "Equal to d",
};
export interface IndexRecipe {
  type: "index";
  lookup: keyof typeof lookups;
  test: keyof typeof indexedTests;
  sourceSum: boolean;
  distinct: boolean;
}
export type Recipe = PairRecipe | NeighborRecipe | GroupRecipe | IndexRecipe;
export function arrowRay(n: number, a: number, b: number) {
  const x = Math.sign((b % n) - (a % n)),
    y = Math.sign(Math.floor(b / n) - Math.floor(a / n));
  if (!x && !y) return [];
  const cells: number[] = [];
  for (let i = a; i >= 0; i = offset(n, i, x, y)) cells.push(i);
  return cells;
}
export const isGlobal = (r?: Recipe) =>
  r?.type === "neighbors" || (r?.type === "pair" && r.scope === "global");
export const isStamp = (r?: Recipe): r is PairRecipe & { scope: "edge" } =>
  r?.type === "pair" && r.scope === "edge";
export const outsideRecipe = (r?: Recipe) =>
  r?.type === "groups" && (r.shape === "outside" || r.shape === "little");
export function isSumLine(r?: Recipe): r is GroupRecipe & { split: "infer"; calc: "sum"; compare: "target" } {
  return r?.type === "groups" && r.split === "infer" && r.calc === "sum" && r.compare === "target";
}
export const needsDots = (r?: Recipe) => r?.type === "groups" && r.split === "dots";
export const needsValue = (r: Recipe) =>
  r.type === "groups"
    ? r.calc !== "renban" && r.calc !== "nabner" && r.compare !== "same"
    : r.type === "index" && (r.test === "sum" || r.sourceSum);
export const edgeKey = pairKey;
export function toggleEdge(edges: Edge[], [a, b]: Edge) {
  const i = edges.findIndex(([x, y]) => edgeKey(x, y) === edgeKey(a, b));
  if (i < 0) edges.push([Math.min(a, b), Math.max(a, b)]);
  else edges.splice(i, 1);
}
export function eligible(area: PairRecipe["area"], regions: number[], n: number, a: number, b: number) {
  const same = regions[a] === regions[b];
  if (area === "ring") {
    const center = (i: number) => Math.floor(i / n) % 3 === 1 && i % 3 === 1;
    return same && !center(a) && !center(b);
  }
  return area === "all" || same === (area === "inside");
}
export function offset(n: number, i: number, x: number, y: number) {
  const c = (i % n) + x,
    r = Math.floor(i / n) + y;
  return r < 0 || r >= n || c < 0 || c >= n ? -1 : r * n + c;
}
export function neighbors(n: number, i: number, g: Geometry, digit = 0) {
  const cells: number[] = [];
  const r = Math.floor(i / n),
    c = i % n;
  for (let j = 0; j < n * n; j++) {
    if (i === j) continue;
    const u = j % n,
      v = Math.floor(j / n),
      x = Math.abs(c - u),
      y = Math.abs(r - v);
    let ok = false;
    switch (g.move) {
      case "orthogonal":
        ok = x + y === 1;
        break;
      case "diagonal":
        ok = x === 1 && y === 1;
        break;
      case "king":
        ok = Math.max(x, y) === 1;
        break;
      case "knight":
        ok = x * y === 2;
        break;
      case "bishop":
        ok = x === y;
        break;
      case "rook":
        ok = !x || !y;
        break;
      case "queen":
        ok = !x || !y || x === y;
        break;
      case "leap":
        ok = (x === Math.abs(g.x) && y === Math.abs(g.y)) || (y === Math.abs(g.x) && x === Math.abs(g.y));
        break;
      case "offset":
        ok = u - c === g.x && v - r === g.y;
        break;
      case "distance":
        ok = x + y === g.x;
        break;
      case "taxi":
        ok = !digit ? x + y <= n : x + y === digit;
        break;
      case "mirror":
        ok = u === r && v === c;
        break;
      case "otherMirror":
        ok = u === n - 1 - r && v === n - 1 - c;
        break;
      case "rotate":
        ok = u === n - 1 - c && v === n - 1 - r;
        break;
    }
    if (ok) cells.push(j);
  }
  return cells;
}

// A graph edit is an explicit include/exclude, even if its base formula changes.
// Use canonical digit order so a link always has identical meaning in both directions.
export function pairTable(r: PairRecipe, n: number, baseOnly = false) {
  if (typeof r.formula !== "string" || /[^abn0-9+*/%!?<>=&|():\s-]/.test(r.formula))
    throw Error("Use a, b, n and integer operators.");
  const f = expression(r.formula.replaceAll("a", "s").replaceAll("b", "d"), true, n);
  const table = Array<number>(n).fill(0);
  const edits = new Set(baseOnly ? [] : r.overrides);
  for (let a = 1; a <= n; a++)
    for (let b = a; b <= n; b++) {
      const key = edgeKey(a, b);
      const ok = f(a, b) !== 0;
      if (edits.has(key) || (!edits.has(-key) && ok)) {
        table[a - 1] |= 1 << (b - 1);
        table[b - 1] |= 1 << (a - 1);
      }
    }
  return table;
}
export function quantifier(a: Amount, k: number) {
  return a === "exact" || a === "min" || a === "max" ? amounts[a] + " " + k : amounts[a];
}
function moveText(r: PairRecipe) {
  if (r.move === "distance") return "Manhattan distance " + r.x;
  if (r.move === "offset" || r.move === "leap")
    return moves[r.move] + " (right " + r.x + ", down " + r.y + ")";
  return moves[r.move];
}
export function describeRecipe(e: ElementSpec) {
  const r = e.recipe!,
    when = (d: number) => (d ? "each " + d : "each cell");
  if (r.type === "neighbors") {
    const tests = r.tests.map((t) => {
      const dir = [
        t.y ? `${Math.abs(t.y) === 1 ? "" : Math.abs(t.y) + " "}${t.y < 0 ? "above" : "below"}` : "",
        t.x
          ? `${Math.abs(t.x) === 1 ? "" : Math.abs(t.x) + " "}${t.x < 0 ? "to the left" : "to the right"}`
          : "",
      ]
        .filter(Boolean)
        .join(" and ");
      return t.digit + " " + dir;
    });
    if (r.amount === "any" && tests.length === 2)
      return `Every ${r.trigger || "cell"} must have a ${tests[0]} or a ${tests[1]} (or both).`;
    return `For ${when(r.trigger)}, require ${quantifier(r.amount, r.count).toLowerCase()} of these tests. ${tests.join(", ")}. Off-grid tests fail.`;
  }
  if (r.type === "pair") {
    if (
      r.scope === "global" &&
      r.move === "taxi" &&
      r.formula === "a != b" &&
      !r.overrides.length &&
      r.amount === "every" &&
      !r.trigger
    )
      return "Equal digits d cannot be a Manhattan distance of d apart.";
    const scope =
      r.scope === "global"
        ? `For ${when(r.trigger)}, test ${quantifier(r.amount, r.count).toLowerCase()} of its neighbors by ${moveText(r)}.`
        : r.scope === "edge"
          ? `Edges marked ${{ solid: "●", hollow: "○", square: "■", text: r.glyph }[r.mark]} satisfy the rule.${r.negative ? ` Unmarked ${{ all: "orthogonal edges", inside: "edges inside regions", across: "edges across regions", ring: "3×3 region perimeter edges" }[r.area]} must fail it.${r.family ? " Marks in family " + r.family + " also cover edges." : ""}` : ""}`
          : r.scope === "line"
            ? "Test successive digits."
            : "Test every pair in the group.";
    return `${scope} For a ≤ b require ${r.formula}.${r.overrides.map((k) => ` ${k > 0 ? "Allow" : "Exclude"} ${Math.floor(Math.abs(k) / 256)}–${Math.abs(k) % 256}.`).join("")}`;
  }
  if (r.type === "index" && r.lookup === "psycho" && r.test === "sum" && r.sourceSum && r.distinct)
    return "Each cage contains distinct digits summing to its clue. Each digit d points to the same position in box d. The referenced values also sum to the clue and may repeat.";
  if (r.type === "index")
    return `For each digit d read ${lookups[r.lookup].toLowerCase()}. ${indexedTests[r.test]}${r.test === "sum" ? " = " + e.value : ""}.${r.sourceSum ? " Source sum = " + e.value + "." : ""}${r.distinct ? " Source digits cannot repeat." : ""}`;
  if (isSumLine(r) && r.shape === "loop")
    return `Split each loop into one or more consecutive segments, each summing to ${e.value}. A segment can cross the join. Use every cell once.${r.distinct ? " No digit repeats along the loop." : ""}`;
  if (isSumLine(r))
    return `Split each path into one or more non-overlapping groups of consecutive cells, each summing to ${e.value}. Use every cell once.${r.distinct ? " No digit repeats along the path." : ""}`;
  const split =
    r.split === "infer"
      ? `Find ${r.compare === "target" ? "one" : "two"} or more contiguous groups covering the line exactly once`
      : splits[r.split] + (r.split === "window" ? " of " + r.span : "");
  return `${split}. ${calculations[r.calc]}${r.calc === "renban" || r.calc === "nabner" ? "" : " · " + comparisons[r.compare].toLowerCase() + (needsValue(r) ? " " + e.value : "")}.${r.distinct ? " Digits cannot repeat in the selection." : ""}`;
}

export function validateRecipe(e: ElementSpec, n: number) {
  const r = e.recipe,
    len = e.cells.length;
  const int = (v: number, a = 0, b = n) => Number.isInteger(v) && v >= a && v <= b;
  const delta = (x: number, y: number) => int(x, 1 - n, n - 1) && int(y, 1 - n, n - 1) && !!(x || y);
  function check(ok: unknown, message = "Invalid custom rule settings."): asserts ok {
    if (!ok) throw Error(message);
  }
  check(r && typeof e.label === "string" && e.label.trim() && e.label.length <= 80, "Name this rule.");
  check(e.description === undefined || typeof e.description === "string");
  check(isStamp(r) || e.marks === undefined);
  if (needsValue(r)) check(int(e.value!, 0, n ** 3), "Enter a nonnegative clue up to " + n ** 3 + ".");
  if (r.type === "neighbors" || r.type === "pair") {
    check(int(r.trigger) && Object.hasOwn(amounts, r.amount) && int(r.count, 0, n * n));
    if (r.type === "neighbors") {
      check(!len && Array.isArray(r.tests) && int(r.tests.length, 1, 32));
      const used = new Set<string>();
      for (const t of r.tests) {
        check(
          delta(t.x, t.y) && int(t.digit, 1),
          "Pick a different cell and a valid digit for each neighbor.",
        );
        const k = t.x + "," + t.y;
        check(!used.has(k), "Use each neighbor once.");
        used.add(k);
      }
    } else {
      check(Object.hasOwn(scopes, r.scope) && Object.hasOwn(moves, r.move));
      check(int(r.x, 1 - n, 2 * n - 2) && int(r.y, 1 - n, n - 1));
      if (r.move === "offset" || r.move === "leap")
        check(delta(r.x, r.y), "Choose a nonzero move inside the grid.");
      if (r.move === "distance") check(r.x > 0, "Choose a positive distance.");
      check(
        Array.isArray(r.overrides) &&
          r.overrides.length <= (n * (n + 1)) / 2 &&
          r.overrides.every(
            (k) => int(Math.abs(k) % 256, 1) && int(Math.floor(Math.abs(k) / 256), 1, Math.abs(k) % 256),
          ),
      );
      check(new Set(r.overrides.map(Math.abs)).size === r.overrides.length);
      check(
        typeof r.negative === "boolean" &&
          typeof r.family === "string" &&
          r.family.length <= 40 &&
          typeof r.glyph === "string" &&
          r.glyph.length <= 4 &&
          ["solid", "hollow", "square", "text"].includes(r.mark) &&
          ["all", "inside", "across", "ring"].includes(r.area),
      );
      if (r.scope === "edge") {
        check(!len && Array.isArray(e.marks) && e.marks.length <= 2 * n * (n - 1));
        check(r.area !== "ring" || n === 9, "Ring coverage needs a 9×9 grid.");
        check(r.mark !== "text" || r.glyph.trim(), "Enter a symbol.");
        const keys = new Set<number>();
        for (const edge of e.marks) {
          check(Array.isArray(edge) && edge.length === 2);
          const [a, b] = edge;
          check(
            int(a, 0, n * n - 1) &&
              int(b, 0, n * n - 1) &&
              a < b &&
              (b - a === n || (b - a === 1 && b % n !== 0)) &&
              !keys.has(edgeKey(a, b)),
            "Choose a shared cell edge.",
          );
          keys.add(edgeKey(a, b));
        }
      } else check(r.scope === "global" ? !len : len >= 2, "Select at least two cells.");
      pairTable(r, n);
    }
  } else if (r.type === "groups") {
    check(
      Object.hasOwn(splits, r.split) &&
        Object.hasOwn(shapes, r.shape) &&
        Object.hasOwn(calculations, r.calc) &&
        Object.hasOwn(comparisons, r.compare) &&
        typeof r.distinct === "boolean" &&
        int(r.span, 1, n * n),
    );
    check(len >= (r.shape === "cage" ? 1 : 2), "Choose cells for this rule.");
    if (r.shape === "loop") {
      check(isSumLine(r), "Choose a partition with a fixed sum for a loop.");
      check(len >= 3, "Choose at least three cells for a loop.");
      check(e.value! > 0, "Choose a positive segment sum.");
    }
    if (r.shape === "ray")
      check(
        arrowRay(n, e.cells[0], e.cells[1]).join() === e.cells.join(),
        "Extend the arrow to the edge of the grid.",
      );
    check(
      r.split !== "window" || len >= r.span + (r.compare === "target" ? 0 : 1),
      "Select enough cells for the required windows.",
    );
    check(r.split !== "whole" || r.compare === "target");
    check(r.split !== "dots" || r.shape === "line", "Dot breaks need a line.");
    check(!["product", "renban", "nabner"].includes(r.calc) || r.compare === "target");
    check(!["renban", "nabner"].includes(r.calc) || r.split !== "infer");
    check(r.split !== "infer" || len <= 64, "Use up to 64 cells with inferred breaks.");
    check(!outsideRecipe(r) || needsValue(r), "Choose a numeric clue for an outside rule.");
  } else {
    check(
      r.type === "index" &&
        len > 0 &&
        Object.hasOwn(lookups, r.lookup) &&
        Object.hasOwn(indexedTests, r.test) &&
        typeof r.sourceSum === "boolean" &&
        typeof r.distinct === "boolean",
    );
    check(r.test !== "self" || r.lookup === "path", "Use a path for position indexing.");
  }
}
