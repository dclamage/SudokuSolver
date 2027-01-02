import type { Puzzle } from "./model.js";
import { hasDigits } from "./route.js";
import { Engine } from "./engine.js";
import { variable } from "./exterior.js";
import type { BypassOptions } from "./bypass.js";
import { type Move, type Position, startLogic, movesFor, applyMove } from "./logic.js";
import { combineHouseMoves } from "./color-logic.js";
import { type HintMatch, matchHints, suggestHint } from "./logical-hints.js";

export interface RehearsalRequest {
  position?: Position;
  options?: BypassOptions;
  fallback?: boolean;
  limit?: number;
}
export interface RehearsalStep {
  move: Move;
  hint?: number;
}
export interface Rehearsal {
  steps: RehearsalStep[];
  outcomes: {
    status: HintMatch["status"] | "used" | "covered";
    step?: number;
    firstReady?: number;
  }[];
  stop: "solved" | "gap" | "stalled" | "limit";
  gap?: Move;
}

// A witness can veto an inconsistent position. It never supplies any
// candidate, relationship or explanation to the logical finders.
export function checkPosition(p: Puzzle, s: Position, guided = false, engine?: Engine) {
  if (s.visible) {
    if (guided) throw Error("Guided hints are unavailable with fog.");
    return;
  }
  engine ??= new Engine(p);
  const domains = engine.root.slice();
  for (let i = 0; i < p.n * p.n; i++) domains[i] &= s.masks[i];
  for (const c of p.exterior?.cells ?? []) domains[variable(p, c.id)] &= s.masks[c.id];
  if (!engine.propagate(domains)) throw Error("This position has a contradiction.");
  if (guided) {
    const witness = engine.boundedSearch(0, 0, 12000, domains);
    if (!witness) throw Error("The consistency check is unfinished. No hint was shown.");
    if (!witness.capped) throw Error("Check the entries first. They cannot all be correct.");
  }
}

export function rehearseHints(
  p: Puzzle,
  request: RehearsalRequest = {},
  progress?: (steps: number) => void,
): Rehearsal {
  if (!hasDigits(p) || p.fill) throw Error("Use a digit puzzle for this walkthrough.");
  const { position, options, limit = 32, fallback = false } = request;
  if (!Number.isInteger(limit) || limit < 1 || limit > 256) throw Error("Choose a step limit from 1 to 256.");
  const start = startLogic(p);
  if (start.visible || position?.visible) throw Error("Guided hints are unavailable with fog.");
  const hints = p.hints ?? [];
  const steps: RehearsalStep[] = [];
  const outcomes: Rehearsal["outcomes"] = hints.map(() => ({ status: "waiting" }));
  const engine = new Engine(p);
  let s = position ?? start;
  for (;;) {
    checkPosition(p, s, true, engine);
    const finished = !s.values.includes(0);
    const moves =
      finished || steps.length === limit
        ? []
        : combineHouseMoves(movesFor(p, s, options?.chains, options?.grouping));
    const matches = matchHints(p.n, hints, s, moves);
    for (const [i, m] of matches.entries()) {
      const row = outcomes[i];
      if (row.status === "used" || row.status === "known" || row.status === "covered") continue;
      if (m.status === "known" && steps.length) {
        row.status = "covered";
        row.step = steps.length - 1;
      } else {
        if (m.status === "ready") row.firstReady ??= steps.length;
        if (m.status !== "waiting" || row.status !== "review") row.status = m.status;
      }
    }
    if (finished) return { steps, outcomes, stop: "solved" };
    if (steps.length === limit) return { steps, outcomes, stop: "limit" };
    const { hint, move } = suggestHint(matches, moves);
    if (!move) return { steps, outcomes, stop: "stalled" };
    if (!hint && !fallback) return { steps, outcomes, stop: "gap", gap: move };
    const i = hint ? matches.findIndex((m) => m.move === move && m.hint === hint) : undefined;
    if (i !== undefined) {
      outcomes[i].status = "used";
      outcomes[i].step = steps.length;
    }
    steps.push({ move, hint: i });
    s = applyMove(p, s, move);
    if (steps.length % 8 === 0) progress?.(steps.length);
  }
}

// Rematch by evidence when opening a rehearsed position. A grouped
// deduction may cite a different house than the one first in the list.
export function findRehearsedStep(moves: Move[], expected: Move) {
  const key = (m: Move) =>
    JSON.stringify([
      m.title,
      m.focus,
      m.house,
      m.reason,
      m.grouping,
      m.partitions,
      m.sides,
      m.place,
      m.remove,
      m.label,
      m.citation,
      m.chain,
    ]);
  const want = key(expected);
  for (const [index, m] of moves.entries()) {
    if (m.title !== expected.title) continue;
    const witness = m.justifications?.find((j) => j.house === expected.house);
    const move = witness ? { ...m, ...witness } : m;
    if (key(move) === want) return { move, index };
  }
}
