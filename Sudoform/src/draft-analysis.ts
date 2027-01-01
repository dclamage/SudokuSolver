import type { MarkerBudget } from "./marker-target.js";
import { budgetEdge, budgetIssue, finishBudget, type BudgetResult } from "./marker-budget.js";
import type { Edge } from "./chaos.js";
import { brushes, paintMarkers, type Decision } from "./draft-markers.js";
import { measureEdit, type Tally } from "./edit-outcomes.js";
import { Engine } from "./engine.js";
import { intentionRule } from "./intentions.js";
import { coversNegative, leaves, type Puzzle } from "./model.js";
import { eligible, isStamp, pairTable } from "./recipe.js";
import { bit, compileElement, digit, low, negativePair } from "./rules.js";
import { negativeFamily, undecidedEdges } from "./undecided.js";

export interface DraftReport {
  total?: Tally;
  budget?: BudgetResult;
  forced: Decision[];
  blocked: Edge[];
  proposal?: Decision[];
  answer?: number[];
  counts?: number[][];
  manual?: boolean;
}

// Resolve only a local, unconditional family. A dot defining a Chaos
// boundary, for example, can change more than its two endpoint digits.
function local(p: Puzzle, family: string) {
  if (p.chaos || p.fill) return false;
  return !p.elements.some((e) => e.group && leaves([e]).some((c) => negativeFamily(c) === family));
}

function options(p: Puzzle, family: string) {
  const n = p.n;
  const rules = p.elements.filter((e) => negativeFamily(e) === family);
  // Positive support comes from the same tables the solver uses.
  const tests = brushes(p, family).map(({ id, mark }) => {
    const pos =
      mark &&
      (isStamp(mark.recipe)
        ? [0, ...pairTable(mark.recipe, n)]
        : compileElement(p, { ...mark, cells: [0, 1] })[0].allowed!);
    const forbidden = rules.flatMap((e) => {
      if (isStamp(e.recipe))
        return mark ? [] : [{ area: e.recipe.area, masks: [0, ...pairTable(e.recipe, n)] }];
      if (mark && coversNegative(p, e.kind, mark)) return [];
      const masks = Array.from(negativePair(n, e)(0, 1).allowed!, (m) => ~m);
      return [{ area: "all" as const, masks }];
    });
    return { id, pos, forbidden };
  });
  return ([i, j]: Edge) =>
    tests.map(({ id, pos, forbidden }) => {
      const masks = new Uint16Array(n + 1).fill((1 << n) - 1);
      if (pos) masks.set(pos);
      for (const test of forbidden)
        if (eligible(test.area, p.regions, n, i, j)) for (let a = 1; a <= n; a++) masks[a] &= ~test.masks[a];
      return { id, masks };
    });
}

export function analyzeDraft(
  p: Puzzle,
  family: string,
  protect: boolean,
  budget?: MarkerBudget,
): DraftReport {
  const open = undecidedEdges(p, family);
  const report: DraftReport = { forced: [], blocked: [] };
  const withGoals = !budget && protect && !!p.intentions?.length;
  const { base, search, joint, outcome } = measureEdit(
    withGoals ? p : { ...p, intentions: undefined },
    512,
    12000,
    true,
    32,
  );
  report.total = outcome.public;
  if (budget) {
    const tables = budgetIssue(p, family, budget) ? [] : open.map(options(p, family));
    return { ...report, ...finishBudget(p, family, budget, base, search, tables, protect) };
  }
  if (!open.length || !search?.count) return report;
  if (!local(p, family)) return { ...report, manual: true };
  const choices = options(p, family);
  const tables = open.map(choices);
  const root = base.root.slice();
  if (search.capped) base.propagate(root);
  else report.counts = [];

  for (let k = 0; k < open.length; k++) {
    const cells = open[k],
      [i, j] = cells,
      tools = tables[k];
    // Every current answer must admit exactly the same single decision.
    // With partial enumeration, prove it on a superset of the digit pairs.
    // Never infer a forced mark from the witnesses seen so far.
    const pairs = new Uint16Array(p.n + 1);
    if (search.capped) {
      for (let m = root[i]; m; m &= m - 1) pairs[digit(low(m))] = root[j];
    } else {
      for (const s of search.samples) pairs[s[i]] |= bit(s[j]);
      report.counts!.push(
        tools.map(({ masks }) => {
          let count = 0;
          for (const s of search.samples) if (masks[s[i]] & bit(s[j])) count++;
          return count;
        }),
      );
    }
    const possible = tools.filter(({ masks }) => pairs.some((m, a) => m & masks[a]));
    if (!possible.length) report.blocked.push(cells);
    else if (possible.length === 1 && pairs.every((m, a) => !(m & ~possible[0].masks[a])))
      report.forced.push({ cells, brush: possible[0].id });
  }

  // Prefer blank whenever it is legal. A proposal is one consistent
  // choice across the grid, even if other choices retain the same answer.
  for (const answer of (withGoals ? joint : search)?.samples ?? []) {
    const proposal: Decision[] = [];
    for (let k = 0; k < open.length; k++) {
      const [i, j] = open[k];
      const choice = tables[k].find(({ masks }) => masks[answer[i]] & bit(answer[j]));
      if (!choice) break;
      proposal.push({ cells: open[k], brush: choice.id });
    }
    if (proposal.length !== open.length) continue;
    const q = paintMarkers(p, family, proposal);
    if (q.elements.length > 2000) break;
    const board = Uint16Array.from(answer, bit);
    if (!new Engine(q).propagate(board)) continue;
    if (withGoals && !p.intentions!.every((t) => intentionRule(q, t).filter(board))) continue;
    report.proposal = proposal;
    report.answer = answer;
    break;
  }
  return report;
}

// When the board has too many answers to enumerate, directly check
// the selected edge. A budget overrun leaves that choice unknown.
export function countDraftEdge(p: Puzzle, family: string, cells: Edge, budget?: MarkerBudget) {
  if (budget) {
    if (budgetIssue(p, family, budget)) return [];
    return budgetEdge(p, family, budget, cells, undecidedEdges(p, family).map(options(p, family)));
  }
  return brushes(p, family).map(({ id }) => {
    const q = paintMarkers(p, family, [{ cells, brush: id }]);
    return measureEdit({ ...q, intentions: undefined }, 512, 3000, false).outcome.public;
  });
}
