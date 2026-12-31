import { edgesOf, type Edge } from "./chaos.js";
import { classifyEdit, measureEdit, type Outcome, type EditStatus } from "./edit-outcomes.js";
import type { Puzzle } from "./model.js";
import { nearestWalls, type RepairSearch } from "./wall-repairs.js";
import { hasWall, runLayout, toggleWall } from "./one-up.js";

export interface WallRequest {
  mode: "check" | "repair" | "pair";
  cap: number;
  protect: boolean;
  first?: Edge;
  prove?: boolean;
  nearby?: boolean;
  keep?: boolean;
}
export interface WallOption {
  cells: Edge;
  status: EditStatus;
  total?: Outcome["public"];
}
export interface WallReport {
  current: Outcome;
  repairs?: RepairSearch;
  options: WallOption[];
  done: number;
  total: number;
}

// Enumerate every toggle that can balance a layout. Each absent wall
// splits a run and each existing one combines two runs. Only three
// histogram entries change, even on a large grid.
export function balancingWalls(p: Puzzle) {
  const n = p.n;
  const { across, down, horizontal, vertical } = runLayout(n, p.oneUp!.walls);
  const gap = horizontal.map((v, i) => v - vertical[i]);
  const choices: Edge[] = [];
  function consider(a: number, b: number, left: number, right: number, sign: number) {
    gap[left] += sign;
    gap[right] += sign;
    gap[left + right] -= sign;
    if (gap.every((v) => v === 0)) choices.push([a, b]);
    gap[left] -= sign;
    gap[right] -= sign;
    gap[left + right] += sign;
  }
  for (const runs of [across, down]) {
    const horizontal = runs === across;
    const sign = horizontal ? 1 : -1;
    for (const [i, cells] of runs.entries()) {
      const len = cells.length;
      for (let j = 1; j < len; j++) consider(cells[j - 1], cells[j], j, len - j, sign);
      const end = cells[len - 1];
      if (horizontal ? end % n !== n - 1 : end < n * n - n) {
        const next = runs[i + 1];
        consider(end, next[0], len, next.length, -sign);
      }
    }
  }
  return choices;
}

function trials(p: Puzzle, req: WallRequest) {
  const choices: { first?: Edge; second: Edge }[] = [];
  if (req.mode === "check") return choices;
  if (req.mode === "repair") return balancingWalls(p)
    .filter((edge) => !req.keep || !hasWall(p.oneUp!.walls, edge))
    .map((second) => ({ second, first: undefined }));
  const id = ([a, b]: Edge) => a * p.n * p.n + b;
  const edges = edgesOf(p.n);
  if (req.first && !edges.some((e) => id(e) === id(req.first!)))
    throw Error("Choose a wall between neighboring cells.");
  for (const first of req.first ? [req.first] : edges) {
    const q = toggleWall(p, first);
    for (const second of balancingWalls(q)) {
      if (req.first ? id(second) !== id(first) : id(second) > id(first)) choices.push({ first, second });
    }
  }
  return choices;
}

export function surveyWalls(
  p: Puzzle,
  req: WallRequest,
  progress?: (report: WallReport) => void,
): WallReport {
  if (!p.oneUp) throw Error("Choose a One Up grid.");
  const { cap, protect, mode, first } = req;
  const all = mode === "pair" && !first;
  const check = measureEdit(p, cap, req.prove ? Infinity : 16000);
  const choices = trials(p, req);
  const report: WallReport = { current: check.outcome, options: [], done: 0, total: choices.length };
  const board = protect ? p : { ...p, intentions: undefined };
  const entries = new Map<number, WallOption>();
  const rank = { none: 0, conflict: 1, unknown: 2, multiple: 3, unique: 4 };
  // A starting point advertises the best proven result among its
  // partners. A unique completion outranks any number of looser ones.
  function record(cells: Edge, status: EditStatus, total: Outcome["public"]) {
    const id = cells[0] * p.n * p.n + cells[1];
    const old = entries.get(id);
    if (!old) {
      const row = { cells, status, total };
      entries.set(id, row);
      report.options.push(row);
    } else if (rank[status] > rank[old.status]) {
      old.status = status;
      old.total = total;
    }
  }
  if (choices.length) progress?.(report);
  for (const edit of choices) {
    const next = toggleWall(edit.first ? toggleWall(board, edit.first) : board, edit.second);
    const { outcome } = measureEdit(next, all ? 1 : cap, req.prove ? Infinity : all ? 1500 : 6000, false);
    const status = classifyEdit(outcome, !!board.intentions?.length);
    if (all) record(edit.first!, status, outcome.public);
    record(edit.second, status, outcome.public);
    if (++report.done % 16 === 0) progress?.(report);
  }
  if (
    mode === "repair" &&
    req.nearby &&
    (report.current.public?.count === 0 || (protect && report.current.joint?.count === 0)) &&
    !report.options.some((r) => r.status === "unique" || r.status === "multiple")
  ) {
    let nextUpdate = 0;
    report.repairs = nearestWalls(board, cap, !!req.keep, !!req.prove, (repairs) => {
      if (!progress || performance.now() < nextUpdate) return;
      nextUpdate = performance.now() + 64;
      progress({ ...report, repairs });
    });
  }
  return report;
}
