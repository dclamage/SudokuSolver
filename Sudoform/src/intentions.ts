import { routeOffset, stepVariables } from "./route.js";
import { type Puzzle, groups } from "./model.js";
import { type Rule, bit, size } from "./rules.js";
import { regionQuantity } from "./region-analysis.js";
import { Engine } from "./engine.js";

import type { Intention } from "./intention-model.js";
export type Verdict = "forced" | "open" | "impossible";
export interface IntentionCheck {
  possible: number[];
  publicAnswer: number[];
  tests: { verdict: Verdict; counterexample: number[] }[];
}

function bounds(t: Intention) {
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
  if (t.layer === "region") {
    const [lo, hi] = bounds(t);
    return regionQuantity(p, t.anchor!, t.cells, t.mask === 1, lo, hi, negate);
  }
  const cells =
    t.layer === "steps"
      ? stepVariables(p, t.cells)
      : t.layer === "route"
        ? t.cells.map((i) => i + routeOffset(p))
        : t.layer === "layout" && p.field?.digits
          ? t.cells.map((i) => i + p.n * p.n)
          : t.cells;
  const [lo, hi] = bounds(t);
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

function witness(p: Puzzle, base: Engine, extra: Rule[]) {
  return new Engine(p, [...extra, ...base.rules]).firstAnswer();
}
export function intendedAnswer(p: Puzzle, base = new Engine(p)) {
  return witness(
    p,
    base,
    (p.intentions ?? []).map((t) => intentionRule(p, t)),
  );
}

// A requested outcome is forced only if the PUBLIC puzzle is feasible and
// its negation has no witness. Never test a goal assuming the other goals.
export function checkIntentions(p: Puzzle): IntentionCheck {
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
    return { verdict, counterexample };
  });
  return { publicAnswer, possible, tests };
}
