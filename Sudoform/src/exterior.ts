import { type ElementSpec, type Kind, type Puzzle, blank, enabled, range, validate } from "./model.js";
import { hasDigits, afterRoute } from "./route.js";
import { type Rule, type Board, bit, digits, binary, compileElement, lineClue } from "./rules.js";

export const exteriorKinds = {
  room: "Numbered Rooms",
  free: "Free digit",
  sky: "Skyscraper",
  running: "Running Start",
  sandwich: "Sandwich",
  xsum: "X-Sum",
  little: "Sum along ray",
};
export type ExteriorKind = keyof typeof exteriorKinds;
export interface ExteriorCell {
  id: number;
  kind: ExteriorKind;
  direction: number;
  value: number;
}
export interface Exterior {
  cells: ExteriorCell[];
  paths: ElementSpec[];
}
export const exteriorLines: Kind[] = [
  "renban",
  "thermo",
  "whispers",
  "palindrome",
  "arrow",
  "zipper",
  "between",
  "double",
  "slow",
  "nabner",
  "entropy",
  "modular",
  "custom",
  "pattern",
  "machine",
  "segmentSum",
];
export const arrows = ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"];
const steps = [
  [-1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, -1],
];
export const perimeter = (n: number) => range(4 * n + 4).map((i) => n * n + i);

// Stable document identifiers keep interior cells at 0..n²-1. Only
// occupied slots consume solver domains, after the other solution layers.
export function spot(n: number, row: number, col: number) {
  if (row < -1 || row > n || col < -1 || col > n) return -1;
  if (row === -1) return n * n + col + 1;
  if (row === n) return n * n + 3 * n + 3 + col;
  if (col === -1 || col === n) return n * n + n + 2 + 2 * row + (col === n ? 1 : 0);
  return row * n + col;
}
export function locationOf(n: number, id: number): [number, number] {
  if (id < n * n) return [Math.floor(id / n), id % n];
  const k = id - n * n;
  if (k < n + 2) return [-1, k - 1];
  if (k >= 3 * n + 2) return [n, k - 3 * n - 3];
  return [Math.floor((k - n - 2) / 2), (k - n - 2) % 2 ? n : -1];
}
export function squareName(n: number, id: number) {
  const [r, c] = locationOf(n, id);
  if (id < n * n) return `r${r + 1}c${c + 1}`;
  const side = r < 0 ? "Top" : r >= n ? "Bottom" : "";
  const edge = c < 0 ? "Left" : c >= n ? "Right" : "";
  return side && edge ? side + " " + edge.toLowerCase() : side ? side + " " + (c + 1) : edge + " " + (r + 1);
}
export function exteriorRay(n: number, id: number, direction: number) {
  let [r, c] = locationOf(n, id);
  const [dr, dc] = steps[direction];
  const cells: number[] = [];
  while (true) {
    r += dr;
    c += dc;
    if (r < 0 || c < 0 || r >= n || c >= n) return cells;
    cells.push(r * n + c);
  }
}
export function exteriorCell(n: number, id: number, kind: ExteriorKind = "room"): ExteriorCell {
  const [r, c] = locationOf(n, id);
  const dy = r < 0 ? 1 : r >= n ? -1 : 0,
    dx = c < 0 ? 1 : c >= n ? -1 : 0;
  const direction = steps.findIndex(([dr, dc]) => dy === dr && dx === dc);
  return { id, kind, direction, value: 0 };
}
export function variable(p: Puzzle, id: number) {
  if (id < p.n * p.n) return id;
  const i = p.exterior?.cells.findIndex((e) => e.id === id) ?? -1;
  if (i < 0) throw Error("Choose a playable outside cell.");
  return afterRoute(p) + i;
}
export function validateExterior(p: Puzzle, x: Exterior) {
  const { n } = p;
  if (!hasDigits(p) || p.fill) throw Error("Exterior clues require a digit grid.");
  if (
    !x ||
    !Array.isArray(x.cells) ||
    !x.cells.length ||
    x.cells.length > 4 * n + 4 ||
    !Array.isArray(x.paths) ||
    x.paths.length > 256
  )
    throw Error("Choose at least one outside cell and at most 256 paths.");
  const seen = new Set<number>();
  for (const cell of x.cells) {
    if (
      !cell ||
      !Number.isInteger(cell.id) ||
      cell.id < n * n ||
      cell.id >= (n + 2) ** 2 ||
      seen.has(cell.id) ||
      typeof cell.kind !== "string" ||
      !Object.hasOwn(exteriorKinds, cell.kind) ||
      !Number.isInteger(cell.direction) ||
      !steps[cell.direction] ||
      !Number.isInteger(cell.value) ||
      cell.value < 0 ||
      cell.value > n
    )
      throw Error("Invalid outside digit or direction.");
    seen.add(cell.id);
    const ray = exteriorRay(n, cell.id, cell.direction);
    if (!ray.length || (!["room", "free", "little"].includes(cell.kind) && ray.length !== n))
      throw Error("Choose an inward direction that covers the whole line for this clue.");
  }
  for (const e of x.paths) {
    if (
      !e ||
      !exteriorLines.includes(e.kind) ||
      !Array.isArray(e.cells) ||
      !e.cells.some((i) => seen.has(i)) ||
      !e.cells.every((i) => Number.isInteger(i) && i >= 0 && (i < n * n || seen.has(i))) ||
      (e.kind !== "machine" && (e.cells.length > n * n || new Set(e.cells).size !== e.cells.length))
    )
      throw Error("Include a playable outside cell. Only state machines may revisit a cell.");
    // Check the rule parameters on an interior proxy for each position.
    const cells = e.kind === "machine" ? e.cells.map((i) => (i < n * n ? i : 0)) : range(e.cells.length);
    validate({ ...blank(n), elements: [{ ...e, cells }] });
  }
}

// The first digit indexes the ray and the digit there equals the
// exterior variable. Carry support for all three roles, including X=1.
function numberedRooms(out: number, ray: number[], unique: boolean): Rule {
  const first = ray[0];
  return {
    cells: [out, ...ray],
    filter(b) {
      let starts = 0,
        values = 0;
      for (let j = 0; j < ray.length; j++) {
        const d = bit(j + 1);
        if (!(b[first] & d)) continue;
        const possible = b[out] & b[ray[j]] & (j === 0 ? d : unique ? ~d : -1);
        if (!possible) continue;
        starts |= d;
        values |= possible;
      }
      if (!starts) return false;
      b[first] = starts;
      b[out] = values;
      if (!(starts & (starts - 1))) b[ray[31 - Math.clz32(starts)]] &= values;
      return true;
    },
  };
}
// For a run of length k the first k digits increase strictly. The next
// pair, if present, must stop the run. A chain needs only two passes.
function runningStarts(n: number, ray: number[]) {
  const increasing = binary(n, (a, b) => a < b),
    stop = binary(n, (a, b) => a >= b);
  const steps = ray.slice(1).map((i, k) => increasing(ray[k], i));
  return range(n).map((k) => {
    const chain = steps.slice(0, k);
    if (k + 1 < n) chain.push(stop(ray[k], ray[k + 1]));
    return {
      filter(b: Board) {
        for (const r of chain) if (!r.filter(b)) return false;
        for (let j = chain.length - 2; j >= 0; j--) if (!chain[j].filter(b)) return false;
        return true;
      },
    };
  });
}

export function variableClue(p: Puzzle, cell: ExteriorCell, out: number): Rule {
  const n = p.n,
    ray = exteriorRay(n, cell.id, cell.direction);
  const h = enabled(p);
  const unique = cell.direction % 2 === 0 && (cell.direction % 4 === 0 ? h.columns : h.rows);
  if (cell.kind === "room") return numberedRooms(out, ray, unique);
  if (cell.kind === "little") {
    return compileElement(p, { kind: "arrow", cells: [out, ...ray] })[0];
  }
  const choices =
    cell.kind === "running"
      ? runningStarts(n, ray)
      : range(n).map((i) =>
          lineClue({ kind: cell.kind as "sky" | "xsum" | "sandwich", cells: ray, value: i + 1 }, unique),
        );
  const union = new Uint16Array(n);
  let trial: Board;
  return {
    cells: [out, ...ray],
    filter(b) {
      if (!trial || trial.length !== b.length) trial = b.slice();
      let possible = 0;
      union.fill(0);
      for (const d of digits(b[out])) {
        trial.set(b);
        if (!choices[d - 1].filter(trial)) continue;
        possible |= bit(d);
        ray.forEach((i, k) => (union[k] |= trial[i]));
      }
      if (!possible) return false;
      b[out] = possible;
      ray.forEach((i, j) => (b[i] = union[j]));
      return true;
    },
  };
}
export function exteriorRules(p: Puzzle) {
  const x = p.exterior!;
  const rules = x.cells.flatMap((cell, i) =>
    cell.kind === "free" ? [] : [variableClue(p, cell, afterRoute(p) + i)],
  );
  for (const path of x.paths)
    rules.push(...compileElement(p, { ...path, cells: path.cells.map((id) => variable(p, id)) }));
  return rules;
}
export function exteriorDescription(x: Exterior, n: number) {
  const names = new Set(x.cells.map((e) => e.kind));
  const rules = [
    `Each outlined exterior cell holds a digit from 1 to ${n} and belongs to no row, column or region. Read inward along its arrow.`,
  ];
  if (names.has("room"))
    rules.push("R · Numbered Rooms. If the first digit is X, the Xth digit equals the exterior value.");
  if (names.has("running"))
    rules.push("A · Count the length of the initial strictly increasing run, including the first digit.");
  if (names.has("sky"))
    rules.push("S · Count visible buildings from this side. A taller or equal building blocks the view.");
  if (names.has("sandwich"))
    rules.push(`B · The exterior value is the sum between the unique 1 and ${n} on that line.`);
  if (names.has("xsum"))
    rules.push("X · The first X digits sum to the exterior value, where X is the first digit.");
  if (names.has("little")) rules.push("Σ · Sum all digits in the indicated direction.");
  return rules.join(" ");
}
