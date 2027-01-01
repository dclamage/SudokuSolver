import { Engine } from "./engine.js";
import { intentionRule } from "./intentions.js";
import { type Puzzle, validate } from "./model.js";
import { hasDigits } from "./route.js";
import { bit, distinct, circleMarkBounds, compileElement, type Rule } from "./rules.js";

export interface GrowRequest {
  cells: number[];
  index: number;
  cap: number;
  protect: boolean;
  counting?: boolean;
}

export interface RegionCount {
  count: number;
  exact: boolean;
}

export interface Growth {
  current: RegionCount;
  // For counting circles a selected cell tests removal. Other
  // regions only test additions. Unfinished cells have a lower
  // bound only, including zero when no witness has been found yet.
  trials: (RegionCount | null)[];
}

export function growRegion(p: Puzzle, request: GrowRequest, progress?: (r: Growth) => void): Growth {
  const { index, cells, cap, protect } = request;
  const n = p.n,
    length = n * n;
  const selected = new Set(cells);
  if (
    !hasDigits(p) ||
    p.fill ||
    !Number.isInteger(index) ||
    (index !== -1 && p.elements[index]?.kind !== (request.counting ? "counting" : "unique")) ||
    selected.size !== cells.length ||
    cells.length > (request.counting ? length : n) ||
    cells.some((i) => !Number.isInteger(i) || i < 0 || i >= length)
  )
    throw Error(
      request.counting ? "Choose circles on the digit grid." : "Choose a no-repeat region on the digit grid.",
    );
  if (!Number.isInteger(cap) || cap < 1 || cap > 10000) throw Error("Choose a count cap from 1 to 10,000.");

  // Removing even one old member can restore solutions. Generate a
  // fresh space for the edited group, then all additions only filter it.
  const q = index < 0 ? p : { ...p, elements: p.elements.filter((_, k) => k !== index) };
  validate(q);
  const original = new Engine(q);
  const rules = original.rules.slice();
  if (protect) for (const goal of q.intentions ?? []) rules.push(intentionRule(q, goal));
  if (request.counting) return countEdits(q, rules, request, progress);
  const test = (ids: number[]) => new Engine(q, [...rules, distinct(ids, n)]);
  const base =
    cells.length > 1 ? test(cells) : rules.length === original.rules.length ? original : new Engine(q, rules);
  // A complete house ensures every digit occurs. On an unrestricted
  // alphabet a single witness stands for n! answers. Fix the labels of
  // the proposed region in visit order to avoid proving contradictions
  // once per permutation. This also preserves every other extension.
  let copies = 1;
  if (base.permutableDigits === (1 << n) - 1) for (let j = 2; j <= n; j++) copies *= j;
  const symmetric = copies > cap;
  function anchor(engine: Engine, extra = -1) {
    if (!symmetric) return;
    for (let j = 0; j < cells.length; j++) engine.root[cells[j]] = bit(j + 1);
    if (extra >= 0) engine.root[extra] = bit(cells.length + 1);
  }
  anchor(base);
  const sample = symmetric
    ? base.sampleSpace(1, 32, 2048)
    : base.sampleSpace(Math.min(cap, 512), Math.max(128, Math.min(cap, 512)), 4096);
  const count = sample.samples.length * (symmetric ? copies : 1);
  const trials = Array.from({ length }, (_, i) =>
    selected.has(i) || cells.length >= n ? null : { count: 0, exact: sample.complete },
  );
  const current = { count: Math.min(cap, count), exact: sample.complete && count <= cap };
  const result = { current, trials };

  // One pass tests every extension against each answer. Counts are
  // independent per cell, even when the proposed regions overlap.
  for (const answer of sample.samples) {
    let used = 0;
    for (let j = 0; j < cells.length; j++) used |= bit(answer[cells[j]]);
    for (let i = 0; i < length; i++) {
      const t = trials[i];
      if (!t || used & bit(answer[i])) continue;
      if (symmetric) {
        t.count = cap;
        t.exact = false;
      } else if (t.count < cap) t.count++;
      else t.exact = false;
    }
  }
  if (sample.complete) return result;
  progress?.(result);
  const pending: number[] = [];
  if (current.count < cap) pending.push(-1);
  for (let i = 0; i < length; i++) if (trials[i] && trials[i]!.count < cap && cells.length) pending.push(i);
  // Clear cheap contradictions before retrying hard extensions. A setter
  // can keep drawing while the worker finishes the remaining proofs.
  let last = performance.now();
  for (const budget of [512, Infinity]) {
    let retry = 0;
    for (let j = 0; j < pending.length; j++) {
      const i = pending[j];
      const engine = i < 0 ? base : test([...cells, i]);
      anchor(engine, i);
      const found = engine.boundedSearch(symmetric ? 0 : cap, 0, budget);
      if (!found) pending[retry++] = i;
      else {
        const t = i < 0 ? current : trials[i]!;
        t.count = found.capped ? cap : found.count;
        t.exact = !found.capped;
        if (i < 0 && !t.count) {
          for (const v of trials) if (v) v.exact = true;
          return result;
        }
      }
      if (progress && performance.now() - last >= 35) {
        progress(result);
        last = performance.now();
      }
    }
    pending.length = retry;
    if (pending.length) progress?.(result);
  }
  if (!cells.length) for (const t of trials) if (t) Object.assign(t, current);
  return result;
}

// Changing one circle may restore solutions. Sample without the entire
// edited set, then check only the frequency of the toggled digit.
function countEdits(p: Puzzle, rules: Rule[], request: GrowRequest, progress?: (r: Growth) => void): Growth {
  const { cells, cap } = request;
  const length = p.n * p.n;
  const active = new Set(cells);
  const current: RegionCount = { count: 0, exact: false };
  const trials = Array.from({ length }, () => ({ count: 0, exact: false }));
  const result = { current, trials };
  function add(t: RegionCount) {
    if (t.count < cap) t.count++;
    else t.exact = false;
  }
  const original = new Engine(p, rules);
  if (!p.chaos) {
    const sample = original.sampleSpace(128, 512, 1500);
    current.exact = sample.complete;
    for (const t of trials) t.exact = sample.complete;
    const hits = new Uint16Array(p.n + 1);
    for (const answer of sample.samples) {
      hits.fill(0);
      for (const i of cells) hits[answer[i]]++;
      let wrong = 0;
      for (let d = 1; d <= p.n; d++) if (hits[d] && hits[d] !== d) wrong++;
      if (wrong > 1) continue;
      if (!wrong) add(current);
      for (let i = 0; i < length; i++) {
        const d = answer[i],
          was = hits[d];
        if (wrong && (!was || was === d)) continue;
        const next = was + (active.has(i) ? -1 : 1);
        if (!next || next === d) add(trials[i]);
      }
    }
    if (sample.complete) return result;
    progress?.(result);
  }
  const pending: number[] = [];
  for (let i = -1; i < length; i++) if ((i < 0 ? current : trials[i]).count < cap) pending.push(i);
  let last = performance.now();
  for (const budget of [512, Infinity]) {
    let retry = 0;
    for (const i of pending) {
      const ids = i < 0 ? cells : active.has(i) ? cells.filter((j) => j !== i) : [...cells, i];
      let test = original;
      if (ids.length) {
        const extra = compileElement(p, { kind: "counting", cells: ids }, true);
        test = new Engine(p, [...rules, ...extra, ...circleMarkBounds(p, extra)]);
      }
      const found = test.boundedSearch(cap, 0, budget);
      if (!found) pending[retry++] = i;
      else {
        const target = i < 0 ? current : trials[i];
        target.count = found.count;
        target.exact = !found.capped;
      }
      if (progress && (i < 0 || performance.now() - last > 35)) {
        progress(result);
        last = performance.now();
      }
    }
    pending.length = retry;
  }
  return result;
}
