import { sharesParameters, parameterGroups } from "./link-parameters.js";
import { sharedChoice, sharedReadings } from "./shared-choices.js";
import { FillSearch, type FillTest } from "./fill-search.js";
import { fillLabels } from "./fillomino.js";

import { routeOffset, stepVariables } from "./route.js";
import { followsRegions } from "./chaos.js";
import { variable } from "./exterior.js";
import { normalizeRegions, regionOffset, unplaced } from "./region-plan.js";
import { type Puzzle, groups, range, type ElementSpec } from "./model.js";
import { type Rule, binary, bit, size, compileElement } from "./rules.js";
import { regionQuantity } from "./region-analysis.js";
import { Engine } from "./engine.js";

import type { Intention } from "./intention-model.js";
export type Verdict = "forced" | "open" | "impossible";
export interface IntentionCheck {
  possible: number[];
  publicAnswer: number[];
  readings?: string;
  tests: { verdict: Verdict; counterexample: number[]; readings?: string }[];
}

// A private clue tests its own relation. Its artwork and exemptions from
// negative rules never enter the public puzzle. A false target negates the
// whole conjunction, not every propagator of a multi-cell constraint.
export function constraintTest(p: Puzzle, e: ElementSpec, positive: boolean, privateClue = false): Rule {
  // Negating one directed pair is exactly the complement of its table.
  // Longer chains still need the negation of the entire conjunction.
  if (e.kind === "custom" && e.cells.length === 2) {
    const allowed = binary(p.n, (a, b) => !!(e.table![a - 1] & bit(b)) === positive);
    return allowed(e.cells[0], e.cells[1]);
  }
  if (privateClue && sharesParameters(e)) return jointConditions(p, [{ element: e, positive }])[0];
  const q = privateClue ? { ...p, elements: [...p.elements, e] } : p;
  const dynamic = !!p.chaos && followsRegions(e);
  let rules = dynamic ? [] : compileElement(q, e);
  const length = p.n * p.n;
  const cells = dynamic
    ? [...range(regionOffset(p)), ...range(length).map((i) => i + regionOffset(p))]
    : [...new Set(rules.flatMap((r) => r.cells))];
  const scratch = new Uint16Array(regionOffset(p));
  let last: Uint16Array | undefined;
  return {
    cells,
    filter(b) {
      if (dynamic) {
        const labels = b.subarray(regionOffset(p), regionOffset(p) + length);
        if (labels.includes(unplaced)) return true;
        if (!last || !last.every((x, i) => x === labels[i])) {
          last = labels.slice();
          rules = compileElement({ ...q, chaos: undefined, regions: normalizeRegions(last) }, e);
        }
      }
      if (positive) return rules.every((r) => r.filter(b));
      let pending = false;
      for (const r of rules) {
        if (r.cells.some((i) => size[b[i]] > 1)) {
          pending = true;
          continue;
        }
        for (const i of r.cells) scratch[i] = b[i];
        if (!r.filter(scratch)) return true;
      }
      return pending;
    },
  };
}

// Goals can agree separately on a board yet require incompatible values
// for one shared name. Combine all connected public and private roots
// before projecting those values away. Distinct occurrences get distinct
// roots even if a caller reuses an element object.
function jointConditions(p: Puzzle, tests: { element: ElementSpec; positive: boolean }[]) {
  const roots = tests.map(({ element }) => ({ ...element }));
  const negative = new Set(roots.filter((_, i) => !tests[i].positive));
  return parameterGroups(p.elements, roots)
    .filter(({ members }) => members.some((e) => roots.includes(e)))
    .map((group) => sharedChoice(p, group, negative));
}

export function intentionRules(p: Puzzle, goals: Intention[] = p.intentions ?? []): Rule[] {
  const rules: Rule[] = [];
  const joint: { element: ElementSpec; positive: boolean }[] = [];
  for (const t of goals) {
    if (t.constraint && sharesParameters(t.constraint))
      joint.push({ element: t.constraint, positive: t.mask === 1 });
    else rules.push(intentionRule(p, t));
  }
  if (joint.length) rules.push(...jointConditions(p, joint));
  return rules;
}

export function intentionBounds(t: Intention) {
  const n = t.cells.length - (t.layer === "steps" ? 1 : 0);
  switch (t.mode) {
    case "every":
      return [n, n];
    case "some":
      return [1, n];
    case "none":
      return [0, 0];
    case "exactly":
      return [t.count, t.count];
    case "least":
      return [t.count, n];
    case "most":
      return [0, t.count];
  }
}

// The count of hits can range from the guaranteed matches to all possible
// matches. Disallowing an interval can leave either or both tails feasible.
export function intentionRule(p: Puzzle, t: Intention, negate = false): Rule {
  if (t.layer === "constraint") return constraintTest(p, t.constraint!, (t.mask === 1) !== negate, true);
  if (t.layer === "region") {
    const [lo, hi] = intentionBounds(t);
    return regionQuantity(p, t.anchor!, t.cells, t.mask === 1, lo, hi, negate);
  }
  const cells =
    t.layer === "steps"
      ? stepVariables(p, t.cells)
      : t.layer === "route"
        ? t.cells.map((i) => i + routeOffset(p))
        : t.layer === "layout" && p.field?.digits
          ? t.cells.map((i) => i + p.n * p.n)
          : t.layer === "digits" && p.exterior
            ? t.cells.map((id) => variable(p, id))
            : t.cells;
  const [lo, hi] = intentionBounds(t);
  // A subset of a full house cannot contain more matches than the
  // number of matching digits, or miss more than its complement.
  const unique = t.layer === "digits" && groups(p).some((g) => cells.every((i) => g.includes(i)));
  const ceiling = unique ? size[t.mask] : cells.length;
  const floor = unique ? Math.max(0, cells.length + size[t.mask] - p.n) : 0;
  return {
    cells,
    filter(b) {
      let sure = 0,
        possible = 0;
      for (const i of cells) {
        if (b[i] & t.mask) possible++;
        if (!(b[i] & ~t.mask)) sure++;
      }
      if (possible < floor || sure > ceiling) return false;
      let min = lo,
        max = hi;
      if (negate) {
        const below = Math.max(sure, floor) < lo,
          above = Math.min(possible, ceiling) > hi;
        if (below && above) return true;
        if (!below && !above) return false;
        min = above ? hi + 1 : 0;
        max = below ? lo - 1 : cells.length;
      }
      if (Math.max(sure, floor) > max || Math.min(possible, ceiling) < min) return false;
      if (sure === max || possible === min)
        for (const i of cells) {
          if (b[i] & t.mask && b[i] & ~t.mask) b[i] &= sure === max ? ~t.mask : t.mask;
        }
      return true;
    },
  };
}

export function fillTest(t: Intention, negate = false): FillTest {
  let [lo, hi] = intentionBounds(t);
  const cells = t.cells;
  if (t.layer === "region") {
    if (t.mask === 2) [lo, hi] = [cells.length - hi, cells.length - lo];
    return { anchor: t.anchor!, cells, lo, hi, negate };
  }
  return {
    sizes: range(16)
      .map((i) => i + 1)
      .filter((d) => t.mask & bit(d))
      .concat(t.largeSizes ?? []),
    cells,
    lo,
    hi,
    negate,
  };
}

export function fillMatches(test: FillTest, answer: number[], labels: number[]) {
  const { cells, lo, hi, anchor, sizes } = test;
  let hits = 0;
  for (const i of cells) if (sizes ? sizes.includes(answer[i]) : labels[i] === labels[anchor!]) hits++;
  return (lo <= hits && hits <= hi) !== !!test.negate;
}

function fillWitness(p: Puzzle, tests: FillTest[]) {
  return new FillSearch(p, tests).search(0, 1).solution;
}

function checkFill(p: Puzzle): IntentionCheck {
  const publicAnswer = fillWitness(p, []);
  if (!publicAnswer.length) return { publicAnswer, possible: [], tests: [] };
  const intentions = p.intentions ?? [];
  const conditions = intentions.map((t) => fillTest(t));
  const possible = conditions.length ? fillWitness(p, conditions) : publicAnswer;
  const labels = fillLabels(p.n, publicAnswer);
  const tests = intentions.map((t, k) => {
    const matches = fillMatches(conditions[k], publicAnswer, labels);
    const counterexample = matches ? fillWitness(p, [fillTest(t, true)]) : publicAnswer;
    const verdict: Verdict = !counterexample.length
      ? "forced"
      : possible.length || matches || fillWitness(p, [conditions[k]]).length
        ? "open"
        : "impossible";
    return { counterexample, verdict };
  });
  return { publicAnswer, possible, tests };
}

function witness(p: Puzzle, base: Engine, extra: Rule[]) {
  return new Engine(p, [...extra, ...base.rules]).firstAnswer();
}
export function intendedAnswer(p: Puzzle, base?: Engine) {
  if (p.fill)
    return fillWitness(
      p,
      (p.intentions ?? []).map((t) => fillTest(t)),
    );
  return witness(p, base ?? new Engine(p), intentionRules(p));
}

// A requested outcome is forced only if the PUBLIC puzzle is feasible and
// its negation has no witness. Never test a goal assuming the other goals.
export function checkIntentions(p: Puzzle): IntentionCheck {
  if (p.fill) return checkFill(p);
  const base = new Engine(p);
  const publicAnswer = base.firstAnswer();
  if (!publicAnswer.length) return { publicAnswer, possible: [], tests: [] };
  const possible = intendedAnswer(p, base);
  const tests = (p.intentions ?? []).map((t) => {
    const yes = intentionRule(p, t),
      no = intentionRule(p, t, true);
    const matches = yes.filter(Uint16Array.from(publicAnswer, bit));
    const counterexample = matches ? witness(p, base, [no]) : publicAnswer;
    const verdict: Verdict = !counterexample.length
      ? "forced"
      : possible.length || matches || witness(p, base, [yes]).length
        ? "open"
        : "impossible";
    if (t.constraint && sharesParameters(t.constraint) && counterexample.length) {
      const readings = sharedReadings(p, counterexample, [{ element: t.constraint, positive: t.mask !== 1 }]);
      return { verdict, counterexample, readings };
    }
    return { verdict, counterexample };
  });
  const goals = (p.intentions ?? []).flatMap((t) =>
    t.constraint && sharesParameters(t.constraint) ? [{ element: t.constraint, positive: t.mask === 1 }] : [],
  );
  if (goals.length && possible.length)
    return { publicAnswer, possible, tests, readings: sharedReadings(p, possible, goals) };
  return { publicAnswer, possible, tests };
}
