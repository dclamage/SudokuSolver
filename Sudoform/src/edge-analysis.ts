import { edgesOf, orthogonal, type Edge } from "./chaos.js";
import { markerIndex } from "./editing.js";
import {
  exact,
  measureEdit,
  tally,
  turnover,
  type Outcome,
  type Trial,
  type Turnover,
} from "./edit-outcomes.js";
import { Engine } from "./engine.js";
import { leaves, negatives, type ElementSpec, type Puzzle } from "./model.js";
import { hasDigits } from "./route.js";
import { binary, bit } from "./rules.js";

export type MarkerKind = "dot" | "xv";
export interface EdgeRequest {
  kind: MarkerKind;
  cells: Edge;
  cap: number;
  prove?: boolean;
}
export interface EdgeOption extends Outcome {
  value: number;
  change?: Turnover;
}
export interface EdgeReport {
  current: number;
  options: EdgeOption[];
}
export interface EdgeResult {
  cells: Edge;
  status: "none" | "unique" | "multiple" | "conflict" | "unknown";
}
export const markerValues = (kind: MarkerKind) => (kind === "dot" ? [0, 1, 2] : [0, 10, 5]);

export function edgeValue(p: Puzzle, kind: MarkerKind, cells: Edge) {
  const e = p.elements[markerIndex(p.elements, kind, cells)];
  if (!e) return 0;
  return kind === "dot" ? (e.value === 2 ? 2 : 1) : e.value === 5 ? 5 : 10;
}

// Match the palette's replacement behavior. Keep parallel clues, including
// the other marker family and marks inside a custom group, intact.
export function editEdge(p: Puzzle, kind: MarkerKind, cells: Edge, value: number): Puzzle {
  if (!hasDigits(p) || p.fill) throw Error("Choose a grid with digits.");
  if (!markerValues(kind).includes(value)) throw Error("Choose a valid marker.");
  if (
    !cells.every((i) => Number.isInteger(i) && i >= 0 && i < p.n * p.n) ||
    !orthogonal(p.n, cells[0]).includes(cells[1])
  )
    throw Error("Choose two adjacent cells.");
  const index = markerIndex(p.elements, kind, cells);
  if (edgeValue(p, kind, cells) === value) return p;
  const elements = p.elements.slice();
  const mark: ElementSpec = { ...elements[index], kind, cells: cells.slice(), value };
  if (index < 0) elements.push(mark);
  else if (value) elements[index] = mark;
  else elements.splice(index, 1);
  return { ...p, elements };
}

// Ordinary positive and negative markers change only the binary tests on
// this edge. Read the compiled tests so custom negative values and the
// optional 1–2 exemption use exactly the same semantics as solving.
function allowed(t: Trial, [i, j]: Edge) {
  const n = t.p.n;
  const masks = new Uint16Array(n + 1).fill((1 << n) - 1);
  for (const { cells, allowed } of t.base.rules) {
    if (!allowed || cells.length !== 2) continue;
    if (cells[0] === i && cells[1] === j) {
      for (let x = 1; x <= n; x++) masks[x] &= allowed[x];
    } else if (cells[0] === j && cells[1] === i) {
      for (let x = 1; x <= n; x++)
        for (let y = 1; y <= n; y++) if (!(allowed[y] & bit(x))) masks[x] &= ~bit(y);
    }
  }
  return masks;
}

function edgeChanges(a: Trial, b: Trial, cells: Edge, cap: number, budget: number): Turnover {
  const complete = turnover(a, b);
  if (complete) return complete;
  // Dots can also impose region boundaries. A negative rule nested in
  // a branch can change the truth of that entire expression.
  if (a.p.chaos || a.p.elements.some((e) => e.group && leaves([e]).some((c) => negatives.includes(c.kind))))
    return {};
  const before = allowed(a, cells),
    after = allowed(b, cells);
  function part(t: Trial, from: Uint16Array, other: Uint16Array, shared: boolean) {
    let some = false,
      all = true;
    for (let x = 1; x <= t.p.n; x++) {
      const mask = from[x] & (shared ? other[x] : ~other[x]);
      if (mask) some = true;
      if (mask !== from[x]) all = false;
    }
    if (!some) return exact(0);
    if (all) return t.outcome.public;
    if (t.search && !t.search.capped) {
      let count = 0;
      for (const answer of t.search.samples)
        if (!!(other[answer[cells[0]]] & bit(answer[cells[1]])) === shared) count++;
      return exact(count);
    }
    const filter = binary(t.p.n, (x, y) => !!(other[x] & bit(y)) === shared)(...cells);
    return tally(new Engine(t.p, [filter, ...t.base.rules]).boundedSearch(cap, 0, budget));
  }
  return {
    kept: a.search && !a.search.capped ? part(a, before, after, true) : part(b, after, before, true),
    lost: part(a, before, after, false),
    gained: part(b, after, before, false),
  };
}

export function compareEdge(p: Puzzle, req: EdgeRequest, progress?: (r: EdgeReport) => void): EdgeReport {
  const { kind, cells, cap } = req;
  const budget = req.prove ? Infinity : 12000;
  const current = edgeValue(p, kind, cells);
  const base = measureEdit(editEdge(p, kind, cells, current), cap, budget);
  const report: EdgeReport = { current, options: [{ value: current, ...base.outcome }] };
  for (const value of markerValues(kind)) {
    if (current === value) continue;
    progress?.(report);
    const next = measureEdit(editEdge(p, kind, cells, value), cap, budget);
    report.options.push({ value, ...next.outcome, change: edgeChanges(base, next, cells, cap, budget) });
  }
  return report;
}

export function surveyEdges(
  p: Puzzle,
  kind: MarkerKind,
  value: number,
  protect: boolean,
  progress?: (rows: EdgeResult[]) => void,
) {
  const rows: EdgeResult[] = [];
  for (const cells of edgesOf(p.n)) {
    if (edgeValue(p, kind, cells) === value) continue;
    const q = editEdge(p, kind, cells, value);
    const check = protect ? q : { ...q, intentions: undefined };
    const {
      outcome: { public: total, joint },
    } = measureEdit(check, 1, 1500, false);
    const status = !total
      ? "unknown"
      : !total.count
        ? "none"
        : check.intentions?.length && !joint
          ? "unknown"
          : joint?.count === 0
            ? "conflict"
            : total.capped
              ? "multiple"
              : "unique";
    rows.push({ cells, status });
    if (rows.length % 8 === 0) progress?.(rows);
  }
  return rows;
}
