import type { Edge } from "./chaos.js";
import { type Tally, measureEdit } from "./edit-outcomes.js";
import { Engine } from "./engine.js";
import { intentionRules } from "./intentions.js";
import { matching } from "./matching.js";
import { type Puzzle, range } from "./model.js";
import { hasWall, runLayout, toggleWall } from "./one-up.js";
import { digit, low, size, type Board } from "./rules.js";

export interface WallRepair {
  changes: Edge[];
  total: Tally;
  answer: number[];
}

export interface RepairSearch {
  distance: number;
  checked: number;
  incomplete: boolean;
  layouts: WallRepair[];
}

// The digits need a fresh start. Even a forced value in the original
// draft may cease to be possible when one of its runs is split.
function freeDigits(p: Puzzle) {
  const q = { ...p, oneUp: undefined };
  const base = new Engine(q);
  const goals = q.intentions?.length ? intentionRules(q) : undefined;
  const trial = goals?.length ? new Engine(q, [...goals, ...base.rules]) : base;
  const b = trial.root.slice();
  if (trial.propagate(b)) return b;
}

// For each starting cell, mark every end that admits a permutation
// of 1 through the length, respecting givens and other fixed clues.
function possibleRuns(cells: number[], b: Board) {
  const n = cells.length;
  const ends = new Uint16Array(n),
    local = new Uint16Array(n);
  for (let length = 1; length <= n; length++) {
    const match = matching(range(length));
    for (let start = 0; start <= n - length; start++) {
      for (let j = 0; j < length; j++) local[j] = b[cells[start + j]] & ((1 << length) - 1);
      if (match.filter(local)) ends[start] |= 1 << (start + length - 1);
    }
  }
  return ends;
}

function lineOptions(p: Puzzle, b: Board, step: number, index: number, keep: boolean) {
  const n = p.n,
    end = 1 << (n - 1);
  const cells = range(n).map((j) => (step === 1 ? index * n : index) + j * step);
  const ends = possibleRuns(cells, b);
  let original = 0;
  for (let j = 0; j < n - 1; j++) if (hasWall(p.oneUp!.walls, [cells[j], cells[j + 1]])) original |= 1 << j;
  const options = range(n).map(() => [] as number[]);
  next: for (let mask = 0; mask < end; mask++) {
    if (keep && original & ~mask) continue;
    let start = 0;
    for (let m = mask | end; m; m &= m - 1) {
      const last = low(m);
      if (!(last & ends[start])) continue next;
      start = digit(last);
    }
    const changed = mask ^ original;
    options[size[changed]].push(changed);
  }
  const min = options.findIndex((a) => a.length > 0);
  return { cells, step, original, options, min };
}

export function applyRepair(p: Puzzle, changes: Edge[]) {
  return changes.reduce(toggleWall, p);
}

// Search in increasing edit distance. Each line can change at most once
// per path and owns its edges, so no two paths test the same layout.
export function nearestWalls(
  p: Puzzle,
  cap: number,
  keep: boolean,
  prove: boolean,
  progress?: (search: RepairSearch) => void,
): RepairSearch {
  const n = p.n;
  const result: RepairSearch = { distance: 0, checked: 0, incomplete: false, layouts: [] };
  const b = freeDigits(p);
  if (!b) return result;
  const { across, down, horizontal, vertical } = runLayout(n, p.oneUp!.walls);
  // With the existing walls pinned, no segment can grow. Its current
  // length therefore limits the digits in every possible refinement.
  if (keep) for (const run of [...across, ...down]) for (const i of run) b[i] &= (1 << run.length) - 1;
  const lines = [1, n].flatMap((step) => range(n).map((j) => lineOptions(p, b, step, j, keep)));
  if (lines.some((line) => line.min < 0)) return result;
  // Set the shorter edit list first. As soon as one direction is
  // complete, each line in the other direction spends an exact inventory
  // of remaining run lengths.
  const firstStep = across.length >= down.length ? 1 : n;
  lines.sort(
    (a, b) =>
      Number(a.step !== firstStep) - Number(b.step !== firstStep) ||
      b.min - a.min ||
      size[a.original] - size[b.original],
  );
  const needed = new Uint16Array(lines.length + 1);
  for (let j = lines.length - 1; j >= 0; j--) needed[j] = needed[j + 1] + lines[j].min;
  const gap = Int16Array.from(horizontal, (v, i) => v - vertical[i]);
  const leftRuns = new Int16Array(n + 1);
  function adjust(mask: number, sign: number, counts = gap) {
    let start = 0;
    for (let m = mask | (1 << (n - 1)); m; m &= m - 1) {
      const end = digit(low(m));
      counts[end - start] += sign;
      start = end;
    }
  }
  const selected = new Uint16Array(lines.length);
  let nodes = 0,
    stop = false;
  function check() {
    const changes: Edge[] = [];
    for (let h = 0; h < lines.length; h++) {
      const { cells, step } = lines[h];
      for (let m = selected[h]; m; m &= m - 1) {
        const i = cells[digit(low(m)) - 1];
        changes.push([i, i + step]);
      }
    }
    const q = applyRepair(p, changes);
    const { outcome } = measureEdit(q, cap, prove ? Infinity : 16000);
    const total = outcome.public;
    const intended = !!q.intentions?.length;
    if (!total || (intended && !outcome.joint)) {
      result.incomplete = true;
    } else if (total.count && (!intended || outcome.joint!.count)) {
      result.layouts.push({ changes, total, answer: (intended ? outcome.jointAnswer : outcome.answer)! });
      if (result.layouts.length === 4) stop = true;
    }
    result.checked++;
    if (result.checked % 32 === 0) progress?.(result);
    if (!prove && result.checked >= 384) {
      stop = true;
      if (!result.layouts.length) result.incomplete = true;
    }
  }
  function visit(i: number, left: number) {
    // Splitting or joining a run changes at most three histogram
    // entries by one each. Equal histograms are necessary in both axes.
    let deficit = 0;
    for (let length = 1; length <= n; length++) deficit += Math.abs(gap[length]);
    if (deficit > 3 * left || left < needed[i]) return;
    if (!left) {
      check();
      return;
    }
    if (i === lines.length) return;
    const { step, options, original, min } = lines[i];
    const sign = step === 1 ? 1 : -1;
    let max = Math.min(n - 1, left - needed[i + 1]);
    if (keep && i < n) {
      // Every edit adds one run. The final number of runs on each
      // axis is fixed by the target edit distance.
      const target = (across.length + down.length + result.distance) / 2;
      const remaining = target - Math.max(across.length, down.length) - (result.distance - left);
      if (remaining < needed[i] - needed[n]) return;
      max = Math.min(max, remaining);
    }
    for (let cost = min; cost <= max; cost++) {
      for (const change of options[cost]) {
        if (!prove && ++nodes > 500000) {
          stop = true;
          if (!result.layouts.length) result.incomplete = true;
          return;
        }
        selected[i] = change;
        if (change) {
          adjust(original, -sign);
          adjust(original ^ change, sign);
        }
        const mask = original ^ change;
        adjust(mask, i < n ? 1 : -1, leftRuns);
        let fits = true;
        if (i >= n) for (let k = 1; k <= n; k++) if (leftRuns[k] < 0) fits = false;
        if (fits) visit(i + 1, left - cost);
        adjust(mask, i < n ? -1 : 1, leftRuns);
        if (change) {
          adjust(original ^ change, -sign);
          adjust(original, sign);
        }
        selected[i] = 0;
        if (stop) return;
      }
    }
  }
  // Equal counts of horizontal and vertical runs require an even
  // total number of walls. Skip all distances of the wrong parity.
  const count = p.oneUp!.walls.length;
  const limit = 2 * n * (n - 1) - (keep ? count : 0);
  let first = needed[0];
  if ((count + first) % 2) first++;
  for (let d = first; d <= limit && !stop; d += 2) {
    result.distance = d;
    progress?.(result);
    visit(0, d);
    if (result.layouts.length) break;
  }
  result.layouts.sort(
    (a, b) => a.total.count - b.total.count || Number(a.total.capped) - Number(b.total.capped),
  );
  return result;
}
