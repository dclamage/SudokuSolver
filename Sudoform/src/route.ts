import { pairKey } from "./grid-geometry.js";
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
  portals?: Edge[];
  doors?: Edge[];
  grapes?: Edge[];
  stops?: number[];
  matchPortals?: boolean;
  smallerDoors?: boolean;
  flexible?: boolean;
  numbered?: boolean; // Flow pairs printed as numbers instead of A–Z, a–z
  splitParity?: boolean;
  kind: RouteKind;
  digits: boolean;
  cover: "all" | "some" | "dark" | "open";
  diagonal: boolean;
  induced?:boolean;
  rule: RouteRule;
  primeRegions: boolean;
  marks: number[]; // Ordered checkpoints, or matching Flow terminals
  cells: number[]; // 0 unmarked, 1 required, 2 excluded
  links: Edge[];
  walls: Edge[];
  blocked: Edge[];
}
export const pairLimit = (r: Route) => r.numbered ? 999 : 52;
export const routeLabel = (r: Route, v: number) =>
  r.kind === "flow" && !r.numbered ? String.fromCharCode((v <= 26 ? 64 : 70) + v) : String(v);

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
function extraJumps(n: number, r: Route) {
  return (r.portals ?? []).filter(([a, b]) => {
    const dr = Math.abs(Math.floor(a / n) - Math.floor(b / n)),
      dc = Math.abs((a % n) - (b % n));
    return dr > 1 || dc > 1 || (!r.diagonal && dr + dc > 1);
  });
}
export const routeLength = (n: number, r: Route) =>
  n * n + 2 * n * (n - 1) + (r.diagonal ? 2 * (n - 1) * (n - 1) : 0) + extraJumps(n, r).length;
export function routeEdges(n: number, r: Route) {
  const edges = edgesOf(n);
  if (r.diagonal)
    for (let i = 0; i < n * n - n; i++) if (i % n < n - 1) edges.push([i, i + n + 1], [i + 1, i + n]);
  edges.push(...extraJumps(n, r));
  return edges;
}
export const edgeId = pairKey;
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
          r.stops?.includes(a) ||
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
    !["all", "some", "dark", "open"].includes(r.cover) ||
    ![r.digits, r.primeRegions, r.diagonal].every((v) => typeof v === "boolean") ||
    !list(r.cells, 2) ||
    !list(r.marks, r.kind === "flow" ? pairLimit(r) : n * n)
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
  if (
    [r.induced, r.flexible, r.numbered, r.splitParity, r.matchPortals, r.smallerDoors].some(
      (v) => v !== undefined && typeof v !== "boolean",
    )
  )
    throw Error("Invalid route settings.");
  if (r.flexible && r.kind !== "flow") throw Error("Interchangeable finishes need Flow.");
  if ((r.splitParity || r.matchPortals || r.smallerDoors || r.grapes?.length) && !r.digits)
    throw Error("These door and teleport rules need digits.");
  if (r.flexible) {
    const starts = labels.filter((v) => v === 1).length,
      ends = labels.filter((v) => v === 2).length;
    if (!starts || starts !== ends || starts + ends !== labels.length)
      throw Error("Place equal numbers of starts and finishes.");
    if (r.splitParity && (r.rule !== "parity" || starts !== 2))
      throw Error("Place two starts and two finishes for even and odd routes.");
  } else if (r.splitParity) throw Error("Use interchangeable finishes for even and odd routes.");
  else if (r.kind === "flow") {
    if (!labels.length) throw Error("Place two matching endpoints for at least one pair.");
    for (const v of new Set(labels))
      if (labels.filter((k) => k === v).length !== 2)
        throw Error("Place both ends of pair " + routeLabel(r, v) + ".");
  } else {
    if (r.kind === "path" && labels.length < 2) throw Error("Select the start and finish cells.");
    if (new Set(labels).size !== labels.length) throw Error("Use each checkpoint number only once.");
  }
  const used = new Set<number>();
  const seenDoors = new Set<number>();
  for (const [key, values] of [
    ["portals", r.portals],
    ["doors", r.doors],
    ["grapes", r.grapes],
  ] as const) {
    if (values === undefined) continue;
    if (!Array.isArray(values) || values.length > n * n * 2) throw Error("Invalid route markers.");
    for (const pair of values) {
      if (
        !Array.isArray(pair) ||
        pair.length !== 2 ||
        !pair.every((i) => Number.isInteger(i) && i >= 0 && i < n * n) ||
        pair[0] === pair[1]
      )
        throw Error("Choose two different cells.");
      const [i, j] = pair;
      if (key === "portals") {
        if (i > j || used.has(i) || used.has(j)) throw Error("Each teleport needs two unpaired cells.");
        used.add(i);
        used.add(j);
      } else {
        if (
          Math.abs((i % n) - (j % n)) + Math.abs(Math.floor(i / n) - Math.floor(j / n)) !== 1 ||
          seenDoors.has(edgeId(i, j))
        )
          throw Error("Use one door per orthogonal edge.");
        seenDoors.add(edgeId(i, j));
      }
    }
  }
  if (
    r.stops !== undefined &&
    (!Array.isArray(r.stops) ||
      !r.stops.every((i) => Number.isInteger(i) && i >= 0 && i < n * n - n && i % n < n - 1) ||
      new Set(r.stops).size !== r.stops.length)
  )
    throw Error("Place a wall spot at an interior corner.");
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
        (group === r.walls &&
          (Math.abs((a % n) - (b % n)) + Math.abs(Math.floor(a / n) - Math.floor(b / n)) !== 1 ||
            seenDoors.has(edgeId(a, b)))) ||
        !ids.delete(edgeId(a, b))
      )
        throw Error("Use one mark per neighboring pair.");
    }
  }
}
export function routeDescription(r: Route) {
  const lines = [
    r.kind === "loop"
      ? "Draw one closed loop." + (r.marks.some(Boolean) ? " Visit numbered checkpoints in order." : "")
      : r.kind === "path"
        ? "Draw one path from the lowest to highest checkpoint, visiting the others in order."
        : r.flexible
          ? "Draw a path from each start (S) to a different finish (F). Pairings are unknown."
          : `Connect each pair of matching ${r.numbered ? "numbers" : "letters"} with a separate path.`,
  ];
  lines.push(
    "Travel through cell centers without revisiting, sharing or crossing. " +
      (r.diagonal ? "A diagonal requires a 2×2 area free of internal walls." : "Move orthogonally."),
  );
  if(r.induced)lines.push("Any two orthogonally adjacent visited cells must be connected directly.");
  if (r.portals?.length)
    lines.push(
      "Entering a teleport immediately takes you to its matching ring. Resume from there." +
        (r.matchPortals
          ? " Matching teleports have equal digits. Different pairs have different digits."
          : ""),
    );
  if (r.doors?.length)
    lines.push(
      "Use one-way doors only in the direction shown." +
        (r.smallerDoors ? " Each arrow points toward the smaller digit even when unused." : ""),
    );
  if (r.grapes?.length)
    lines.push("Digits across a green grape differ by at least 5, even when the step is unused.");
  if (r.diagonal && r.stops?.length) lines.push("Solid wall spots block both diagonals through that corner.");
  if (r.splitParity) lines.push("One path visits only even digits and the other visits only odd digits.");
  if (r.cover === "all") lines.push("Visit every cell.");
  if (r.cover === "open") lines.push("Visit every unblocked cell exactly once. Skip the shaded blocks.");
  if (r.cover === "dark") lines.push("Visit exactly the occupied cells of the layout.");
  if (r.links.length || r.walls.length || r.blocked.length)
    lines.push("Follow green segments. Do not cross walls or use steps marked ×.");
  if (r.cover !== "open" && r.cells.some(Boolean)) lines.push("Visit cells with a green dot. Avoid cells with a red cross.");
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
  return routeEdges(p.n, p.route).every(
    (e, k) => answer[k + off] !== 1 || hasEdge(p.route!.links, e) || hasEdge(p.route!.portals ?? [], e),
  );
}
