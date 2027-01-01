import type { Puzzle } from "./model.js";
import { markedEdges, undecidedEdges } from "./undecided.js";

export interface MarkerBudget {
  op: "exact" | "least" | "most";
  count: number;
}
export function validBudget(b: MarkerBudget) {
  return (
    !!b &&
    ["exact", "least", "most"].includes(b.op) &&
    Number.isInteger(b.count) &&
    b.count >= 0 &&
    b.count <= 480
  );
}

export function limits(p: Puzzle, family: string, budget: MarkerBudget) {
  const placed = markedEdges(p.elements, family).size;
  const left = undecidedEdges(p, family).length;
  const want = budget.count - placed;
  return {
    placed,
    min: budget.op === "most" ? 0 : Math.max(0, want),
    max: budget.op === "least" ? left : Math.min(left, want),
  };
}

export type MarkerBudgets = Map<string, MarkerBudget>;

export function savedBudgets(value: unknown): MarkerBudgets {
  const result: MarkerBudgets = new Map();
  if (Array.isArray(value))
    for (const pair of value) {
      if (!Array.isArray(pair) || pair.length !== 2) continue;
      const [key, b] = pair;
      if (typeof key !== "string" || !/^(dot$|xv$|family:.+|stamp:.+)/s.test(key) || !validBudget(b))
        continue;
      result.set(key, { op: b.op, count: b.count });
    }
  return result;
}
