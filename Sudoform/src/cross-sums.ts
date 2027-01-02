import type { CustomGrid } from "./custom-grid.js";
import { coordKey, colOf, rowOf } from "./grid-geometry.js";
import { binary, distinct, type Rule } from "./rules.js";
import { cageChoices } from "./sum-support.js";

export type SumKind = "kakuro" | "kakuru";
export type SumAxis = "across" | "down" | "around";
export interface CrossSums {
  kind: SumKind;
  // Positive sums, printed zero in Kakuro or an unnumbered circle (-1)
  // in Kakuru. Missing entries are plain blocks or empty triangles.
  totals: Record<number, number>;
}
export interface SumScope {
  key: number;
  row: number;
  col: number;
  axis: SumAxis;
  cells: number[];
}
export const crossRules = {
  kakuro:
    "Use 1–9 without repeats in each run. A top-right clue sums the cells to its right. A bottom-left clue sums the cells below. A blank or zero leaves the total open.",
  kakuru:
    "Use 1–9. Equal digits cannot share a side or corner. Each numbered circle is the sum of all surrounding digits, which must be distinct. Plain blocks and ? have no sum rule.",
};
// The extra row and column include clues just outside the frame.
export const sumKey = (r: number, c: number, axis: SumAxis) =>
  2 * coordKey(r + 1, c + 1) + Number(axis === "down");

export function sumScopes(kind: SumKind, width: number, height: number, holes: Set<number>) {
  const result = new Map<number, SumScope>();
  const inside = (r: number, c: number) =>
    r >= 0 && c >= 0 && r < height && c < width && !holes.has(coordKey(r, c));
  function add(row: number, col: number, axis: SumAxis, cells: number[]) {
    const key = sumKey(row, col, axis);
    result.set(key, { key, row, col, axis, cells });
  }
  if (kind === "kakuru") {
    for (const id of holes) {
      const y = rowOf(id),
        x = colOf(id),
        cells: number[] = [];
      for (let r = y - 1; r <= y + 1; r++)
        for (let c = x - 1; c <= x + 1; c++) if (inside(r, c)) cells.push(coordKey(r, c));
      add(y, x, "around", cells);
    }
  } else {
    for (let r = 0; r < height; r++)
      for (let c = 0; c < width; c++) {
        if (!inside(r, c)) continue;
        if (!inside(r, c - 1)) {
          const cells: number[] = [];
          for (let x = c; inside(r, x); x++) cells.push(coordKey(r, x));
          add(r, c - 1, "across", cells);
        }
        if (!inside(r - 1, c)) {
          const cells: number[] = [];
          for (let y = r; inside(y, c); y++) cells.push(coordKey(y, c));
          add(r - 1, c, "down", cells);
        }
      }
  }
  return result;
}

function printedZero(kind: SumKind, key: number, value: number, holes: Set<number>) {
  const slot = Math.floor(key / 2);
  return (
    kind === "kakuro" &&
    value === 0 &&
    rowOf(slot) > 0 &&
    colOf(slot) > 0 &&
    holes.has(coordKey(rowOf(slot) - 1, colOf(slot) - 1))
  );
}

export function checkSums(s: CrossSums, scopes: Map<number, SumScope>, holes: Set<number>) {
  if (
    !s ||
    !["kakuro", "kakuru"].includes(s.kind) ||
    !s.totals ||
    typeof s.totals !== "object" ||
    Array.isArray(s.totals)
  )
    throw Error("Choose a valid sum layout.");
  for (const [key, value] of Object.entries(s.totals)) {
    const k = Number(key);
    // Some Kakuro links print a zero on a half with no following run.
    const unusedZero = printedZero(s.kind, k, value, holes);
    if (
      !Number.isSafeInteger(k) ||
      k < 0 ||
      String(k) !== key ||
      (!scopes.has(k) && !unusedZero) ||
      !Number.isInteger(value) ||
      value > 45 ||
      value < (s.kind === "kakuro" ? 0 : -1) ||
      (s.kind === "kakuru" && value === 0)
    )
      throw Error("Use a valid sum from 1–45 at an available clue position.");
  }
}

// Preserve existing totals on the same physical clue when a run changes
// length. Editing the block mask is a single undoable operation.
export function changeBlocks(p: CustomGrid, holes: number[]) {
  const { width, height } = p.frame!;
  const sums = p.sums!;
  const next = new Set(holes);
  const scopes = sumScopes(sums.kind, width, height, next);
  for (const [key, value] of Object.entries(sums.totals))
    if (!scopes.has(+key) && !printedZero(sums.kind, +key, value, next)) delete sums.totals[+key];
  p.holes = holes;
}
export function totalRange(length: number) {
  const min = (length * (length + 1)) / 2;
  return { min, max: length * 10 - min };
}

export function crossSumRules(
  s: CrossSums,
  scopes: Map<number, SumScope>,
  index: Map<number, number>,
  domains: Uint16Array,
) {
  const rules: Rule[] = [];
  if (s.kind === "kakuru") {
    const apart = binary(9, (a, b) => a !== b);
    for (const [id, i] of index)
      for (const delta of [1, 63, 64, 65]) {
        const j = index.get(id + delta);
        if (j !== undefined) rules.push(apart(i, j));
      }
  }
  for (const { key, cells } of scopes.values()) {
    const total = s.totals[key] ?? 0;
    if (s.kind === "kakuru" && total <= 0) continue;
    const length = cells.length;
    const { min, max } = totalRange(length);
    if (length > 9 || (total > 0 && (total < min || total > max))) {
      domains[0] = 0;
      continue;
    }
    const slots = cells.map((id) => index.get(id)!);
    if (length === 1) {
      if (total > 0) domains[slots[0]] &= 1 << (total - 1);
      continue;
    }
    rules.push(distinct(slots, 9));
    if (total > 0 && length < 9) rules.push(cageChoices(9, slots, new Set([total])));
  }
  return rules;
}

// An around clue can be explored on an open cell before making it a
// block. Use the same edit for the preview and the committed puzzle.
export function setCrossTotal(p: CustomGrid, key: number, value?: number) {
  const s = p.sums!;
  const slot = Math.floor(key / 2);
  if (
    !Number.isSafeInteger(key) ||
    key < 0 ||
    !p.frame ||
    rowOf(slot) > p.frame.height ||
    colOf(slot) > p.frame.width
  )
    throw Error("Select a clue position.");
  if (s.kind === "kakuru") {
    if (key % 2 || !rowOf(slot) || !colOf(slot)) throw Error("Select a cell for the sum.");
    const id = coordKey(rowOf(slot) - 1, colOf(slot) - 1);
    if (!p.holes.includes(id)) {
      if (p.givens[id] || p.intentions[id] || p.clues.some((e) => e.cells.includes(id)))
        throw Error("Clear the digit, intention or attached rule before adding a block here.");
      p.holes = [...p.holes, id].sort((a, b) => a - b);
    }
  }
  if (value === undefined) delete s.totals[key];
  else s.totals[key] = value;
}

export function scopeAtCell(scopes: Map<number, SumScope>, id: number, axis: SumAxis) {
  if (axis === "around") return sumKey(rowOf(id), colOf(id), "around");
  for (const group of scopes.values()) if (group.axis === axis && group.cells.includes(id)) return group.key;
}
