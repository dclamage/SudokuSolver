import { edgesOf, type Edge } from "./chaos.js";
import type { Puzzle } from "./model.js";

export type RouteKind = "loop" | "path" | "flow";
export type RouteRule = "free" | "prime" | "multiple" | "consecutive" | "whispers" | "parity";
export const routeNames = { loop: "Loop", path: "Path", flow: "Flow" };
export const stepNames = {
  free: "Any digits",
  prime: "Prime sum",
  multiple: "One divides the other",
  consecutive: "Consecutive",
  whispers: "Difference of at least 5",
  parity: "Same parity",
};
export interface Route {
  kind: RouteKind;
  digits: boolean;
  cover: "all" | "some" | "dark";
  diagonal: boolean;
  rule: RouteRule;
  primeRegions: boolean;
  marks: number[]; // Ordered checkpoints, or matching Flow terminals
  cells: number[]; // 0 unmarked, 1 required, 2 excluded
  links: Edge[];
  walls: Edge[];
  blocked: Edge[];
}
export const emptyRoute = (n: number, kind: RouteKind = "loop", digits = false): Route => ({
  kind,
  digits,
  cover: kind === "path" ? "some" : "all",
  diagonal: false,
  rule: "free",
  primeRegions: false,
  marks: Array(n * n).fill(0),
  cells: Array(n * n).fill(0),
  links: [],
  walls: [],
  blocked: [],
});

export const hasDigits = (p: Puzzle) => p.field?.digits !== false && p.route?.digits !== false;
export const routeOffset = (p: Puzzle) => p.n * p.n * (+hasDigits(p) + Number(!!p.field));
export const edgeOffset = (p: Puzzle) => routeOffset(p) + p.n * p.n;
export const routeLength = (n: number, r: Route) =>
  n * n + 2 * n * (n - 1) + (r.diagonal ? 2 * (n - 1) * (n - 1) : 0);
export function routeEdges(n: number, r: Route) {
  const edges = edgesOf(n);
  if (r.diagonal)
    for (let i = 0; i < n * n - n; i++) if (i % n < n - 1) edges.push([i, i + n + 1], [i + 1, i + n]);
  return edges;
}
export const edgeId = (a: number, b: number) => Math.min(a, b) * 256 + Math.max(a, b);
export function hasEdge(list: Edge[], [a, b]: Edge) {
  return list.some(([i, j]) => edgeId(i, j) === edgeId(a, b));
}
export function markRoute(r: Route, [a, b]: Edge, kind: "links" | "walls" | "blocked" | "erase") {
  for (const name of ["links", "walls", "blocked"] as const)
    r[name] = r[name].filter(([i, j]) => edgeId(i, j) !== edgeId(a, b));
  if (kind !== "erase") r[kind].push(a < b ? [a, b] : [b, a]);
}
export function wallSet(n: number, r: Route) {
  const blocked = new Set(r.walls.map(([a, b]) => edgeId(a, b)));
  if (r.diagonal)
    for (let i = 0; i < n * n - n; i++)
      if (i % n < n - 1) {
        const a = i,
          b = i + 1,
          c = i + n,
          d = i + n + 1;
        if (
          blocked.has(edgeId(a, b)) ||
          blocked.has(edgeId(c, d)) ||
          blocked.has(edgeId(a, c)) ||
          blocked.has(edgeId(b, d))
        ) {
          blocked.add(edgeId(a, d));
          blocked.add(edgeId(b, c));
        }
      }
  return blocked;
}
export function endpoints(r: Route) {
  if (r.kind === "loop") return [];
  const used = r.marks.flatMap((v, i) => (v ? [i] : [])).sort((a, b) => r.marks[a] - r.marks[b]);
  if (r.kind === "flow") return used;
  return [used[0], used[used.length - 1]];
}

export function validateRoute(p: Puzzle, r: Route) {
  const { n } = p;
  const list = (a: number[], hi: number) =>
    Array.isArray(a) && a.length === n * n && a.every((i) => Number.isInteger(i) && i >= 0 && i <= hi);
  if (
    !r ||
    !Object.hasOwn(routeNames, r.kind) ||
    !Object.hasOwn(stepNames, r.rule) ||
    !["all", "some", "dark"].includes(r.cover) ||
    ![r.digits, r.primeRegions, r.diagonal].every((v) => typeof v === "boolean") ||
    !list(r.cells, 2) ||
    !list(r.marks, r.kind === "flow" ? 26 : n * n)
  )
    throw Error("Invalid path rules.");
  if (!r.digits && (r.rule !== "free" || r.primeRegions || p.chaos))
    throw Error("These rules require a digit layer.");
  if (p.field && r.digits !== p.field.digits) throw Error("Choose consistent digit layers.");
  if (r.cover === "dark" && !p.field) throw Error("Link the path to a layout first.");
  if (r.primeRegions && p.chaos) throw Error("Prime region sums currently require drawn regions.");
  const labels = r.marks.filter(Boolean);
  if (r.marks.some((v, i) => v && r.cells[i]))
    throw Error("Choose a checkpoint or a visit clue in each cell.");
  if (r.kind === "flow") {
    if (!labels.length) throw Error("Place two matching endpoints for at least one pair.");
    for (const v of new Set(labels))
      if (labels.filter((k) => k === v).length !== 2)
        throw Error("Place both ends of pair " + String.fromCharCode(64 + v) + ".");
  } else {
    if (r.kind === "path" && labels.length < 2) throw Error("Select the start and finish cells.");
    if (new Set(labels).size !== labels.length) throw Error("Use each checkpoint number only once.");
  }
  const ids = new Set(routeEdges(n, r).map(([a, b]) => edgeId(a, b)));
  for (const group of [r.walls, r.blocked, r.links]) {
    if (!Array.isArray(group)) throw Error("Invalid route marks.");
    for (const edge of group) {
      if (!Array.isArray(edge) || edge.length !== 2) throw Error("Invalid path edge.");
      const [a, b] = edge;
      if (
        !Number.isInteger(a) ||
        !Number.isInteger(b) ||
        a < 0 ||
        b >= n * n ||
        b <= a ||
        (group === r.walls && b - a !== 1 && b - a !== n) ||
        !ids.delete(edgeId(a, b))
      )
        throw Error("Use one mark per neighboring pair.");
    }
  }
}
export function routeDescription(r: Route) {
  const lines = [
    r.kind === "loop"
      ? "Draw one closed loop. Visit numbered checkpoints in order."
      : r.kind === "path"
        ? "Draw one path from the lowest to highest checkpoint, visiting the others in order."
        : "Connect each pair of matching letters with a separate path.",
  ];
  lines.push(
    "Travel through cell centers without revisiting, sharing or crossing. " +
      (r.diagonal ? "A diagonal requires a 2×2 area free of internal walls." : "Move orthogonally."),
  );
  if (r.cover === "all") lines.push("Visit every cell.");
  if (r.cover === "dark") lines.push("Visit exactly the occupied cells of the layout.");
  if (r.links.length || r.walls.length || r.blocked.length)
    lines.push("Follow green segments. Do not cross walls or use steps marked ×.");
  if (r.cells.some(Boolean)) lines.push("Visit cells with a green dot. Avoid cells with a red cross.");
  if (r.rule !== "free") lines.push("Each step must satisfy the following rule. " + stepNames[r.rule] + ".");
  if (r.primeRegions) lines.push("In each visited region, the sum of all visited digits is prime.");
  return lines.join(" ");
}

export function stepVariables(p: Puzzle, cells: number[]) {
  if (!p.route || cells.length < 2) return [];
  const index = new Map(routeEdges(p.n, p.route).map(([i, j], k) => [edgeId(i, j), k]));
  return cells.slice(1).map((j, k) => {
    const id = index.get(edgeId(cells[k], j));
    return id === undefined ? -1 : edgeOffset(p) + id;
  });
}
export const afterRoute = (p: Puzzle) => routeOffset(p) + (p.route ? routeLength(p.n, p.route) : 0);
export const afterExterior = (p: Puzzle) => afterRoute(p) + (p.exterior?.cells.length ?? 0);
export interface RouteNotes {
  links: Edge[];
  blocked: Edge[];
}
export const routeEntries = (r: Route | undefined, notes: RouteNotes): Route | undefined =>
  r && {
    ...r,
    links: r.links.concat(notes.links),
    blocked: r.blocked.concat(notes.blocked),
  };
export function routeComplete(p: Puzzle, answer: number[]) {
  if (!p.route) return true;
  const off = edgeOffset(p);
  return routeEdges(p.n, p.route).every((e, k) => answer[k + off] !== 1 || hasEdge(p.route!.links, e));
}
