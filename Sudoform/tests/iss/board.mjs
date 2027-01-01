import { regionCircleBounds } from "../../dist/circle-regions.js";
// The physical grid, alphabet and total number of variables can all
// differ. Only position-independent clues can use the sequence compiler.
// In particular, a coordinate must never be derived from the alphabet.
import { groupedProblem } from "../../dist/answer-groups.js";
import { compileElement, distinct } from "../../dist/rules.js";
import { leaves, range } from "../../dist/model.js";
import { Unsupported } from "./weighted.mjs";

const local = new Set([
  "unique",
  "custom",
  "values",
  "machine",
  "linked",
  "sum",
  "killer",
  "rellik",
  "arrow",
  "double",
  "between",
  "lockout",
  "lunchbox",
  "thermo",
  "renban",
  "segmentSum",
  "palindrome",
  "zipper",
  "whispers",
  "entropy",
  "quad",
  "less",
  "dot",
  "xv",
  "little",
]);

export function boardHouses(geo, boxes, jigsaw) {
  const { numRows: h, numCols: w } = geo;
  const houses = [...boxes, ...jigsaw];
  if (geo.gridType === "Sudoku") {
    for (let r = 0; r < h; r++) houses.push(range(w).map((c) => r * w + c));
    for (let c = 0; c < w; c++) houses.push(range(h).map((r) => r * w + c));
  }
  return houses;
}

export function boardProblem(p, gridLength, houses, groups, additional, domains, footprints = []) {
  const { n } = p;
  for (const e of leaves(p.elements)) {
    if (!local.has(e.kind)) throw new Unsupported("Board rule · " + e.kind);
    if (e.cells.some((i) => !Number.isInteger(i) || i < 0 || i >= domains.length))
      throw new Unsupported("Board cell");
  }
  const definitions = [{ id: "grid", length: gridLength, role: "answer" }, ...groups];
  let start = 0;
  const problem = groupedProblem(
    definitions.map(({ id, role, length }) => {
      const slice = domains.subarray(start, start + length);
      start += length;
      return { id, role, domains: slice };
    }),
    () => {
      const rules = [
        ...houses.map((cells) => distinct(cells, n)),
        ...additional,
        ...p.elements.flatMap((e) => compileElement(p, e, false)),
      ];
      rules.push(...regionCircleBounds(n, houses, rules, footprints));
      return rules;
    },
  );
  return { ...problem, symbols: n, gridLength, uniformDigits: true };
}

// A marker anywhere in a composite exempts its edge. Defer the
// negative pass until all replicated and conditional clues are seen.
export function boardEdges(geo, add) {
  const w = geo.numCols,
    length = w * geo.numRows;
  const marked = { StrictKropki: new Set(), StrictXV: new Set() };
  const key = (a, b) => Math.min(a, b) * length + Math.max(a, b);
  const strict = new Set();
  function neighbors(type) {
    const steps =
      type === "AntiKnight"
        ? [
            [1, 2],
            [1, -2],
            [2, 1],
            [2, -1],
          ]
        : type === "AntiKing"
          ? [
              [1, 1],
              [1, -1],
            ]
          : [
              [0, 1],
              [1, 0],
            ];
    const legal = (a, b) => {
      if (type === "StrictXV") return a + b !== 5 && a + b !== 10;
      if (type === "StrictKropki") return a !== 2 * b && b !== 2 * a && Math.abs(a - b) !== 1;
      return Math.abs(a - b) !== (type === "AntiConsecutive" ? 1 : 0);
    };
    const values = range(geo.numValues).map((i) => i + 1 + (geo.valueOffset ?? 0));
    const table = values.map((a) => values.reduce((m, b, j) => (legal(a, b) ? m | (1 << j) : m), 0));
    for (let i = 0; i < length; i++)
      for (const [dr, dc] of steps) {
        const c = (i % w) + dc,
          j = i + dr * w + dc;
        if (c >= 0 && c < w && j < length && !marked[type]?.has(key(i, j)))
          add("custom", [i, j], undefined, { table });
      }
  }
  return {
    handle(type) {
      if (Object.hasOwn(marked, type)) strict.add(type);
      else if (["AntiKnight", "AntiKing", "AntiConsecutive"].includes(type)) neighbors(type);
      else return false;
      return true;
    },
    mark(type, [a, b]) {
      if (a >= length || b >= length) return;
      if (type === "WhiteDot" || type === "BlackDot") marked.StrictKropki.add(key(a, b));
      if (type === "X" || type === "V") marked.StrictXV.add(key(a, b));
    },
    finish() {
      for (const type of strict) neighbors(type);
    },
  };
}
