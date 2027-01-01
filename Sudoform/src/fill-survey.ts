import { fillLabels } from "./fillomino.js";
import { fillTest, fillMatches } from "./intentions.js";
import { exact, tally, type Tally } from "./edit-outcomes.js";
import { FillSearch } from "./fill-search.js";
import { range, type Puzzle } from "./model.js";

export interface FillRequest {
  cap: number;
  cell?: number;
  brush?: number;
  prove?: boolean;
}
export interface FillOption {
  cell: number;
  size: number;
  total?: Tally;
  intended?: boolean;
}
export interface FillSurvey {
  current?: Tally;
  goals: boolean;
  options: FillOption[];
  size: number;
}

export function surveyFill(
  p: Puzzle,
  request: FillRequest,
  progress?: (report: FillSurvey) => void,
): FillSurvey {
  const { cap, cell, brush, prove } = request;
  if (!p.fill) throw Error("Choose a Fillomino puzzle.");
  if (!Number.isInteger(cap) || cap < 1 || cap > 10000) throw Error("Choose a cap from 1 to 10,000.");
  const m = p.givens.length;
  if (cell === undefined) {
    if (brush === undefined || !Number.isInteger(brush) || brush < 0 || brush > p.fill.max)
      throw Error("Choose a size or eraser to map.");
  } else if (brush !== undefined || !Number.isInteger(cell) || cell < 0 || cell >= m)
    throw Error("Select one cell to compare.");
  const choices: FillOption[] = [];
  if (cell !== undefined) {
    for (let size = 1; size <= p.fill.max; size++) choices.push({ cell, size });
    if (p.givens[cell]) choices.push({ cell, size: 0 });
  } else {
    for (let i = 0; i < m; i++) {
      if (!brush && !p.givens[i]) continue;
      choices.push({ cell: i, size: brush === p.givens[i] ? 0 : brush! });
    }
  }
  const samples = Math.min(cap + 1, Math.floor(500000 / m));
  const givens = p.givens.slice();
  const goals = (p.intentions ?? []).map((t) => fillTest(t));
  const budget = prove ? Infinity : Math.max(300, Math.min(8000, Math.floor(64000 / (choices.length || 1))));
  function trial(limit: number, keep: number, i?: number, v = 0, joint = false) {
    if (i !== undefined) givens[i] = v;
    const search = new FillSearch({ ...p, givens }, joint ? goals : []).boundedSearch(
      joint ? 0 : cap,
      keep,
      limit,
    );
    if (i !== undefined) givens[i] = p.givens[i];
    return search;
  }
  const current = trial(prove ? Infinity : 16000, samples);
  const report: FillSurvey = {
    current: tally(current),
    goals: !!goals.length,
    options: [],
    size: choices.length,
  };
  progress?.(report);

  // Comparing sizes in an occupied cell partitions the answers of the
  // puzzle with that clue removed. A swap cannot reuse the old answer set.
  const pool =
    cell !== undefined && p.givens[cell] ? trial(prove ? Infinity : 16000, samples, cell) : current;
  const complete = pool && !pool.capped && pool.samples.length === pool.count;
  const freq = range(cell === undefined ? m : p.fill.max + 1).map(() => 0);
  const intended = new Uint8Array(freq.length);
  for (const answer of pool?.samples ?? []) {
    let matches = false;
    if (goals.length) {
      const labels = fillLabels(p.n, answer);
      matches = goals.every((t) => fillMatches(t, answer, labels));
    }
    if (cell !== undefined) {
      const d = answer[cell];
      freq[d]++;
      if (matches) intended[0] = intended[d] = 1;
    } else
      for (let j = 0; j < m; j++)
        if (answer[j] === brush) {
          freq[j]++;
          if (matches) intended[j] = 1;
        }
  }
  let last = performance.now();
  for (const option of choices) {
    const { cell: i, size } = option;
    const old = p.givens[i];
    let total: Tally | undefined;
    if (cell !== undefined && !size) total = tally(pool);
    else if (size === old && current) total = report.current;
    else if (cell !== undefined || !old) {
      const k = freq[cell === undefined ? i : size];
      if (complete) total = exact(k);
      else if (k > cap) total = { count: cap, capped: true };
    }
    if (!total) total = tally(trial(budget, 0, i, size));
    let joint: boolean | undefined;
    if (goals.length) {
      if (total?.count === 0) joint = false;
      else if ((cell !== undefined || !old) && (intended[cell === undefined ? i : size] || complete))
        joint = !!intended[cell === undefined ? i : size];
      else joint = trial(budget, 0, i, size, true)?.capped;
    }
    report.options.push(goals.length ? { ...option, total, intended: joint } : { ...option, total });
    if (performance.now() - last > 60) {
      progress?.(report);
      last = performance.now();
    }
  }
  return report;
}
