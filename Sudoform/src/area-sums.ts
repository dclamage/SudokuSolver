import { acceptsCount } from "./blocks.js";
import { binary, bit, type Rule } from "./rules.js";
import { cageChoices } from "./sum-support.js";

interface Area {
  cells: number[];
  targets: Set<number>;
}

// Branches that differ only in their target test the same sum. A full
// house inside the area contributes a constant. Count duplicate targets
// before projecting onto the leftover cells, including zero matching arms.
function alternatives(n: number, rule: Rule, houses: Rule[]): Area | undefined {
  const group = rule.source?.group;
  if (!group || group.join === "all" || rule.cells.length <= 2 || !group.children.length) return;
  if (group.children[0].kind !== "sum") return;
  const left = new Set(rule.cells);
  if (left.size !== rule.cells.length) return;
  const hits = new Map<number, number>();
  for (const child of group.children) {
    if (
      child.kind !== "sum" ||
      child.cells.length !== left.size ||
      new Set(child.cells).size !== left.size ||
      !child.cells.every((i) => left.has(i))
    )
      return;
    hits.set(child.value!, (hits.get(child.value!) ?? 0) + 1);
  }
  let offset = 0;
  for (const g of houses) {
    if (!g.cells.every((i) => left.has(i))) continue;
    for (const i of g.cells) left.delete(i);
    offset += (n * (n + 1)) / 2;
  }
  const cells = [...left];
  const targets = new Set<number>();
  for (let total = cells.length; total <= n * cells.length; total++) {
    const count = hits.get(total + offset) ?? 0;
    if (acceptsCount(group, count, group.children.length)) targets.add(total);
  }
  return { cells, targets };
}

// A disjoint packing can leave just one or two cells unaccounted for.
// Other packings might give more restrictions, but any one is sound.
// Work only at compile time and let the ordinary digit queue handle it.
function balance(n: number, areas: Area[], house: number[], other?: number[]): Rule | undefined {
  const left = new Set(house);
  if (other) {
    for (const i of other) left.add(i);
    if (left.size !== 2 * n) return;
  }
  const total = (left.size * (n + 1)) / 2;
  const chosen: Area[] = [];
  for (const area of areas) {
    if (!area.cells.every((i) => left.has(i))) continue;
    for (const i of area.cells) left.delete(i);
    chosen.push(area);
  }
  if (left.size > 2 || !chosen.length) return;
  let sums = new Set([0]);
  for (const { targets } of chosen) {
    const next = new Set<number>();
    for (const s of sums) for (const t of targets) if (s + t <= total) next.add(s + t);
    sums = next;
  }
  if (!left.size) return sums.has(total) ? undefined : { cells: [], filter: () => false };
  const [i, j] = left;
  if (left.size === 2) return binary(n, (a, b) => sums.has(total - a - b))(i, j);
  let keep = 0;
  for (let d = 1; d <= n; d++) if (sums.has(total - d)) keep |= bit(d);
  return { cells: [i], filter: (b) => !!(b[i] &= keep) };
}

export function areaSums(n: number, rules: Rule[]): Rule[] {
  const groups = rules.filter((r) => r.distinct);
  const houses = groups.filter((r) => r.house && r.cells.length === n);
  const areas: Area[] = [];
  const result = rules.map((rule) => {
    const area = alternatives(n, rule, houses);
    if (!area) return rule;
    const { cells, targets } = area;
    if (!targets.size || !cells.length) return { cells, filter: () => !!targets.size };
    areas.push(area);
    const distinct = groups.some((g) => cells.every((i) => g.cells.includes(i)));
    return cageChoices(n, cells, targets, distinct);
  });
  if (!areas.length) return result;
  const width = areas.reduce((sum, area) => sum + area.cells.length, 0);
  if (width < n - 2) return result;
  areas.sort((a, b) => b.cells.length - a.cells.length);
  for (let i = 0; i < houses.length; i++) {
    const single = balance(n, areas, houses[i].cells);
    if (single) result.push(single);
    if (width < 2 * n - 2) continue;
    for (let j = 0; j < i; j++) {
      const pair = balance(n, areas, houses[i].cells, houses[j].cells);
      if (pair) result.push(pair);
    }
  }
  return result;
}
