import { Engine, type Search } from "./engine.js";
import { intentionRule } from "./intentions.js";
import type { Puzzle } from "./model.js";
import { bit } from "./rules.js";

export type Tally = Pick<Search, "count" | "capped">;
export interface Outcome {
  public?: Tally;
  joint?: Tally;
  answer?: number[];
  jointAnswer?: number[];
  masks?: number[];
}
export interface Turnover {
  kept?: Tally;
  gained?: Tally;
  lost?: Tally;
}

export const exact = (count: number): Tally => ({ count, capped: false });
export const tally = (s: Search | undefined): Tally | undefined => s && { count: s.count, capped: s.capped };

// Retain the answers only in the worker, and only for a detailed preview.
// An exhausted budget is distinct from a proof that no answer exists.
export function measureEdit(p: Puzzle, cap: number, budget: number, preview = true, jointSamples = 1) {
  if (!Number.isInteger(cap) || cap < 1 || cap > 1000) throw Error("Use a count limit from 1 to 1,000.");
  const base = new Engine(p);
  const search = base.boundedSearch(cap, preview ? cap : 0, budget);
  const outcome: Outcome = { public: tally(search) };
  if (search && preview) {
    outcome.answer = search.solution;
    if (search.count && !search.capped) {
      const masks = new Array<number>(search.solution.length).fill(0);
      for (const answer of search.samples) for (let i = 0; i < masks.length; i++) masks[i] |= bit(answer[i]);
      outcome.masks = masks;
    }
  }
  let joint: Search | undefined;
  if (p.intentions?.length) {
    if (search?.count === 0) outcome.joint = exact(0);
    else {
      const goals = p.intentions.map((t) => intentionRule(p, t));
      joint = new Engine(p, [...goals, ...base.rules]).boundedSearch(cap, preview ? jointSamples : 0, budget);
      outcome.joint = tally(joint);
      if (joint && preview) outcome.jointAnswer = joint.solution;
    }
  }
  return { p, base, outcome, search, joint };
}

export type Trial = ReturnType<typeof measureEdit>;

// Only compare identical answer coordinates. A different public count
// alone says nothing about how many answers the two puzzles share.
export function turnover(a: Trial, b: Trial): Turnover | undefined {
  const before = a.search,
    after = b.search;
  if (!before?.count || !after?.count) {
    if (before?.count === 0 || after?.count === 0)
      return { kept: exact(0), lost: tally(before), gained: tally(after) };
    return;
  }
  if (
    before.samples.length !== before.count ||
    after.samples.length !== after.count ||
    before.capped ||
    after.capped
  )
    return;
  const keys = new Set(before.samples.map(String));
  let shared = 0;
  for (const grid of after.samples) if (keys.has(String(grid))) shared++;
  return { kept: exact(shared), lost: exact(before.count - shared), gained: exact(after.count - shared) };
}

export type EditStatus = "none" | "unique" | "multiple" | "conflict" | "unknown";

// Classify uniqueness using public clues even if private goals select a
// single preferred witness. A failed goal is a separate, optional filter.
export function classifyEdit({ public: total, joint }: Outcome, protect: boolean): EditStatus {
  if (!total) return "unknown";
  if (!total.count) return "none";
  if (protect && !joint) return "unknown";
  if (protect && joint?.count === 0) return "conflict";
  return total.capped || total.count > 1 ? "multiple" : "unique";
}
