import { validBudget, limits, type MarkerBudget } from "./marker-target.js";
import { markerExamples } from "./marker-examples.js";
import { countDesigns, pickDesign, restrictRow, rowFor, type DesignRow } from "./marker-designs.js";
import { groupedProblem } from "./answer-groups.js";
import type { Edge } from "./chaos.js";
import { brushes, paintMarkers, type Decision } from "./draft-markers.js";
import { exact, tally, type Tally } from "./edit-outcomes.js";
import { Engine, type Search } from "./engine.js";
import { intentionRule } from "./intentions.js";
import { leaves, type Puzzle } from "./model.js";
import { edgeKey } from "./recipe.js";
import { bit, digit, low, size, type Rule } from "./rules.js";
import { markerFamily, negativeFamily, undecidedEdges } from "./undecided.js";

export interface BudgetResult {
  placed: number;
  totals?: number[];
  exhaustive?: boolean;
  answers?: Tally;
  designs?: Tally;
  observed?: number[][];
  reason?: string;
}
export interface MarkerOption {
  id: string;
  masks: Uint16Array;
}
interface Completion {
  budget: BudgetResult;
  counts?: number[][];
  forced: Decision[];
  proposal?: Decision[];
  answer?: number[];
}

// One bit for a confirmed blank and one per positive brush. All colors
// count as one marked edge. The same 1–2 pair can admit two designs.
function markerRule([i, j]: Edge, choice: number, options: MarkerOption[]): Rule {
  return {
    cells: [i, j, choice],
    filter(b) {
      let left = 0,
        right = 0,
        marks = 0;
      for (let mask = b[choice]; mask; mask &= mask - 1) {
        const m = low(mask),
          allowed = options[digit(m) - 1].masks;
        for (let a = b[i]; a; a &= a - 1) {
          const d = low(a),
            found = allowed[digit(d)] & b[j];
          if (found) {
            left |= d;
            right |= found;
            marks |= m;
          }
        }
      }
      if (!marks) return false;
      b[i] = left;
      b[j] = right;
      b[choice] = marks;
      return true;
    },
  };
}

// A lower and upper bound are exact for independent binary costs.
// The marker rules still have to agree on all shared digits.
function quota(cells: number[], min: number, max: number): Rule {
  return {
    cells,
    filter(b) {
      let certain = 0,
        possible = 0;
      for (let k = 0; k < cells.length; k++) {
        const mask = b[cells[k]];
        if (!(mask & 1)) certain++;
        if (mask & ~1) possible++;
      }
      if (certain > max || possible < min) return false;
      if (certain === max && certain < possible) {
        for (let k = 0; k < cells.length; k++) if (b[cells[k]] & 1) b[cells[k]] = 1;
      } else if (possible === min && certain < possible) {
        for (let k = 0; k < cells.length; k++) if (b[cells[k]] & ~1) b[cells[k]] &= ~1;
      }
      return true;
    },
  };
}

function compileBudget(
  p: Puzzle,
  family: string,
  budget: MarkerBudget,
  base: Engine,
  options: MarkerOption[][],
) {
  const open = undecidedEdges(p, family);
  const { min, max } = limits(p, family, budget);
  const all = (1 << options[0].length) - 1;
  const problem = groupedProblem(
    [
      { id: "answer", role: "answer", domains: base.root },
      { id: "design", role: "choice", domains: new Uint16Array(open.length).fill(all) },
    ],
    (slot) => {
      const choices = open.map((_, i) => slot("design", i));
      return [
        ...base.rules,
        quota(choices, min, max),
        ...open.map((e, i) => markerRule(e, choices[i], options[i])),
      ];
    },
  );
  return problem;
}

// Retain a lower bound when a longer count exhausts its work budget.
// A cutoff without a witness is unknown, never a zero.
function bounded(engine: Engine, samples: number, work: number) {
  const first = engine.boundedSearch(1, Math.min(2, samples), Math.min(3000, work));
  if ((first && !first.capped) || (!first && work <= 3000)) return first;
  return engine.boundedSearch(512, samples, work) ?? first;
}

export function budgetIssue(p: Puzzle, family: string, budget: MarkerBudget) {
  if (!validBudget(budget)) return "Use a whole marker count.";
  if (
    p.chaos ||
    p.fill ||
    p.elements.some(
      (e) => e.group && leaves([e]).some((c) => markerFamily(c) === family || negativeFamily(c) === family),
    )
  )
    return "Check budgets with fixed regions and ungrouped markers.";
  if (brushes(p, family).length > 16) return "Budget analysis supports up to 15 marker types plus blank.";
}

// Pin one tool in the joint problem. Other question marks must still
// be finishable within the same budget.
export function budgetEdge(
  p: Puzzle,
  family: string,
  budget: MarkerBudget,
  cells: Edge,
  options: MarkerOption[][],
) {
  const k = undecidedEdges(p, family).findIndex((e) => edgeKey(...e) === edgeKey(...cells));
  if (k < 0 || budgetIssue(p, family, budget)) return [];
  const { min, max } = limits(p, family, budget);
  if (min > max) return options[k].map(() => exact(0));
  const engine = new Engine(compileBudget(p, family, budget, new Engine(p), options));
  const index = engine.root.length - options.length + k;
  return options[k].map((_, i) => {
    engine.root[index] = 1 << i;
    return tally(
      bounded(engine, 0, options.length > 48 ? Math.max(100, Math.floor(1800 / options[k].length)) : 3500),
    );
  });
}

export function finishBudget(
  p: Puzzle,
  family: string,
  budget: MarkerBudget,
  base: Engine,
  publicAnswers: Search | undefined,
  options: MarkerOption[][],
  protect: boolean,
): Completion {
  const open = undecidedEdges(p, family);
  const { placed, min, max } = limits(p, family, budget);
  const result: Completion = { budget: { placed }, forced: [] };
  const issue = budgetIssue(p, family, budget);
  if (issue) {
    result.budget.reason = issue;
    return result;
  }
  const impossible = () => {
    result.budget.answers = exact(0);
    result.budget.designs = exact(0);
    return result;
  };
  if (publicAnswers?.count === 0) return impossible();
  if (!open.length) {
    if (publicAnswers) result.budget.totals = [placed];
    result.budget.exhaustive = !!publicAnswers;
    if (min > max) return impossible();
    result.budget.answers = tally(publicAnswers);
    if (publicAnswers) result.budget.designs = exact(1);
    return result;
  }

  const totals = new Set<number>();
  let rows: DesignRow[] = [];
  function include(answer: number[]) {
    const row = rowFor(answer, open, options);
    if (!row) return;
    for (let k = row.minimum; k <= row.maximum; k++) totals.add(k + placed);
    if (restrictRow(row, min, max)) rows.push(row);
  }
  for (const s of publicAnswers?.samples ?? []) include(s);
  const exhaustive =
    !!publicAnswers && !publicAnswers.capped && publicAnswers.count === publicAnswers.samples.length;
  result.budget.totals = [...totals].sort((a, b) => a - b);
  result.budget.exhaustive = exhaustive;
  if (min > max || (exhaustive && !rows.length)) return impossible();
  let complete = exhaustive;
  const start = base.root.length;
  let problem: ReturnType<typeof compileBudget> | undefined;
  const model = () => (problem ??= compileBudget(p, family, budget, base, options));
  const possible = new Uint16Array(open.length);
  const lower = (n: number): Tally | undefined => (n ? { count: n - 1, capped: true } : undefined);
  if (!complete) {
    const answers = new Engine(model());
    const root = answers.root.slice();
    if (!answers.propagate(root)) return impossible();
    possible.set(root.subarray(start));
    if (!rows.length && publicAnswers?.samples.length) {
      markerExamples(p, family, base, open, options, publicAnswers.samples, min, max, include);
    }
    const search =
      rows.length && open.length > 48 ? undefined : bounded(answers, 512, open.length > 48 ? 2500 : 16000);
    if (search?.count === 0) return impossible();
    if (search && !search.capped) {
      complete = true;
      rows = [];
      for (const s of search.samples) include(s.slice(0, start));
    } else {
      if (search?.solution.length && !rows.length) include(search.solution.slice(0, start));
      result.budget.answers = lower(Math.max(rows.length, search ? search.count + 1 : 0));
    }
  }
  if (complete) result.budget.answers = exact(rows.length);
  const seen = countDesigns(rows, min, max);
  if (seen > 512) result.budget.designs = { count: 512, capped: true };
  else if (complete) result.budget.designs = exact(seen);
  else {
    const designs =
      seen && open.length > 48 && max > 0
        ? undefined
        : bounded(new Engine(model(), undefined, ["design"]), 1, open.length > 48 ? 2500 : 10000);
    if (designs?.count === 0) return impossible();
    result.budget.designs =
      designs && !designs.capped ? tally(designs) : lower(Math.max(seen, designs ? designs.count + 1 : 0));
    if (!rows.length && designs?.solution.length) {
      include(designs.solution.slice(0, start));
      result.budget.answers = lower(1);
    }
  }
  if (!rows.length) return result;
  if (complete) possible.fill(0);
  const counts = options.map((tools) => tools.map(() => 0));
  for (const { allowed } of rows)
    for (let i = 0; i < open.length; i++) {
      const mask = allowed[i];
      if (complete) possible[i] |= mask;
      for (let m = mask; m; m &= m - 1) counts[i][digit(low(m)) - 1]++;
    }
  if (complete) result.counts = counts;
  else result.budget.observed = counts;
  result.budget.totals = [...totals].sort((a, b) => a - b);
  // Only a complete enumeration or propagation on all possibilities can
  // prove a forced decision. A sampled answer proves only that it works.
  for (let i = 0; i < open.length; i++) {
    const m = possible[i];
    if (size[m] === 1) result.forced.push({ cells: open[i], brush: options[i][digit(m) - 1].id });
  }
  const goals = protect ? (p.intentions ?? []) : [];
  const goalRules = goals.map((t) => intentionRule(p, t));
  function propose(row: DesignRow) {
    const { answer } = row;
    const board = Uint16Array.from(answer, bit);
    if (goalRules.some((r) => !r.filter(board))) return false;
    const choices = pickDesign(row, min);
    const proposal = open.map((cells, i) => ({ cells, brush: options[i][choices[i]].id }));
    const q = paintMarkers(p, family, proposal);
    if (
      q.elements.length > 2000 ||
      !new Engine(q).propagate(board) ||
      !goals.every((t) => intentionRule(q, t).filter(board))
    )
      return false;
    result.proposal = proposal;
    result.answer = answer;
    return true;
  }
  if (!rows.some(propose) && !complete && goals.length) {
    const joint = new Engine(model(), [...model().filters, ...goalRules]).boundedSearch(0, 1, 6000);
    if (joint?.solution.length) {
      const row = rowFor(joint.solution.slice(0, start), open, options);
      if (row && restrictRow(row, min, max)) propose(row);
    }
  }
  return result;
}
