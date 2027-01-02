import { sharesParameters } from "./link-parameters.js";
import { tapaBase, tapaRule } from "./tapa.js";
import { type Puzzle, leaves, coversNegative } from "./model.js";
import { Engine } from "./engine.js";
import { afterExterior, routeOffset, stepVariables } from "./route.js";
import { normalizeRegions } from "./region-plan.js";
import { regionRule } from "./region-analysis.js";
import { FillSearch, type FillTest } from "./fill-search.js";
import { intentionRule, fillTest } from "./intentions.js";
import { clueGoal } from "./intention-model.js";
import { type Rule, bit } from "./rules.js";
import { removals, without, type Removal } from "./removals.js";

export interface AuditRow {
  item: Removal;
  verdict: "same" | "needed" | "changed" | "unresolved";
  witness: number[];
}
export interface Audit {
  answer: number[];
  rows: AuditRow[];
  total: number;
}

function key(p: Puzzle, a: number[]) {
  if (!p.chaos) return a.join();
  const off = afterExterior(p);
  return a
    .slice(0, off)
    .concat(normalizeRegions(a.slice(off)))
    .join();
}

// The answer is new if it fails the removed predicate. Marks with
// non-local effects use set comparison in both directions instead.
function violation(p: Puzzle, r: Removal): Rule | undefined {
  const { kind, index, cells } = r;
  function different(i: number, mask: number): Rule {
    return { cells: [i], filter: (b) => !!(b[i] &= ~mask) };
  }
  switch (kind) {
    case "given":
      return different(index, bit(p.givens[index]));
    case "center":
      return different(index, p.givenMarks!.center[index]);
    case "field": {
      const f = p.field!,
        v = f.clues[index];
      if (f.kind === "tapa" && v >= tapaBase)
        return tapaRule(p.n, index, v, f.digits ? p.n * p.n : 0, true, f.emptyWildcard);
      if (v > 2) return;
      return different(index + (f.digits ? p.n * p.n : 0), v);
    }
    case "route":
      if (p.route!.cover === "open" && p.route!.cells[index] === 2) return;
      return different(index + routeOffset(p), p.route!.cells[index]);
    case "joins":
    case "borders":
      return regionRule(p, { a: cells[0], b: cells[1], same: kind === "borders" });
    case "walls":
    case "links":
    case "blocked":
      if (kind === "walls" && p.route!.diagonal) return;
      return different(stepVariables(p, cells)[0], kind === "links" ? 1 : 2);
    case "element": {
      const e = p.elements[index];
      // Removing a shared clue can change hidden assignments without
      // changing any public answer. Compare projected grids directly.
      if (sharesParameters(e)) return;
      const rules = leaves(p.elements);
      if (
        leaves([e]).some(
          (m) =>
            m.kind === "min" || m.kind === "max" || rules.some((other) => coversNegative(p, other.kind, m)),
        )
      )
        return;
      if (p.chaos && ["dot", "entropy", "zipper"].includes(e.kind)) return;
      return intentionRule(p, clueGoal(e), true);
    }
  }
}

// Public Fillomino clues only narrow the solution space. Search the
// relaxed puzzle for an answer that violates the removed clue or goal.
function fillViolation(p: Puzzle, item: Removal): FillTest {
  const { kind, index, cells } = item;
  if (kind === "joins" || kind === "borders")
    return { anchor: cells[0], cells: [cells[1]], lo: 1, hi: 1, negate: kind === "joins" };
  if (kind === "given") return { cells: [index], sizes: [p.givens[index]], lo: 0, hi: 0 };
  if (kind === "center")
    return fillTest({
      cells: [index],
      mask: p.givenMarks!.center[index],
      largeSizes: p.givenMarks!.largeSizes?.center[index],
      mode: "none",
      count: 0,
      layer: "digits",
    });
  throw Error("Choose a Fillomino size or region clue.");
}

export function review(
  p: Puzzle,
  target = -1,
  area: number[] = [],
  progress?: (a: Audit) => void,
  budget = 25000,
): Audit {
  const base = p.fill ? new FillSearch(p) : new Engine(p);
  const answer = base instanceof Engine ? base.firstAnswer() : base.search(0, 1).solution;
  if (!answer.length)
    throw Error("The public puzzle has no answer. Resolve the contradiction before removing clues.");
  const goal = p.intentions?.[target];
  const counter = (q: Puzzle, e: Engine | FillSearch) =>
    e instanceof Engine
      ? new Engine(q, [...e.rules, intentionRule(q, goal!, true)]).boundedSearch(0, 1, budget)
      : new FillSearch(q, [fillTest(goal!, true)]).boundedSearch(0, 1, budget);
  if (goal) {
    const test = counter(p, base);
    if (!test) throw Error("Could not finish proving the original intention.");
    if (test.solution.length) throw Error("This intention is not forced yet. Try Find clues first.");
  }
  const items = removals(p).filter((r) => !area.length || r.cells.some((i) => area.includes(i)));
  const result: Audit = { answer, rows: [], total: items.length };
  const enumerate = (e: Engine | FillSearch) => e.boundedSearch(512, 512, budget);
  let original: ReturnType<typeof enumerate>;
  let last = performance.now();
  for (const item of items) {
    const row: AuditRow = { item, verdict: "unresolved", witness: [] };
    const q = without(p, item);
    if (p.fill) {
      const no = goal ? fillTest(goal, true) : fillViolation(p, item);
      const test = new FillSearch(q, [no]).boundedSearch(0, 1, budget);
      if (test) {
        row.witness = test.solution;
        row.verdict = row.witness.length ? "needed" : "same";
      }
    } else {
      const e = new Engine(q);
      const no = violation(p, item);
      if (goal) {
        // A changed all-given or neighboring extremum can remove answers.
        // In particular, an impossible puzzle cannot force a goal.
        const valid = no ? true : e.boundedSearch(0, 1, budget);
        if (valid === true || valid?.solution.length) {
          const c = counter(q, e);
          if (c) {
            row.witness = c.solution;
            row.verdict = row.witness.length ? "needed" : "same";
          }
        } else if (valid) row.verdict = "changed";
      } else if (no) {
        const c = new Engine(q, [...e.rules, no]).boundedSearch(0, 1, budget);
        if (c) {
          row.witness = c.solution;
          row.verdict = row.witness.length ? "needed" : "same";
        }
      } else {
        original ??= enumerate(base);
        const trial = enumerate(e);
        if (original && trial && !original.capped && !trial.capped) {
          const keys = new Set(original.samples.map((a) => key(p, a)));
          row.witness = trial.samples.find((a) => !keys.has(key(q, a))) ?? [];
          row.verdict = row.witness.length ? "needed" : keys.size !== trial.count ? "changed" : "same";
        }
      }
    }
    result.rows.push(row);
    if (progress && performance.now() - last >= 150) {
      progress(result);
      last = performance.now();
    }
  }
  const order = { same: 0, needed: 1, changed: 2, unresolved: 3 };
  result.rows.sort((a, b) => order[a.verdict] - order[b.verdict]);
  return result;
}
