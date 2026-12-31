import { areaSums } from "./area-sums.js";
import { houseSums } from "./house-sums.js";
import { cageChoices, equalTotals } from "./sum-support.js";
import type { Rule } from "./rules.js";
import { type Puzzle } from "./model.js";
import { binary, distinct, size, low, digit } from "./rules.js";

// Cover the clue with disjoint complete houses. Greedy selection can miss
// a cover, in which case we keep the original constraint unchanged.
function shorterSum(p: Puzzle, rule: Rule, houses: Rule[]) {
  const { n } = p,
    { cells, source } = rule;
  if (source?.kind !== "sum" && source?.kind !== "little") return rule;
  const count = Math.ceil(cells.length / n);
  const omitted = count * n - cells.length;
  if (omitted >= cells.length || omitted > 4) return rule;
  const inside = new Set(cells);
  if (inside.size !== cells.length) return rule;
  const byOverlap = houses
    .map((h) => ({ cells: h.cells, hits: h.cells.filter((i) => inside.has(i)).length }))
    .filter((h) => h.hits >= n - omitted)
    .sort((a, b) => b.hits - a.hits);
  const covered = new Set<number>();
  for (const h of byOverlap) {
    if (h.cells.some((i) => covered.has(i))) continue;
    for (const i of h.cells) covered.add(i);
    if (covered.size >= count * n) break;
  }
  if (covered.size !== count * n || !cells.every((i) => covered.has(i))) return rule;
  const rest = [...covered].filter((i) => !inside.has(i));
  const target = (count * n * (n + 1)) / 2 - source.value!;
  if (!rest.length) return { cells: rest, filter: () => target === 0 };
  if (target < rest.length || target > n * rest.length) return { cells: rest, filter: () => false };
  if (rest.length === 2) return binary(n, (a, b) => a + b === target)(rest[0], rest[1]);
  return equalTotals(p, [rest], target);
}

// Partition the sum into disjoint subsets of AllDifferent groups. A
// group of k contributes at least 1+...+k. Even one high digit must fit
// within the slack left by all other groups. The upper bound is symmetric.
function groupBounds(n: number, rule: Rule, groups: Rule[]): Rule {
  const { cells, source } = rule;
  if (source?.kind !== "sum" || cells.length <= 3) return rule;
  const left = new Set(cells);
  if (left.size !== cells.length) return rule;
  // Prefer a whole marked group over an incidental overlap with a row.
  const choices = groups
    .map((g) => ({ part: g.cells.filter((i) => left.has(i)), length: g.cells.length }))
    .filter((g) => g.part.length > 1)
    .sort(
      (a, b) =>
        Number(b.length === b.part.length) - Number(a.length === a.part.length) ||
        b.part.length - a.part.length,
    );
  const widths = new Map<number, number>();
  let min = cells.length;
  for (const group of choices) {
    const part = group.part.filter((i) => left.delete(i));
    min += (part.length * (part.length - 1)) / 2;
    for (const i of part) widths.set(i, part.length);
  }
  const lowerSlack = source.value! - min;
  const upperSlack = cells.length * (n + 1) - min - source.value!;
  if (lowerSlack < 0 || upperSlack < 0) return { cells, filter: () => false };
  if (Math.min(lowerSlack, upperSlack) >= n - 1) return rule;
  const limits = cells.map((i) => {
    const k = widths.get(i) ?? 1;
    const lo = Math.max(0, n - k - upperSlack);
    const hi = Math.min(n, k + lowerSlack);
    return (1 << hi) - (1 << lo);
  });
  // At an extreme total every group must use its own extreme digit set.
  const exact = !lowerSlack || !upperSlack;
  return {
    ...rule,
    source: exact ? undefined : source,
    filter(b) {
      for (let j = 0; j < cells.length; j++) if (!(b[cells[j]] &= limits[j])) return false;
      return exact || rule.filter(b);
    },
  };
}

// If three distinct totals must each occur on one of the same three
// cages, every cage must use one of those totals. Keep the original
// alternatives to enforce that all of them actually appear.
function requiredTotals(n: number, rules: Rule[]): Rule[] {
  const sets = new Map<string, { cages: number[][]; totals: Set<number> }>();
  for (const { source } of rules) {
    const group = source?.kind === "group" ? source.group : undefined;
    if (group?.join !== "any" || group.children.length < 2) continue;
    const target = group.children[0].value;
    if (target === undefined || !group.children.every((e) => e.kind === "sum" && e.value === target)) continue;
    const cages = group.children.map((e) => e.cells.slice().sort((a, b) => a - b));
    const key = JSON.stringify(cages.slice().sort());
    if (!sets.has(key)) sets.set(key, { cages, totals: new Set() });
    sets.get(key)!.totals.add(target);
  }
  const extra: Rule[] = [];
  for (const { cages, totals } of sets.values()) {
    if (totals.size !== cages.length) continue;
    for (const cells of cages) {
      if (cells.length > n || new Set(cells).size !== cells.length) continue;
      if (rules.some((r) => r.distinct && cells.every((i) => r.cells.includes(i))))
        extra.push(cageChoices(n, cells, totals));
    }
  }
  return extra;
}

// A cage's mandatory digits can be locked even when the cage crosses a
// house boundary. Every possible position must see the eliminated cell.
export function cageSchedule(p: Puzzle, rules: Rule[]) {
  const n = p.n;
  if (n > 9 || p.chaos) return rules;
  if (rules.some((r) => r.source?.kind === "sum" || r.source?.kind === "little")) {
    const groups = rules.filter((r) => r.distinct);
    const houses = groups.filter((r) => r.house && r.cells.length === n);
    const limits = rules.flatMap((r) => houseSums(n, r, houses));
    rules = rules.map((r) => groupBounds(n, shorterSum(p, r, houses), groups)).concat(limits);
  }
  if (rules.some((r) => r.source?.group?.children[0]?.kind === "sum")) {
    rules = areaSums(n, rules);
  }
  const cages = rules.filter((r) => r.source?.kind === "killer" && !r.distinct);
  // A choice of totals on exactly the same killer cage always enforces
  // distinctness. Compile one set of masks, even for repeated totals.
  if (!cages.length && !rules.some((r) => r.source?.kind === "group")) return rules;
  const forced = requiredTotals(n, rules);
  if (forced.length) rules = rules.concat(forced);
  const choices = new Map<Rule, Set<number>>();
  for (const r of rules) {
    if (r.source?.kind !== "group") continue;
    const group = r.source.group;
    if (group?.join !== "any" || !group.children.length || r.cells.length < 3) continue;
    const cells = new Set(r.cells);
    if (cells.size !== r.cells.length || r.cells.some((i) => i >= n * n)) continue;
    if (
      group.children.every(
        (e) =>
          e.kind === "killer" &&
          new Set(e.cells).size === cells.size &&
          e.cells.length === cells.size &&
          e.cells.every((i) => cells.has(i)),
      )
    )
      choices.set(r, new Set(group.children.map((e) => e.value!)));
  }
  if (choices.size) rules = rules.concat([...choices.keys()].map((r) => distinct(r.cells, n)));
  if (!cages.length && !choices.size) return rules;
  const extra: Rule[] = [];
  for (const h of rules)
    if (h.house) {
      const inside = new Set(h.cells);
      const target = (n * (n + 1)) / 2;
      for (const outside of [false, true]) {
        const cover = new Set<number>();
        let sum = 0,
          count = 0;
        for (const r of cages) {
          if (
            !(outside ? r.cells.some((i) => inside.has(i)) : r.cells.every((i) => inside.has(i))) ||
            r.cells.some((i) => cover.has(i))
          )
            continue;
          for (const i of r.cells) cover.add(i);
          sum += r.source!.value!;
          count++;
        }
        if (!count) continue;
        if (outside && h.cells.some((i) => !cover.has(i))) continue;
        const left = outside
          ? [...cover].filter((i) => !inside.has(i))
          : h.cells.filter((i) => !cover.has(i));
        const value = outside ? sum - target : target - sum;
        if (!left.length || left.length > 4) continue;
        if (value <= 0 || value > left.length * n) extra.push({ cells: left, filter: () => false });
        else extra.push(equalTotals(p, [left], value, !outside));
      }
    }
  // Small cages already have exact positional support at low cost.
  if (!choices.size && !cages.some((r) => r.cells.length >= 5))
    return extra.length ? rules.concat(extra) : rules;
  const peers = Array.from({ length: n * n }, () => new Set<number>());
  for (const r of rules) {
    if (r.cells.some((i) => i >= peers.length)) continue;
    if (r.distinct) {
      for (const i of r.cells) for (const j of r.cells) if (i !== j) peers[i].add(j);
    } else if (r.allowed && r.cells.length === 2) {
      let unequal = true;
      for (let d = 1; d <= n; d++) if (r.allowed[d] & (1 << (d - 1))) unequal = false;
      if (!unequal) continue;
      const [a, b] = r.cells;
      peers[a].add(b);
      peers[b].add(a);
    }
  }
  const sums = new Uint8Array(1 << n);
  for (let m = 1; m < sums.length; m++) sums[m] = sums[m & (m - 1)] + digit(low(m));
  return rules.concat(extra).map((r): Rule => {
    const clue = r.source;
    const targets = choices.get(r);
    if (targets && r.cells.length === 3) return cageChoices(n, r.cells, targets);
    if (!targets && (clue?.kind !== "killer" || r.distinct || r.cells.length < 5)) return r;
    const cells = r.cells,
      full = (1 << n) - 1;
    const masks: number[] = [];
    for (let m = 1; m <= full; m++)
      if (size[m] === cells.length && (targets ? targets.has(sums[m]) : sums[m] === clue!.value))
        masks.push(m);
    const seen = new Uint16Array(n * n);
    for (let j = 0; j < cells.length; j++) for (const i of peers[cells[j]]) seen[i] |= 1 << j;
    const outside: number[] = [];
    for (let i = 0; i < seen.length; i++) if (size[seen[i]] >= 2 && !cells.includes(i)) outside.push(i);
    const positions = new Uint16Array(n + 1);
    return {
      cells: [...cells, ...outside],
      filter(b) {
        let pool = 0,
          fixed = 0;
        for (const i of cells) {
          pool |= b[i];
          if (size[b[i]] === 1) fixed |= b[i];
        }
        let any = 0,
          must = full;
        sets: for (const m of masks) {
          if ((pool & m) !== m || (fixed & m) !== fixed) continue;
          for (const i of cells) if (!(m & b[i])) continue sets;
          any |= m;
          must &= m;
        }
        if (!any) return false;
        positions.fill(0);
        for (let j = 0; j < cells.length; j++) {
          const i = cells[j];
          if (!(b[i] &= any)) return false;
          for (let m = b[i] & must; m; m &= m - 1) positions[digit(low(m))] |= 1 << j;
        }
        for (let m = must; m; m &= m - 1) {
          const d = low(m),
            pos = positions[digit(d)];
          if (size[pos] === 1) {
            if (!(b[cells[digit(pos) - 1]] &= d)) return false;
          } else for (const i of outside) if ((seen[i] & pos) === pos && !(b[i] &= ~d)) return false;
        }
        return true;
      },
    };
  });
}
