import {
  classifyEdit,
  measureEdit,
  turnover,
  type Outcome,
  type EditStatus,
  type Tally,
  type Turnover,
} from "./edit-outcomes.js";
import { enabled, range, validate, type Puzzle } from "./model.js";
import { starCounts, type StarChange } from "./star-counts.js";

export interface StarRequest {
  region?: number;
  anchor?: number;
  connected: boolean;
  protect: boolean;
  cap: number;
  prove?: boolean;
}

export interface StarOption extends StarChange {
  status: EditStatus;
  total?: Tally;
  joint?: Tally;
  turnover?: Turnover;
}

export interface StarReport {
  current: Outcome;
  options: StarOption[];
  done: number;
  total: number;
}

export function starBorders(p: Puzzle) {
  return p.field?.kind === "stars" && p.field.regions && !p.chaos;
}

export function changeRegion(p: Puzzle, change: StarChange): Puzzle {
  const { cell, region, swap } = change,
    regions = p.regions.slice();
  if (swap !== undefined) regions[swap] = regions[cell];
  regions[cell] = region;
  return { ...p, regions };
}

function neighbors(n: number, i: number) {
  const result = [];
  if (i >= n) result.push(i - n);
  if (i % n) result.push(i - 1);
  if (i % n < n - 1) result.push(i + 1);
  if (i < n * (n - 1)) result.push(i + n);
  return result;
}

export function starChanges(p: Puzzle, req: StarRequest) {
  if (!starBorders(p)) throw Error("Choose Star Battle with fixed region counts.");
  const { n, regions } = p,
    { anchor, region, connected } = req;
  const all = range(n * n);
  if (anchor === undefined && region === undefined) return [];
  if (anchor !== undefined && (!all.includes(anchor) || region !== undefined))
    throw Error("Choose a cell to swap.");
  if (region !== undefined) {
    if (enabled(p).regions) throw Error("Swap cells to preserve the size of each Sudoku region.");
    if (!Number.isInteger(region) || region < 0 || region >= n) throw Error("Choose a region to grow.");
  }
  const adj = all.map((i) => neighbors(n, i));
  const edits: StarChange[] = [];
  function shape(labels: number[], id: number) {
    const first = labels.indexOf(id);
    if (first < 0) return false;
    if (!connected) return true;
    const seen = new Set([first]);
    for (const i of seen) for (const j of adj[i]) if (labels[j] === id) seen.add(j);
    return labels.every((v, i) => v !== id || seen.has(i));
  }
  for (const i of all) {
    const change: StarChange =
      anchor === undefined ? { cell: i, region: region! } : { cell: anchor, swap: i, region: regions[i] };
    const source = regions[change.cell],
      target = change.region;
    if (source === target) continue;
    if (connected && anchor === undefined && !adj[i].some((j) => regions[j] === target)) continue;
    const next = changeRegion(p, change);
    if (!shape(next.regions, source) || !shape(next.regions, target)) continue;
    // In a hybrid, a digit clue can depend on the region geometry too.
    if (p.field!.digits) {
      try {
        validate(next);
      } catch {
        continue;
      }
    }
    edits.push(change);
  }
  return edits;
}

export function surveyStarRegions(
  p: Puzzle,
  req: StarRequest,
  progress?: (r: StarReport) => void,
): StarReport {
  const { cap, protect, prove } = req;
  if (!Number.isInteger(cap) || cap < 1 || cap > 1000) throw Error("Use a count limit from 1 to 1,000.");
  const changes = starChanges(p, req);
  const fast = starCounts(p, cap, changes, true);
  const report: StarReport = { current: {}, options: [], done: 0, total: changes.length };
  const tally = (n: number) => ({ count: Math.min(cap, n), capped: n > cap });
  const check = !!p.intentions?.length;
  if (fast) {
    report.current = {
      public: tally(fast.count),
      answer: fast.examples[0],
      masks: fast.masks,
      joint: check ? tally(fast.joint) : undefined,
      jointAnswer: fast.jointAnswer,
    };
    for (let j = 0; j < changes.length; j++) {
      const { kept, lost, gained, joint } = fast.edits[j];
      const total = tally(kept + gained),
        compatible = check ? tally(joint) : undefined;
      report.options.push({
        ...changes[j],
        total,
        joint: compatible,
        status: classifyEdit({ public: total, joint: compatible }, protect && check),
        turnover: { kept: tally(kept), lost: tally(lost), gained: tally(gained) },
      });
    }
    report.done = changes.length;
    return report;
  }
  // Region-sensitive clues in a hybrid can change even when the cell is
  // empty. Rebuild both sets of rules and compare only complete answers.
  const base = measureEdit(p, cap, prove ? Infinity : 16000);
  report.current = base.outcome;
  if (changes.length) progress?.(report);
  let last = performance.now();
  for (const change of changes) {
    const next = measureEdit(changeRegion(p, change), cap, prove ? Infinity : 6000);
    report.options.push({
      ...change,
      total: next.outcome.public,
      joint: next.outcome.joint,
      status: classifyEdit(next.outcome, protect && check),
      turnover: turnover(base, next),
    });
    report.done++;
    if (performance.now() - last > 60) {
      progress?.(report);
      last = performance.now();
    }
  }
  return report;
}
