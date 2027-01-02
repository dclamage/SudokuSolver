import { anyBranch } from "./choices.js";
import { distinctSubtotals, signedPartitions } from "./house-sums.js";
import { bit, digit, low, size, type Board, type Rule } from "./rules.js";
import { cancelHouses } from "./signed-houses.js";
import { signedSum } from "./signed-sum.js";

// A house complement may read positions outside the drawn clue.
// Revisit the choice when any of those positions changes.
function withComplements(rule: Rule, branches: Rule[][], length: number) {
  const cells = [...new Set([...rule.cells, ...branches.flatMap((br) => br.flatMap((r) => r.cells))])];
  return { ...rule, cells, filter: anyBranch(cells, branches, new Uint16Array(length)).filter };
}

// Derive constants only from unconditional exclusions and the permanent
// domains. A selector can be outside the grid or use a different alphabet.
export function selectedSums(rules: Rule[], domains: Board, explicitBoard: boolean) {
  if (!rules.some((r) => r.runChoices || (explicitBoard && r.source?.group?.join === "any"))) return rules;
  const units = rules.filter((r) => r.distinct);
  const houses: { cells: number[]; total: number }[] = [];
  for (const { cells } of units) {
    let mask = 0,
      total = 0;
    for (const i of cells) mask |= domains[i];
    if (size[mask] !== cells.length) continue;
    for (; mask; mask &= mask - 1) total += digit(low(mask));
    houses.push({ cells, total });
  }
  return rules.map((rule): Rule => {
    const group = rule.source?.group;
    if (group?.join !== "any" || !group.children.length) return rule;
    // A long equality can have a different set of distinct terms on
    // each side. Check the original groups and their shorter complements
    // together, before combining the candidates from alternative readings.
    if (rule.runChoices) {
      const branches = [];
      for (const [left, right] of rule.runChoices) {
        const cells = left.concat(right);
        if (new Set(cells).size !== cells.length) return rule;
        const raw = signedSum(
          cells,
          cells.map((_, j) => (j < left.length ? 1 : -1)),
          0,
        );
        const short = cancelHouses(raw, houses, 16);
        const bound = signedPartitions([...units, raw]).at(-1)!;
        if (bound === raw && short === raw) return rule;
        branches.push(short === raw ? [bound] : [bound, signedPartitions([...units, short]).at(-1)!]);
      }
      // Rank decisions using the clue the setter drew.
      return {
        ...withComplements(rule, branches, domains.length),
        decisionCells: rule.decisionCells ?? rule.cells,
      };
    }
    if (!explicitBoard) return rule;
    if (rule.sumChoices) {
      const branches = rule.sumChoices.map((br) => distinctSubtotals(br, units));
      if (branches.some((br, j) => br.some((r, k) => r !== rule.sumChoices![j][k])))
        return { ...rule, filter: anyBranch(rule.cells, branches, new Uint16Array(domains.length)).filter };
    }
    const options = [];
    let variableSum = false;
    for (const item of group.children) {
      if (item.kind !== "group" || item.group?.join !== "all") return rule;
      const guards: { i: number; mask: number }[] = [];
      let sum;
      for (const test of item.group.children) {
        if (test.kind === "sum" && !sum) sum = test;
        else if (test.kind === "values") {
          const mask = test.numbers!.reduce((m, d) => m | bit(d), 0);
          for (const i of test.cells) guards.push({ i, mask });
        } else return rule;
      }
      if (!sum || !guards.length || !sum.cells.length) return rule;
      const cells = sum.cells;
      if (options.length) {
        const first = options[0].cells;
        if (cells.length !== first.length || cells.some((i, j) => i !== first[j])) variableSum = true;
      }
      options.push({ guards, cells, target: sum.value! });
    }
    const branches = options.map(({ guards, cells, target }) => {
      const gate: Rule = {
        cells: guards.map((g) => g.i),
        filter(b) {
          for (let j = 0; j < guards.length; j++) if (!(b[guards[j].i] &= guards[j].mask)) return false;
          return true;
        },
      };
      // A small saving on a moving footprint can introduce new neighbors
      // on every branch. Keep those complements for substantial reductions.
      const raw = signedSum(
        cells,
        cells.map(() => 1),
        target,
      );
      const short = cancelHouses(raw, houses, 16, variableSum ? 4 : 1);
      const bound = signedPartitions([...units, short]).at(-1)!;
      return [gate, bound];
    });
    return { ...withComplements(rule, branches, domains.length), variableSum };
  });
}
