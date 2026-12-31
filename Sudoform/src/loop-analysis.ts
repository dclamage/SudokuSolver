import { classifyEdit, exact, tally, type EditStatus, type Outcome, type Tally } from "./edit-outcomes.js";
import { Engine } from "./engine.js";
import { intentionRule } from "./intentions.js";
import { blank, range, type Puzzle } from "./model.js";
import { balance, color, loopCounts, simpleLoop, simpleRoute } from "./simple-loop.js";

export function newLoop(n: number): Puzzle {
  const p = blank(n);
  p.title = "Simple Loop";
  p.houses = { rows: false, columns: false, regions: false };
  p.regions.fill(0);
  p.route = simpleRoute(n);
  return p;
}

export function toggleBlock(p: Puzzle, i: number): Puzzle {
  const cells = p.route!.cells.slice();
  if (!Number.isInteger(i) || i < 0 || i >= cells.length || cells[i] === 1)
    throw Error("Choose an open cell or a block.");
  cells[i] = cells[i] === 2 ? 0 : 2;
  return { ...p, route: { ...p.route!, cells } };
}

export interface LoopRequest {
  cap: number;
  protect: boolean;
  prove?: boolean;
  map?: "repair" | "pairs";
  first?: number;
}
export interface BlockOption {
  cell: number;
  status: EditStatus;
  total?: Tally;
}
export interface LoopReport {
  current: Outcome;
  examples: number[][];
  frequency: number[];
  options: BlockOption[];
  done: number;
  total: number;
}

function joint(p: Puzzle, cap: number, prove: boolean, example: boolean) {
  const engine = new Engine(p);
  const goals = p.intentions!.map((t) => intentionRule(p, t));
  return new Engine(p, [...goals, ...engine.rules]).boundedSearch(
    cap,
    example ? 1 : 0,
    prove ? Infinity : 6000,
  );
}

function examine(p: Puzzle, cap: number, prove: boolean): LoopReport {
  const edges = loopCounts(p, cap, "edges", 10);
  const answer =
    edges ??
    loopCounts(p, cap, "count", 10) ??
    new Engine(p).boundedSearch(cap, 10, prove ? Infinity : 12000);
  const current: Outcome = { public: tally(answer), answer: answer?.solution, masks: edges?.masks };
  let frequency = edges?.frequency ?? [];
  if (answer?.count && !edges && prove) {
    const result = new Engine(p).trueCandidates(cap);
    current.masks = result.masks;
    frequency = result.frequency ?? [];
  }
  if (p.intentions?.length) {
    if (answer?.count === 0) current.joint = exact(0);
    else {
      const witness = joint(p, cap, prove, true);
      current.joint = tally(witness);
      current.jointAnswer = witness?.solution;
    }
  }
  return { current, examples: answer?.samples ?? [], frequency, options: [], done: 0, total: 0 };
}

export function surveyBlocks(
  p: Puzzle,
  req: LoopRequest,
  progress?: (report: LoopReport) => void,
): LoopReport {
  if (!simpleLoop(p)) throw Error("Choose a Simple Loop grid.");
  const { cap, first, map, protect, prove = false } = req;
  if (!Number.isInteger(cap) || cap < 1 || cap > 1000) throw Error("Use a count limit from 1 to 1,000.");
  const cells = range(p.n * p.n).filter((i) => p.route!.cells[i] !== 1);
  if (first !== undefined && !cells.includes(first)) throw Error("Choose an open cell or a block.");
  const report = examine(p, cap, prove);
  if (!map) return report;
  const all = map === "pairs" && first === undefined;
  const starts = all ? cells : [map === "pairs" ? first : undefined];
  const byCell = new Map<number, BlockOption>();
  const rank = { none: 0, conflict: 1, unknown: 2, multiple: 3, unique: 4 };
  function record(cell: number, status: EditStatus, total?: Tally) {
    const existing = byCell.get(cell);
    if (!existing) {
      const row = { cell, status, total };
      report.options.push(row);
      byCell.set(cell, row);
    } else if (rank[status] > rank[existing.status]) {
      existing.status = status;
      existing.total = total;
    }
  }
  const limit = all ? 1 : cap;
  let last = performance.now();
  for (const a of starts) {
    const draft = a === undefined ? p : toggleBlock(p, a);
    const diff = balance(draft);
    // Adding two blocks requires opposite colors on a balanced grid.
    // Moving a block requires the same color. Test the actual deltas.
    const options = cells.filter(
      (i) => i !== a && (!all || i > a!) && diff === color(i, p.n) * (draft.route!.cells[i] === 2 ? -1 : 1),
    );
    if (!options.length) continue;
    if (all) report.total = starts.length;
    else report.total = options.length;
    if (!report.done) progress?.(report);
    const fast = loopCounts(draft, limit, "edits", 0);
    for (const i of options) {
      const value = fast?.edits[i];
      const q =
        value === undefined || (protect && p.intentions?.length && value) ? toggleBlock(draft, i) : undefined;
      const total =
        value !== undefined
          ? { count: Math.min(limit, value), capped: value > limit }
          : tally(
              loopCounts(q!, limit, "count", 0, all ? 15000 : 100000) ??
                new Engine(q!).boundedSearch(limit, 0, prove ? Infinity : all ? 1000 : 6000),
            );
      let status = classifyEdit({ public: total }, false);
      if (protect && q?.intentions?.length && total?.count) {
        const fit = joint(q, 1, prove, false);
        status = classifyEdit({ public: total, joint: tally(fit) }, true);
      }
      if (all) record(a!, status, total);
      record(i, status, total);
      if (!all) report.done++;
      if (performance.now() - last > 70) {
        progress?.(report);
        last = performance.now();
      }
    }
    if (all) report.done++;
  }
  report.done = report.total;
  return report;
}
