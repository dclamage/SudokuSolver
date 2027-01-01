import { edgesOf } from "./chaos.js";
import type { MarkerKind } from "./edge-analysis.js";
import { Engine } from "./engine.js";
import { intentionRules } from "./intentions.js";
import { leaves, negativeValues, validate, type ElementSpec, type Puzzle } from "./model.js";
import { hasDigits } from "./route.js";
import { binary, bit } from "./rules.js";
import { undecidedEdges, withUndecided } from "./undecided.js";

export interface MarkerRequest {
  kind: MarkerKind;
  protect: boolean;
  black: boolean;
  deeper?: boolean;
}

export interface MarkerPlan {
  additions: ElementSpec[];
  example: number[];
  resolve?: MarkerKind;
}
export interface MarkerPlans {
  plans: MarkerPlan[];
  complete: boolean;
  unchanged: boolean;
}

function matches(kind: MarkerKind, e: ElementSpec) {
  return kind === "xv"
    ? e.kind === "negativeXV"
    : e.kind === "negativeDifference" || e.kind === "negativeRatio";
}

// A conditional negative may apply only on one branch. A Chaos dot can
// move a border. Neither can be completed from a digit pair alone.
export function canComplete(p: Puzzle, kind: MarkerKind) {
  return (
    hasDigits(p) &&
    !p.fill &&
    !p.chaos &&
    p.elements.some((e) => matches(kind, e)) &&
    !p.elements.some((e) => e.group && leaves(e.group.children).some((child) => matches(kind, child)))
  );
}

export function withMarkers(p: Puzzle, plan: MarkerPlan): Puzzle {
  if (plan.resolve) p = withUndecided(p, plan.resolve, []);
  return { ...p, elements: p.elements.concat(plan.additions) };
}

// Build the choices once for every digit pair. Undefined means the edge
// can stay blank, null means a single marker cannot satisfy both rules.
function choices(p: Puzzle, kind: MarkerKind, black: boolean) {
  const values = (key: ElementSpec["kind"]) =>
    new Set(p.elements.filter((e) => e.kind === key).flatMap(negativeValues));
  const ratios = values("negativeRatio");
  const differences = values("negativeDifference");
  const sums = values("negativeXV");
  function mark(a: number, b: number): Omit<ElementSpec, "cells"> | null | undefined {
    if (kind === "xv") {
      const value = a + b;
      if (!sums.has(value)) return;
      return value === 5 || value === 10 ? { kind, value } : null;
    }
    const r = Math.max(a, b) / Math.min(a, b);
    const d = Math.abs(a - b);
    const ratio = ratios.has(r),
      difference = differences.has(d);
    if (ratio && difference && p.eitherDotColor === false) return null;
    if (ratio && (!difference || black)) return r === 2 ? { kind, value: 2 } : { kind: "ratio", value: r };
    if (difference) return d === 1 ? { kind, value: 1 } : { kind: "difference", value: d };
  }
  const table = Array.from({ length: p.n }, (_, i) =>
    Array.from({ length: p.n }, (_, j) => mark(i + 1, j + 1)),
  );
  return table;
}

export function completeMarkers(p: Puzzle, request: MarkerRequest): MarkerPlans {
  const { kind, protect, black, deeper } = request;
  if (!canComplete(p, kind)) throw Error("Choose an unconditional negative marker rule on a digit grid.");
  const table = choices(p, kind, black);
  const n = p.n;
  const key = ([i, j]: number[]) => Math.min(i, j) * n * n + Math.max(i, j);
  const occupied = new Set(
    leaves(p.elements)
      .filter((e) => e.kind === kind || (kind === "dot" && (e.kind === "ratio" || e.kind === "difference")))
      .map((e) => key(e.cells)),
  );
  const pending = undecidedEdges(p, kind);
  const resolve = pending.length ? kind : undefined;
  const blank = resolve ? pending : edgesOf(n).filter((edge) => !occupied.has(key(edge)));
  // Keep all tests on existing marks, including a strict rule of the
  // opposite color. Only blank edges in this family can change.
  // Drafts already relax exactly the open edges. Confirmed blanks must
  // keep their negatives, even if relaxing them would rescue this grid.
  const base = new Engine(p).rules;
  const rules = resolve ? base.slice() : base.filter(
    (r) => !r.source || !matches(kind, r.source) || occupied.has(key(r.cells)),
  );
  if (table.some((row) => row.includes(null))) {
    const possible = binary(n, (a, b) => table[a - 1][b - 1] !== null);
    for (const [i, j] of blank) rules.push(possible(i, j));
  }
  const goals = protect ? (p.intentions ?? []) : [];
  // A private negative may become true when the proposed dots exempt
  // edges. Evaluate it against each proposal before deduplicating sets.
  const affected = goals.filter(
    (t) => t.constraint && leaves([t.constraint]).some((e) => matches(kind, e)),
  );
  rules.push(...intentionRules(p, goals.filter((goal) => !affected.includes(goal))));
  const engine = new Engine(p, rules);
  const budget = deeper ? 1000000 : 16000;
  const limit = deeper ? 2048 : 128;
  const result = engine.boundedSearch(limit, limit, budget);
  const samples = result?.samples ?? engine.boundedSearch(0, 1, budget)?.samples ?? [];
  const complete = !!result && !result.capped;
  if (!complete) samples.push(...engine.variedSamples(deeper ? 16 : 2));
  const unique = new Map<string, MarkerPlan>();
  let unchanged = false;
  for (const example of samples) {
    const additions: ElementSpec[] = [];
    for (const cells of blank) {
      const [i, j] = cells;
      const mark = table[example[i] - 1][example[j] - 1];
      if (mark) additions.push({ ...mark, cells });
    }
    if (affected.length) {
      const q = withMarkers(p, { additions, example, resolve });
      const board = Uint16Array.from(example, bit);
      if (!intentionRules(q, goals).every((rule) => rule.filter(board))) continue;
    }
    if (!additions.length && !resolve) {
      unchanged = true;
      continue;
    }
    const id = additions.map((e) => key(e.cells) + e.kind + e.value).join(",");
    if (!unique.has(id)) unique.set(id, resolve ? { additions, example, resolve } : { additions, example });
  }
  // Verify each displayed witness against the actual edited puzzle and
  // its joint goals. Public counts are computed separately on selection.
  const plans: MarkerPlan[] = [];
  for (const plan of [...unique.values()].sort((a, b) => a.additions.length - b.additions.length)) {
    const q = withMarkers(p, plan);
    // Larger sets cannot fit either. Never offer an edit that cannot be reloaded.
    if (q.elements.length > 2000) {
      if (!plans.length) throw Error("These sets would exceed the 2,000-clue document limit.");
      break;
    }
    validate(q);
    const test = new Engine(q);
    const board = Uint16Array.from(plan.example, bit);
    if (!test.propagate(board) || !intentionRules(q, goals).every((rule) => rule.filter(board))) continue;
    plans.push(plan);
    if (plans.length === 12) break;
  }
  return { plans, unchanged, complete: complete && unique.size === plans.length };
}
