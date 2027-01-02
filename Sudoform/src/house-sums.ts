import { digit, low, size, type Board, type Rule } from "./rules.js";

// A complete house can draw from a smaller alphabet than the puzzle.
// Enumerate sets once, never assignments. The original sum still checks
// individual placements, including any additional restrictions.
function cagePartition(cells: number[], inside: number[], pool: number, target: number): Rule {
  const outside = cells.filter((i) => !inside.includes(i));
  const sets: number[] = [];
  for (let subset = pool; subset; subset = (subset - 1) & pool) {
    if (size[subset] !== inside.length) continue;
    let total = 0;
    for (let m = subset; m; m &= m - 1) total += digit(low(m));
    if (total === target) sets.push(subset);
  }
  return {
    cells,
    filter(b) {
      let left = 0, right = 0, required = 0, excluded = 0;
      for (let j = 0; j < inside.length; j++) {
        const m = b[inside[j]];
        left |= m;
        if (size[m] === 1) required |= m;
      }
      for (let j = 0; j < outside.length; j++) {
        const m = b[outside[j]];
        right |= m;
        if (size[m] === 1) excluded |= m;
      }
      // A digit with no home on one side must be on the other.
      required |= pool & ~right;
      excluded |= pool & ~left;
      let any = 0, all = pool;
      for (let j = 0; j < sets.length; j++) {
        const subset = sets[j];
        if (subset & excluded || required & ~subset) continue;
        any |= subset;
        all &= subset;
      }
      if (!any) return false;
      for (let j = 0; j < inside.length; j++) if (!(b[inside[j]] &= any)) return false;
      for (let j = 0; j < outside.length; j++) if (!(b[outside[j]] &= ~all)) return false;
      return true;
    },
  };
}

// Only unconditional houses and fixed sums on the same variables qualify.
// At ten symbols the subset scan takes at most 1,023 iterations at setup.
export function cageComplements(domains: Board, rules: Rule[], symbols: number): Rule[] {
  let houses: Rule[] | undefined;
  const extra: Rule[] = [];
  for (const { cells, distinct, source, signed } of rules) {
    if (
      distinct || signed || cells.length < 3 || cells.length >= 10 ||
      (source?.kind !== "killer" && source?.kind !== "sum") || source.value === undefined ||
      cells.length !== source.cells.length || new Set(cells).size !== cells.length ||
      !cells.every((i) => source.cells.includes(i))
    ) continue;
    // Full-width houses already get the normal digit search shortcuts.
    houses ??= rules.filter((r) => r.distinct && r.house && r.cells.length < symbols && r.cells.length <= 10);
    for (const { cells: unit } of houses) {
      if (unit.length <= cells.length || !cells.every((i) => unit.includes(i))) continue;
      const pool = unit.reduce((mask, i) => mask | domains[i], 0);
      if (size[pool] === unit.length) extra.push(cagePartition(unit, cells, pool, source.value));
    }
  }
  return extra.length ? rules.concat(extra) : rules;
}

// Up to nine symbols. For each (count, available digits) look up the
// smallest and largest subsets of that size. No assignment search.
const sums = new Uint8Array(512);
const smallest = new Uint16Array(10 * 512);
const largest = new Uint16Array(10 * 512);
function prepareSubsets() {
  if (sums[1]) return;
  for (let mask = 1; mask < 512; mask++) {
    const first = low(mask);
    const last = 1 << (digit(mask) - 1);
    sums[mask] = sums[mask ^ first] + digit(first);
    for (let k = 1; k <= size[mask]; k++) {
      smallest[k * 512 + mask] = first | smallest[(k - 1) * 512 + (mask ^ first)];
      largest[k * 512 + mask] = last | largest[(k - 1) * 512 + (mask ^ last)];
    }
  }
}

// Each entry contains the union of all k-subsets of the available
// digits with this total. Allocate rows only for the requested sizes.
const subtotalTables: Uint16Array[] = [];
const subtotalSums = new Uint8Array(1024);
function subtotalMasks(length: number) {
  if (!subtotalSums[1])
    for (let m = 1; m < 1024; m++) subtotalSums[m] = subtotalSums[m ^ low(m)] + digit(low(m));
  const start = subtotalTables.length;
  if (start > length) return subtotalTables;
  for (let k = start; k <= length; k++) subtotalTables.push(new Uint16Array(1024 * 56));
  for (let pool = 1; pool < 1024; pool++) {
    for (let m = pool; m; m = (m - 1) & pool) {
      const k = size[m];
      if (k >= start && k <= length) subtotalTables[k][pool * 56 + subtotalSums[m]] |= m;
    }
  }
  return subtotalTables;
}

// Use only distinct units in this branch or unconditional units outside
// the entire choice. A total can be fixed or encoded by one or two
// weighted digits with an offset. Leave specific placements to search.
export function distinctSubtotals(rules: Rule[], unconditional?: Rule[]) {
  const units = unconditional ?? rules;
  if (!units.some((r) => r.distinct)) return rules;
  return rules.map((r): Rule => {
    let signed = r.signed;
    if (
      !signed &&
      unconditional &&
      r.source?.kind === "sum" &&
      new Set(r.cells).size === r.cells.length &&
      r.source.cells.length === r.cells.length &&
      r.source.cells.every((i) => r.cells.includes(i))
    )
      signed = { weights: r.cells.map(() => 1), target: r.source.value! };
    if (!signed) return r;
    const { target, weights } = signed;
    const terms = r.cells.filter((_, j) => weights[j] === 1);
    const refs = weights.flatMap((w, j) => (w < 0 ? [j] : []));
    if (
      terms.length < 2 ||
      terms.length > 10 ||
      (!unconditional && !refs.length) ||
      refs.length > 2 ||
      terms.length + refs.length !== weights.length ||
      !units.some((u) => u.distinct && terms.every((i) => u.cells.includes(i)))
    )
      return r;
    const tables = subtotalMasks(terms.length);
    const x = refs.length ? r.cells[refs[0]] : -1,
      dx = x < 0 ? 0 : -weights[refs[0]];
    const y = refs.length === 2 ? r.cells[refs[1]] : -1,
      dy = y < 0 ? 0 : -weights[refs[1]];
    // In a shared house, a digit assigned to the target cannot also
    // appear in the sum. The two target slots can have different peers.
    const exclude = (i: number) =>
      i >= 0 &&
      units.some((u) => u.distinct && u.cells.includes(i) && terms.every((t) => u.cells.includes(t)));
    const excludeX = exclude(x),
      excludeY = exclude(y);
    return {
      ...r,
      filter(b) {
        let pool = 0,
          fixed = 0;
        for (let k = 0; k < terms.length; k++) {
          const m = b[terms[k]];
          if (m > 1023) return r.filter(b);
          pool |= m;
          if (size[m] === 1) {
            if (fixed & m) return false;
            fixed |= m;
          }
        }
        const need = terms.length - size[fixed];
        const table = tables[need];
        pool &= ~fixed;
        let xs = 0,
          ys = 0,
          keep = fixed;
        for (let j = y < 0 ? 1 : b[y]; j; j &= j - 1) {
          const rest = target + dy * digit(low(j)) - subtotalSums[fixed];
          for (let i = x < 0 ? 1 : b[x]; i; i &= i - 1) {
            const total = rest + dx * digit(low(i));
            if (total < 0 || total > 55) continue;
            const removed = (excludeX ? low(i) : 0) | (excludeY ? low(j) : 0);
            if (fixed & removed) continue;
            const support = need ? table[(pool & ~removed) * 56 + total] : total === 0 ? fixed : 0;
            if (!support) continue;
            xs |= low(i);
            ys |= low(j);
            keep |= support;
          }
        }
        if (!xs) return false;
        if (x >= 0) b[x] = xs;
        if (y >= 0) b[y] = ys;
        for (let k = 0; k < terms.length; k++) if (!(b[terms[k]] &= keep)) return false;
        return r.filter(b);
      },
    };
  });
}

function partition(cells: number[], houses: Pick<Rule, "cells">[], n: number, compact: boolean) {
  const inside = new Set(cells);
  if (inside.size !== cells.length) return;
  const ordered = houses.map(({ cells: unit }) => ({
    unit,
    width: unit.filter((i) => inside.has(i)).length,
  }));

  // Rows, columns and regions come in batches of n. Also try mixing
  // houses, taking the largest intersections first. A clue cell is
  // counted once even when its row and box are both used.
  function cover(batch: typeof ordered) {
    const available = new Set(cells);
    const parts = [];
    let minimum = 0;
    for (const { unit } of batch) {
      const group = unit.filter((i) => available.delete(i));
      if (!group.length) continue;
      const rest = unit.filter((i) => !group.includes(i));
      minimum += (group.length * (group.length + 1)) / 2;
      parts.push({ group, rest, forced: 0, optional: 0, min: 0, max: 0 });
      if (!available.size) return { parts, minimum };
    }
  }

  // For a single sum the largest lower bound also gives the smallest
  // upper bound by reflecting every digit d to n+1-d. Inside an OR,
  // minimize the number of outside cells that can wake all branches.
  let best;
  for (let offset = 0; offset + n <= ordered.length; offset += n) {
    const choice = cover(ordered.slice(offset, offset + n));
    if (!choice) continue;
    if (!best || (compact ? choice.parts.length <= best.parts.length : choice.minimum > best.minimum))
      best = choice;
  }
  if (compact && best) return best.parts;
  const mixed = cover(ordered.sort((a, b) => b.width - a.width));
  if (mixed && (!best || mixed.minimum > best.minimum)) best = mixed;
  return best?.parts;
}

// Including a digit above the largest member of the minimum set costs
// at least that difference. The maximum set gives the symmetric cutoff.
function allowed(n: number, min: number, max: number, lowerSlack: number, upperSlack: number) {
  if (!min) return 0;
  const upper = Math.min(n, digit(min) + lowerSlack);
  const lower = Math.max(0, digit(low(max)) - 1 - upperSlack);
  return (1 << upper) - (1 << lower);
}

export function houseSums(n: number, rule: Rule, houses: Rule[], compact = false): Rule[] {
  const { source, cells } = rule;
  if (source?.kind !== "sum" || cells.length <= (compact ? 3 : n) || n > 9) return [];
  return partitionBounds(n, cells, houses, compact, source.value!);
}

// A pill arrow has a variable target. Bound the weighted pill separately
// from the disjoint groups of distinct shaft cells.
export function partitionBounds(
  n: number,
  cells: number[],
  houses: Pick<Rule, "cells">[],
  compact: boolean,
  target: number,
  extra: number[] = [],
  coeffs: number[] = [],
): Rule[] {
  prepareSubsets();
  const parts = partition(cells, houses, n, compact);
  if (!parts) return [];
  const full = (1 << n) - 1;
  // The original sum rule remains responsible for the exact total.
  return [
    {
      cells: [...new Set([...extra, ...parts.flatMap((p) => [...p.group, ...p.rest])])],
      filter(b) {
        let lower = 0,
          upper = 0;
        for (let t = 0; t < parts.length; t++) {
          const p = parts[t];
          let pool = 0,
            fixed = 0;
          for (let j = 0; j < p.group.length; j++) {
            const mask = b[p.group[j]];
            pool |= mask;
            if (size[mask] === 1) fixed |= mask;
          }
          // A digit with no home elsewhere in the house must go inside.
          let required = full;
          for (let j = 0; j < p.rest.length; j++) required &= ~b[p.rest[j]];
          if (required & ~pool) return false;
          p.forced = fixed | required;
          p.optional = pool & ~p.forced;
          const k = p.group.length - size[p.forced];
          if (k < 0 || size[p.optional] < k) return false;
          const index = k * 512 + p.optional;
          p.min = smallest[index];
          p.max = largest[index];
          lower += sums[p.forced] + sums[p.min];
          upper += sums[p.forced] + sums[p.max];
        }
        for (let k = 0; k < extra.length; k++) {
          const m = b[extra[k]],
            w = coeffs[k];
          lower += w * digit(w > 0 ? low(m) : m);
          upper += w * digit(w > 0 ? m : low(m));
        }
        if (target < lower || target > upper) return false;
        const lowSlack = target - lower,
          highSlack = upper - target;
        for (let k = 0; k < extra.length; k++) {
          const i = extra[k],
            m = b[i],
            w = coeffs[k],
            abs = Math.abs(w);
          const lo = digit(low(m)),
            hi = digit(m);
          const max = Math.min(hi, lo + Math.floor((w > 0 ? lowSlack : highSlack) / abs));
          const min = Math.max(lo, hi - Math.floor((w > 0 ? highSlack : lowSlack) / abs));
          if (!(b[i] &= (1 << max) - (1 << (min - 1)))) return false;
        }
        if (Math.min(lowSlack, highSlack) >= n - 1) return true;
        for (let t = 0; t < parts.length; t++) {
          const p = parts[t];
          // The rest of the house gets the complementary set. Raising
          // its sum lowers the clue's sum by the same amount.
          const outside =
            (full ^ (p.forced | p.optional)) |
            (p.optional & allowed(n, p.optional ^ p.max, p.optional ^ p.min, highSlack, lowSlack));
          const inside = p.forced | (p.optional & allowed(n, p.min, p.max, lowSlack, highSlack));
          for (let j = 0; j < p.rest.length; j++) if (!(b[p.rest[j]] &= outside)) return false;
          for (let j = 0; j < p.group.length; j++) if (!(b[p.group[j]] &= inside)) return false;
        }
        return true;
      },
    },
  ];
}

// Cover the clue with disjoint complete houses. Greedy selection can miss
// a cover, in which case we keep the original constraint unchanged.
export function houseComplement(n: number, cells: number[], houses: Rule[], limit: number) {
  const count = Math.ceil(cells.length / n);
  const omitted = count * n - cells.length;
  if (omitted >= cells.length || omitted > limit) return;
  const inside = new Set(cells);
  if (inside.size !== cells.length) return;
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
  if (covered.size !== count * n || !cells.every((i) => covered.has(i))) return;
  const rest = [...covered].filter((i) => !inside.has(i));
  return { count, rest };
}

// A signed sum can span several alphabets with only some terms subject
// to distinctness. Partition equal coefficients by their largest shared
// exclusions, leaving unrelated variables as independent terms.
export function signedPartitions(rules: Rule[]) {
  if (!rules.some((r) => (r.signed || r.source?.kind === "sum") && r.cells.length >= 3)) return rules;
  const units = rules.filter((r) => r.distinct);
  return rules.map((rule): Rule => {
    const { cells, source } = rule;
    let { signed } = rule;
    if (
      !signed &&
      source?.kind === "sum" &&
      source.cells.length === cells.length &&
      new Set(source.cells).size === cells.length &&
      source.cells.every((i) => cells.includes(i))
    ) {
      signed = { weights: cells.map(() => 1), target: source.value! };
    }
    if (
      !signed ||
      cells.length < 3 ||
      cells.length !== signed.weights.length ||
      signed.weights.some((w) => Math.abs(w) !== 1)
    )
      return rule;
    const parts: { group: number[]; sign: number; fixed: number; min: number; max: number }[] = [];
    for (const sign of [1, -1]) {
      const available = new Set(cells.filter((_, j) => signed.weights[j] === sign));
      const choices = units.map((u) => u.cells.filter((i) => available.has(i)));
      for (const choice of choices.sort((a, b) => b.length - a.length)) {
        if (choice.length < 2) break;
        const group = choice.filter((i) => available.delete(i));
        if (group.length) parts.push({ group, sign, fixed: 0, min: 0, max: 0 });
      }
      for (const i of available) parts.push({ group: [i], sign, fixed: 0, min: 0, max: 0 });
    }
    if (parts.length === cells.length) return rule;
    const { target } = signed;
    return {
      ...rule,
      filter(b) {
        if (!rule.filter(b)) return false;
        let lower = 0,
          upper = 0;
        for (let t = 0; t < parts.length; t++) {
          const p = parts[t];
          let pool = 0,
            fixed = 0,
            sum = 0;
          for (let j = 0; j < p.group.length; j++) {
            const m = b[p.group[j]];
            pool |= m;
            if (size[m] === 1) {
              if (fixed & m) return false;
              fixed |= m;
              sum += digit(m);
            }
          }
          p.fixed = fixed;
          lower += p.sign * sum;
          upper += p.sign * sum;
          let count = p.group.length - size[fixed];
          let a = pool & ~fixed,
            z = a;
          if (size[a] < count) return false;
          p.min = p.max = 0;
          while (count--) {
            const first = low(a),
              last = 1 << (digit(z) - 1);
            a ^= first;
            z ^= last;
            p.min |= first;
            p.max |= last;
            lower += p.sign === 1 ? digit(first) : -digit(last);
            upper += p.sign === 1 ? digit(last) : -digit(first);
          }
        }
        if (target < lower || target > upper) return false;
        for (let t = 0; t < parts.length; t++) {
          const p = parts[t];
          if (!p.min) continue;
          const lo = target - lower,
            hi = upper - target;
          const mask = p.fixed | allowed(16, p.min, p.max, p.sign === 1 ? lo : hi, p.sign === 1 ? hi : lo);
          for (let j = 0; j < p.group.length; j++) if (!(b[p.group[j]] &= mask)) return false;
        }
        return true;
      },
    };
  });
}
