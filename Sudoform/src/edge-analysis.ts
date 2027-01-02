import { edgesOf, orthogonal, type Edge } from "./chaos.js";
import { markerIndex } from "./editing.js";
import {
  classifyEdit,
  type EditStatus,
  exact,
  measureEdit,
  tally,
  turnover,
  type Outcome,
  type Trial,
  type Turnover,
} from "./edit-outcomes.js";
import { Engine } from "./engine.js";
import { coversNegative, edges, leaves, type ElementSpec, type Puzzle } from "./model.js";
import { placementTable } from "./placement-table.js";
import { edgeKey, isStamp, pairTable, toggleEdge } from "./recipe.js";
import { hasDigits } from "./route.js";
import { binary, bit } from "./rules.js";
import { isUndecided, markerFamily, negativeFamily, settleEdge } from "./undecided.js";

export type MarkerKind = "dot" | "xv";
type StampKey = `mark:${string}`;
export type EdgeClue = MarkerKind | "less" | "difference" | "ratio" | StampKey;

// Mark names are unique in a puzzle. An element index can shift when
// replacing an ordinary clue earlier in the same list.
export const stampKey = (e: ElementSpec): StampKey => `mark:${e.label}`;
export const customEdge = (kind: EdgeClue): kind is StampKey => kind.startsWith("mark:");
function stamp(p: Puzzle, key: StampKey) {
  const e = p.elements.find((e) => isStamp(e.recipe) && stampKey(e) === key);
  if (!e || !isStamp(e.recipe)) throw Error("Choose a custom mark in this puzzle.");
  return e;
}
export function onEdge(e: ElementSpec, cells: number[]) {
  return isStamp(e.recipe) && e.marks!.some(([i, j]) => edgeKey(i, j) === edgeKey(cells[0], cells[1]));
}
export interface EdgeRequest {
  kind: EdgeClue;
  replace?: EdgeClue;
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
  status: EditStatus;
}
export const markerValues = (kind: MarkerKind) => (kind === "dot" ? [0, 1, 2] : [0, 10, 5]);

export function edgeValues(kind: EdgeClue, n: number) {
  if (customEdge(kind)) return [0, 1];
  if (kind === "less") return [0, 1, 2];
  if (kind === "difference" || kind === "ratio")
    return [0, ...Array.from({ length: n - 1 }, (_, i) => i + (kind === "ratio" ? 2 : 1))];
  return markerValues(kind);
}

export function edgeFamily(kind: EdgeClue, p: Puzzle) {
  if (customEdge(kind)) return markerFamily(stamp(p, kind))!;
  return kind === "ratio" || kind === "difference" ? "dot" : kind;
}

export function edgeClues(p: Puzzle, cells: Edge) {
  return p.elements.filter((e) =>
    edges.includes(e.kind) ? cells.every((i) => e.cells.includes(i)) : onEdge(e, cells),
  );
}

// Only an unambiguous, standalone clue can be replaced across types.
export function otherClue(p: Puzzle, kind: EdgeClue, cells: Edge) {
  const [e, other] = edgeClues(p, cells);
  if (!e || other || e.linked) return;
  if (isStamp(e.recipe)) return stampKey(e) === kind ? undefined : stampKey(e);
  return e.kind === kind || e.library ? undefined : e.kind as EdgeClue;
}

export const replacing = -2;
// For inequalities, 1 means the left or upper digit is smaller and 2
// means the right or lower digit is smaller, regardless of gesture order.
export function edgeValue(p: Puzzle, kind: EdgeClue, cells: Edge, replace?: EdgeClue) {
  if (replace && replace === otherClue(p, kind, cells)) return replacing;
  if (customEdge(kind)) {
    const e = stamp(p, kind);
    return onEdge(e, cells) ? 1 : isUndecided(p, markerFamily(e)!, cells) ? -1 : 0;
  }
  const e = p.elements[markerIndex(p.elements, kind, cells)];
  if (!e) return isUndecided(p, edgeFamily(kind, p), cells) ? -1 : 0;
  if (kind === "less") return e.cells[0] < e.cells[1] ? 1 : 2;
  if (kind === "difference" || kind === "ratio") return e.value!;
  return kind === "dot" ? (e.value === 2 ? 2 : 1) : e.value === 5 ? 5 : 10;
}

// Match the palette's replacement behavior. Keep parallel clues, including
// the other marker family and marks inside a custom group, intact.
export function editEdge(p: Puzzle, kind: EdgeClue, cells: Edge, value: number, replace?: EdgeClue): Puzzle {
  if (!hasDigits(p) || p.fill) throw Error("Choose a grid with digits.");
  if (
    !cells.every((i) => Number.isInteger(i) && i >= 0 && i < p.n * p.n) ||
    !orthogonal(p.n, cells[0]).includes(cells[1])
  )
    throw Error("Choose two adjacent cells.");
  const current = edgeValue(p, kind, cells, replace);
  if (current === value) return p;
  if (replace) {
    if (current !== replacing) throw Error("Choose one existing edge clue to replace.");
    p = editEdge(p, replace, cells, 0);
  }
  if (!edgeValues(kind, p.n).includes(value)) throw Error("Choose a valid marker.");
  p = settleEdge(p, edgeFamily(kind, p), cells);
  if (customEdge(kind)) {
    const e = stamp(p, kind);
    if (onEdge(e, cells) === !!value) return p;
    const marks = e.marks!.slice();
    toggleEdge(marks, cells);
    return { ...p, elements: p.elements.map((item) => item === e ? { ...e, marks } : item) };
  }
  const index = markerIndex(p.elements, kind, cells);
  if (!value && index < 0) return p;
  const elements = p.elements.slice();
  const mark: ElementSpec = { ...elements[index], kind, cells: cells.slice() };
  if (kind === "less") {
    if (cells[0] < cells[1] !== (value === 1)) mark.cells.reverse();
  } else mark.value = value;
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
  if (a.p.chaos || a.p.elements.some((e) => e.group && leaves([e]).some(negativeFamily)))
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
  const { kind, cells, cap, replace } = req;
  const budget = req.prove ? Infinity : 12000;
  const current = edgeValue(p, kind, cells, replace);
  const base = measureEdit(editEdge(p, kind, cells, current, replace), cap, budget);
  const report: EdgeReport = { current, options: [{ value: current, ...base.outcome }] };
  for (const value of edgeValues(kind, p.n)) {
    if (current === value) continue;
    progress?.(report);
    const next = measureEdit(editEdge(p, kind, cells, value, replace), cap, budget);
    report.options.push({ value, ...next.outcome, change: edgeChanges(base, next, cells, cap, budget) });
  }
  return report;
}

// A new clue can only filter old answers when its edge keeps exactly
// the same negative tests. Count two witnesses or use a complete set.
// Removals, replacements and changes to the negative tests need a fresh
// search even when the original puzzle has no answers.
function placementCheck(p: Puzzle, kind: EdgeClue, value: number, protect: boolean) {
  if (!value || p.chaos || p.fill || !hasDigits(p) || p.n > 9 || (protect && p.intentions?.length)) return;
  const family = edgeFamily(kind, p);
  const rules = leaves(p.elements).filter((e) => negativeFamily(e) === family);
  let mark: ElementSpec, blank: boolean, open: boolean;
  if (customEdge(kind)) {
    const { recipe } = stamp(p, kind);
    if (!isStamp(recipe)) return;
    // The placement table sees just the positive relation. A settled
    // negative edge may restore answers and must be solved afresh.
    mark = { kind: "custom", table: pairTable(recipe, p.n), cells: [] };
    blank = !rules.length;
    open = rules.every((e) => p.elements.includes(e));
  } else {
    mark = { kind, cells: [], value };
    blank = !rules.some((e) => coversNegative(p, e.kind, mark));
    open = rules.every((e) => coversNegative(p, e.kind, mark));
  }
  if (!blank && (!open || !p.undecided?.length)) return;
  const engine = new Engine(p);
  const free = engine.permutableDigits;
  const table = placementTable(p, mark, 2, free);
  if (!table) return;
  const space = engine.sampleSpace(1, free ? 1 : 32, 1024);
  const samples =
    !space.complete && !free && space.samples.length > 1 ? engine.variedSamples(2, 32) : space.samples;
  return (cells: Edge, current: number): EditStatus | undefined => {
    if (!((current === 0 && blank) || (current === -1 && open))) return;
    let found = 0;
    const path = kind === "less" && value === 2 ? [cells[1], cells[0]] : cells;
    for (const sample of samples) {
      const code = table.code(sample, path);
      if (table.copies[code] > 1 || (table.legal[code] && ++found > 1)) return "multiple";
    }
    if (space.complete) return found ? "unique" : "none";
  };
}

export function surveyEdges(
  p: Puzzle,
  kind: EdgeClue,
  value: number,
  protect: boolean,
  progress?: (rows: EdgeResult[]) => void,
  replace?: EdgeClue,
) {
  const rows: EdgeResult[] = [];
  if (!edgeValues(kind, p.n).includes(value)) throw Error("Choose a valid marker.");
  const placement = !replace ? placementCheck(p, kind, value, protect) : undefined;
  for (const cells of edgesOf(p.n)) {
    const current = edgeValue(p, kind, cells, replace);
    if (replace && current !== replacing) continue;
    if (current === value) continue;
    let status = placement?.(cells, current);
    if (!status) {
      const q = editEdge(p, kind, cells, value, replace);
      const check = protect ? q : { ...q, intentions: undefined };
      const { outcome } = measureEdit(check, 1, 1500, false);
      status = classifyEdit(outcome, !!check.intentions?.length);
    }
    rows.push({ cells, status });
    if (rows.length % 8 === 0) progress?.(rows);
  }
  return rows;
}
