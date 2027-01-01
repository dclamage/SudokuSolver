import { checkRegionMarks, markRules, type RegionMark } from "./region-clues.js";
import type { Puzzle, ElementSpec } from "./model.js";

export const unplaced = 65535;
export type Edge = [number, number];
export type Relation = "off" | "join" | "border";
export interface Chaos {
  marks?: RegionMark[];
  joins: Edge[];
  borders: Edge[];
  white: Relation;
  black: Relation;
  entropy: boolean;
  zipperSeparate: boolean;
  zipperCount: boolean;
}

export function emptyChaos(): Chaos {
  return {
    joins: [],
    borders: [],
    white: "off",
    black: "off",
    entropy: false,
    zipperSeparate: false,
    zipperCount: false,
  };
}
export const chaosSettings = (on: boolean): Chaos =>
  on
    ? {
        ...emptyChaos(),
        white: "join",
        black: "border",
        entropy: true,
        zipperSeparate: true,
        zipperCount: true,
      }
    : emptyChaos();

export function orthogonal(n: number, i: number) {
  return [i - n, i - 1, i + 1, i + n].filter((j) => j >= 0 && j < n * n && Math.abs((i % n) - (j % n)) <= 1);
}
export function edgesOf(n: number) {
  const edges: Edge[] = [];
  for (let i = 0; i < n * n; i++) {
    if (i % n < n - 1) edges.push([i, i + 1]);
    if (i + n < n * n) edges.push([i, i + n]);
  }
  return edges;
}

export function validateChaos(n: number, c: Chaos) {
  if (n > 9) throw Error("Unknown regions currently support sizes 4–9.");
  if (
    !c ||
    ![c.entropy, c.zipperCount, c.zipperSeparate].every((v) => typeof v === "boolean") ||
    ![c.white, c.black].every((v) => ["off", "join", "border"].includes(v))
  )
    throw Error("Invalid region rules.");
  validateBoundaries(n, c);
  if (c.marks !== undefined) checkRegionMarks(n, c.marks);
}
export function validateBoundaries(n: number, c: Boundaries) {
  const seen = new Set<number>();
  for (const list of [c.joins, c.borders]) {
    if (!Array.isArray(list) || list.length > 2 * n * (n - 1)) throw Error("Invalid region edges.");
    for (const pair of list) {
      if (!Array.isArray(pair) || pair.length !== 2) throw Error("Invalid edge.");
      const [a, b] = pair,
        k = a * n * n + b;
      if (
        !Number.isInteger(a) ||
        !Number.isInteger(b) ||
        a < 0 ||
        a >= n * n ||
        a >= b ||
        !orthogonal(n, a).includes(b) ||
        seen.has(k)
      )
        throw Error("Choose one join or border per neighboring pair.");
      seen.add(k);
    }
  }
}

export function setRegionEdge(c: Boundaries, edge: Edge, mode: Relation) {
  const [i, j] = edge,
    a = Math.min(i, j),
    b = Math.max(i, j);
  const other = ([x, y]: Edge) => x !== a || y !== b;
  c.joins = c.joins.filter(other);
  c.borders = c.borders.filter(other);
  if (mode === "join") c.joins.push([a, b]);
  if (mode === "border") c.borders.push([a, b]);
}

export function regionClues(p: Puzzle) {
  const c = p.chaos!,
    joins = c.joins.slice(),
    apart = c.borders.slice(),
    centers: number[] = [];
  // Only unconditional marks can add unconditional region relations.
  for (const e of p.elements) {
    const line = e.cells;
    if (e.kind === "dot") {
      const mode = e.value === 2 ? c.black : c.white;
      if (mode !== "off") (mode === "join" ? joins : apart).push([line[0], line[1]]);
    } else if (e.kind === "entropy" && c.entropy) {
      for (let i = 1; i < line.length; i++) for (let j = 0; j < i; j++) apart.push([line[i], line[j]]);
    } else if (e.kind === "zipper" && line.length % 2) {
      const center = line[line.length >> 1];
      if (c.zipperCount && !centers.includes(center)) centers.push(center);
      if (c.zipperSeparate) for (const i of line) if (i !== center) apart.push([center, i]);
    }
  }
  return { joins, apart, centers };
}

export function followsRegions(e: ElementSpec): boolean {
  const r = e.recipe;
  return (
    e.linked?.inputs.some((a) => a.read === "region" || a.read === "border") ||
    e.kind === "regionSum" ||
    e.kind === "boxIndex" ||
    e.kind === "disjoint" ||
    (r?.type === "groups" && r.split === "regions") ||
    (r?.type === "index" && (r.lookup === "box" || r.lookup === "psycho")) ||
    (r?.type === "pair" && (r.area === "inside" || r.area === "across")) ||
    !!e.group?.children.some(followsRegions)
  );
}

export function chaosDescription(c: Chaos, n: number) {
  const text = [
    `Divide the board into ${n} orthogonally connected regions of ${n} cells. Each contains every digit once.`,
  ];
  if (c.joins.length) text.push("Teal bars connect cells in the same region.");
  if (c.borders.length) text.push("Heavy borders separate regions.");
  for (const key of ["white", "black"] as const)
    if (c[key] !== "off")
      text.push(
        `Cells joined by a ${key} dot belong to ${c[key] === "join" ? "the same region" : "different regions"}.`,
      );
  if (c.entropy) text.push("All cells on each entropic line belong to different regions.");
  if (c.zipperSeparate)
    text.push("A zipper's central cell shares its region with no other cell on that zipper.");
  if (c.zipperCount)
    text.push(
      "A zipper's central digit counts cells of its region in the surrounding 3×3 area, including itself.",
    );
  if (c.marks) text.push(...markRules(c.marks));
  return text.join(" ");
}

export type Boundaries = Pick<Chaos, "joins" | "borders">;

export function withBoundaries(p: Puzzle, marks: Boundaries) {
  const c = p.chaos;
  if (!c) return;
  return { ...c, joins: c.joins.concat(marks.joins), borders: c.borders.concat(marks.borders) };
}

// A player may connect entire regions, surround them or mix both styles.
// Called after verifying that all the entered edges admit a solution.
export function boundariesComplete(p: Puzzle, solution: number[]) {
  if (!p.chaos) return true;
  const n = p.n,
    off = solution.length - n * n;
  const { joins, apart } = regionClues(p);
  const same = rangeOfCells(n),
    groups = rangeOfCells(n);
  const blocked = new Set(apart.map(([a, b]) => Math.min(a, b) * n * n + Math.max(a, b)));
  for (const [i, j] of joins) {
    same[i].push(j);
    same[j].push(i);
  }
  for (const [i, j] of edgesOf(n))
    if (!blocked.has(i * n * n + j)) {
      groups[i].push(j);
      groups[j].push(i);
    }
  function flood(list: number[][], i: number) {
    const seen = new Set([i]);
    for (const j of seen) for (const k of list[j]) seen.add(k);
    return seen.size;
  }
  const checked = new Set<number>();
  for (let i = 0; i < n * n; i++) {
    const id = solution[off + i];
    if (checked.has(id)) continue;
    if (flood(same, i) !== n && flood(groups, i) !== n) return false;
    checked.add(id);
  }
  return checked.size === n;
}
function rangeOfCells(n: number) {
  return Array.from({ length: n * n }, () => [] as number[]);
}
