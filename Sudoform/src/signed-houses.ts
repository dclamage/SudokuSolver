import { groups, type Puzzle } from "./model.js";
import { partitionBounds } from "./house-sums.js";
import { signedSum } from "./signed-sum.js";
import type { Rule } from "./rules.js";

// Only unconditional complete houses may contribute their fixed sum.
// Subtract a common coefficient to replace a row subtotal by its shorter
// complement. The original linked clue remains unchanged for drawing.
export function signedHouses(p: Puzzle, rule: Rule): Rule[] {
  const n = p.n,
    { weights, target } = rule.signed!;
  if (rule.cells.length < n / 2 || weights.some((w) => Math.abs(w) > 100000)) return [rule];
  const houses = groups(p).concat(
    p.elements.filter((e) => e.kind === "unique" && e.cells.length === n).map((e) => e.cells),
  );
  if (!houses.length) return [rule];
  const out = cancelHouses(
    rule,
    houses.map((cells) => ({ cells, total: (n * (n + 1)) / 2 })),
    n,
  );
  if (n > 9 || rule.cells.length <= n) return [out];
  const shaft: number[] = [],
    extra: number[] = [],
    other: number[] = [];
  const sign = weights.filter((w) => w === 1).length > n ? 1 : -1;
  for (let k = 0; k < weights.length; k++) {
    if (weights[k] === sign) shaft.push(rule.cells[k]);
    else {
      extra.push(rule.cells[k]);
      other.push(sign * weights[k]);
    }
  }
  if (shaft.length <= n) return [out];
  return [
    out,
    ...partitionBounds(
      n,
      shaft,
      houses.map((cells) => ({ cells })),
      false,
      sign * target,
      extra,
      other,
    ),
  ];
}

// Explicit boards can have a different symbol set in each complete unit.
export function cancelHouses(
  rule: Rule,
  houses: { cells: number[]; total: number }[],
  passes: number,
  minimum = 1,
) {
  if (!rule.signed) return rule;
  const { weights, target } = rule.signed;
  const counts = new Map(rule.cells.map((i, k) => [i, weights[k]]));
  let value = target,
    changed = false;
  // Cancel the densest intersection first. Each step strictly reduces
  // the sum of absolute coefficients, including newly introduced cells.
  for (let pass = 0; pass < passes; pass++) {
    let best = minimum - 1,
      unit: { cells: number[]; total: number } | undefined,
      factor = 0;
    for (const house of houses) {
      let pos = 0,
        neg = 0,
        min = Infinity;
      for (const i of house.cells) {
        const w = counts.get(i) ?? 0;
        if (w > 0) pos++;
        if (w < 0) neg++;
        if (w) min = Math.min(min, Math.abs(w));
      }
      const gain = 2 * Math.max(pos, neg) - house.cells.length;
      if (gain > best) {
        best = gain;
        unit = house;
        factor = pos > neg ? min : -min;
      }
    }
    if (!unit) break;
    changed = true;
    for (const i of unit.cells) counts.set(i, (counts.get(i) ?? 0) - factor);
    value -= factor * unit.total;
  }
  return changed ? signedSum([...counts.keys()], [...counts.values()], value) : rule;
}
