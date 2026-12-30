import { type Machine, compileMachine, diagnostics } from "./machine.js";
import { range, symbol } from "./model.js";

export const pairMeasures = {
  gap: "Absolute difference",
  sum: "Sum",
  rise: "Second minus first",
  product: "Product",
  first: "First digit",
  second: "Second digit",
};
export const digitMeasures = { digit: "Digit", parity: "Parity", band: "Remainder mod 3" };
export const comparisons = { eq: "=", ne: "≠", lt: "<", gt: ">", ge: "≥", le: "≤" };
export const amounts = { all: "All", none: "None", exact: "Exactly", min: "At least", max: "At most" };
export interface Condition {
  measure: keyof typeof pairMeasures | keyof typeof digitMeasures;
  comparison: keyof typeof comparisons;
  value: number;
}
export const joins = { all: "All · AND", any: "Any · OR", none: "None", one: "Exactly one", count: "Count…" };
export interface Branch {
  join: keyof typeof joins;
  tests: (Condition | Branch)[];
  operator?: keyof typeof comparisons;
  threshold?: number;
}
export interface Blocks extends Branch {
  scope: "pairs" | "digits";
  amount: keyof typeof amounts;
  count: number;
}

export function measure(key: Condition["measure"], a: number, b: number) {
  switch (key) {
    case "gap":
      return Math.abs(a - b);
    case "sum":
      return a + b;
    case "rise":
      return b - a;
    case "product":
      return a * b;
    case "first":
      return a;
    case "second":
    case "digit":
      return b;
    case "parity":
      return b % 2;
    case "band":
      return b % 3;
  }
}
function compare(x: number, operator: keyof typeof comparisons, target: number) {
  switch (operator) {
    case "eq":
      return x === target;
    case "ne":
      return x !== target;
    case "lt":
      return x < target;
    case "le":
      return x <= target;
    case "gt":
      return x > target;
    case "ge":
      return x >= target;
  }
}
export function passes(test: Condition, a: number, b: number) {
  return compare(measure(test.measure, a, b), test.comparison, test.value);
}

// A nested group contributes one Boolean to its parent, regardless of the
// number of passing leaves it contains. Only compilation walks the tree in solving.
export function branchCount(branch: Branch, a: number, b: number) {
  let count = 0;
  for (const t of branch.tests) if ("join" in t ? matches(t, a, b) : passes(t, a, b)) count++;
  return count;
}
export function matches(branch: Branch, a: number, b: number): boolean {
  const count = branchCount(branch, a, b);
  return acceptsCount(branch, count, branch.tests.length);
}
export type Join = Pick<Branch, "join" | "operator" | "threshold">;
export function acceptsCount(branch: Join, count: number, length: number) {
  switch (branch.join) {
    case "all":
      return count === length;
    case "any":
      return count > 0;
    case "none":
      return count === 0;
    case "one":
      return count === 1;
    case "count":
      return compare(count, branch.operator ?? "eq", branch.threshold ?? 1);
  }
}
export function branchLabel(branch: Join) {
  return branch.join === "count"
    ? `Count ${comparisons[branch.operator ?? "eq"]} ${branch.threshold ?? 1}`
    : joins[branch.join];
}
function validateBranch(branch: Branch) {
  if (!branch.tests.length) throw Error("Add at least one test to each group.");
  if (
    branch.join === "count" &&
    (!Number.isSafeInteger(branch.threshold ?? 1) || (branch.threshold ?? 1) < 0)
  )
    throw Error("Use a nonnegative whole number for the branch count.");
  for (const t of branch.tests) {
    if ("join" in t) validateBranch(t);
    else if (!Number.isSafeInteger(t.value)) throw Error("Each test needs a whole number.");
  }
}
export function ruleText(rule: Blocks) {
  const names = { ...pairMeasures, ...digitMeasures };
  const words = {
    eq: "equals",
    ne: "does not equal",
    lt: "is less than",
    gt: "is greater than",
    ge: "is at least",
    le: "is at most",
  };
  function describe(branch: Branch): string {
    const tests = branch.tests.map((t): string => {
      if ("join" in t) return "(" + describe(t) + ")";
      if (
        t.measure === "parity" &&
        (t.comparison === "eq" || t.comparison === "ne") &&
        (t.value === 0 || t.value === 1)
      )
        return "the digit is " + ((t.value === 1) === (t.comparison === "eq") ? "odd" : "even");
      const name = t.measure === "rise" ? "second digit minus the first" : names[t.measure].toLowerCase();
      return `the ${name} ${words[t.comparison]} ${t.value}`;
    });
    if (branch.join === "all" || branch.join === "any")
      return tests.join(branch.join === "all" ? " and " : " or ");
    const prefix =
      branch.join === "none"
        ? "none"
        : branch.join === "one"
          ? "exactly one"
          : comparisons[branch.operator ?? "eq"] + " " + (branch.threshold ?? 1);
    return prefix + " of [" + tests.join(", ") + "] pass";
  }
  const item = rule.scope === "pairs" ? "adjacent pair" : "digit";
  const subject =
    rule.amount === "all" ? "Every" : rule.amount === "none" ? "No" : amounts[rule.amount] + " " + rule.count;
  const plural = rule.amount !== "all" && rule.amount !== "none" && rule.count !== 1;
  return `Read from the bulb. ${subject} ${item}${plural ? "s" : ""} ${rule.amount === "none" ? "may" : "must"} match. A ${rule.scope === "pairs" ? "pair" : "digit"} matches if ${describe(rule)}.`;
}

// A state remembers just the preceding digit and how many items matched.
// Branches that can no longer reach the target are omitted. A pair satisfying
// both arms of an OR still advances the counter only once.
export function buildMachine(rule: Blocks, n: number, segmented = false): Machine {
  validateBranch(rule);
  if (!Number.isSafeInteger(rule.count) || rule.count < 0)
    throw Error("Choose a nonnegative whole number for the count.");
  const m: Machine = {
    states: [],
    transitions: [],
    examples: [],
    boundary: segmented ? "restart" : undefined,
  };
  const queue: { last: number; hits: number }[] = [];
  const ids = new Map<string, number>();
  const { scope, amount, count } = rule;
  if ((amount === "exact" || amount === "min") && count > n * n - Number(scope === "pairs"))
    throw Error("The count exceeds the longest possible line.");
  function state(last: number, hits: number) {
    const key =
      amount === "min" && hits === count
        ? "Reached"
        : scope === "pairs"
          ? last
            ? symbol(last) + " · " + hits
            : "Start"
          : String(hits);
    if (!ids.has(key)) {
      if (ids.size >= 128) throw Error("This rule needs over 128 states. Try a smaller count.");
      ids.set(key, ids.size);
      queue.push({ last, hits });
      m.states.push({
        name: key,
        start: ids.size === 1,
        accept: amount === "exact" || amount === "min" ? hits === count : true,
      });
    }
    return ids.get(key)!;
  }
  state(0, 0);
  for (const [from, { last, hits }] of queue.entries()) {
    const arcs = new Map<number, string>();
    for (const i of range(n)) {
      const d = i + 1;
      let next = hits;
      if (scope === "digits" || last) {
        const hit = matches(rule, last, d);
        if ((amount === "all" && !hit) || (amount === "none" && hit)) continue;
        if (hit && amount !== "all" && amount !== "none") {
          if (amount !== "min" && hits === count) continue;
          next = Math.min(count, hits + 1);
        }
      }
      const to = state(scope === "pairs" ? d : 0, next);
      arcs.set(to, (arcs.get(to) ?? "") + symbol(d));
    }
    for (const [to, on] of arcs) m.transitions.push({ from, to, on: on.length === n ? "*" : on });
  }
  if (!m.states.some((s) => s.accept) || !m.transitions.length)
    throw Error("These tests cannot reach the target on this grid.");
  // A placed line has at least two cells. Require a second transition
  // that can still reach an accepting state.
  const { dead } = diagnostics(compileMachine(m, n));
  const afterOne = new Set(m.transitions.filter((t) => t.from === 0).map((t) => t.to));
  if (!segmented && !m.transitions.some((t) => afterOne.has(t.from) && !dead.includes(t.to)))
    throw Error("No line of two or more digits passes. Change a test or the target.");
  return m;
}
