import { digit, low, size, type Rule } from "./rules.js";

// Indexed by the set of digits in the cage. Only nonempty subsets
// count, including a singleton zero on a zero-based grid.
const tables = new Map<number, ReturnType<typeof build>>();
export function largestSubset(n: number, k: number, first = 1) {
  k = Math.min(n, k);
  return (k * (2 * (n + first) - k - 1)) / 2;
}

function build(n: number, first: number) {
  const max = largestSubset(n, n, first);
  const words = 1 + (max >>> 5);
  const data = new Uint32Array((1 << n) * words);
  for (let m = 1; m < 1 << n; m++) {
    const d = digit(low(m)) + first - 1;
    const base = m * words,
      from = (m & (m - 1)) * words;
    // Copy old sums and translate them by d, carrying across words.
    for (let j = 0; j < words; j++) {
      const old = data[from + j];
      const carry = j && d ? data[from + j - 1] >>> (32 - d) : 0;
      data[base + j] = old | (old << d) | carry;
    }
    data[base] |= 1 << d;
  }
  return {
    has(mask: number, sum: number) {
      return sum >= 0 && sum <= max && !!(data[mask * words + (sum >>> 5)] & (1 << (sum & 31)));
    },
    supports: new Map<number, Uint16Array>(),
  };
}
export function subsetSums(n: number, first = 1) {
  const key = 2 * n + first;
  let table = tables.get(key);
  if (!table) {
    table = build(n, first);
    tables.set(key, table);
  }
  return table;
}

// Every k-subset avoiding the forbidden sum remains legal in any
// superset of its digits. Precompute the union for each available mask.
function permitted(n: number, k: number, sum: number, table: ReturnType<typeof build>) {
  const key = 64 * k + sum;
  const cached = table.supports.get(key);
  if (cached) return cached;
  const allowed = new Uint16Array(1 << n);
  for (let m = 1; m < allowed.length; m++) {
    if (size[m] === k) {
      if (!table.has(m, sum)) allowed[m] = m;
    } else if (size[m] > k) {
      for (let rest = m; rest; rest &= rest - 1) allowed[m] |= allowed[m ^ low(rest)];
    }
  }
  table.supports.set(key, allowed);
  return allowed;
}

// Pair with a distinct rule. A digit is impossible if it completes
// any forbidden subset with digits already known to be in the cage.
export function rellik(cells: number[], n: number, sum: number, first = 1): Rule {
  const k = cells.length;
  if (k > n) return { cells, filter: () => false };
  if (sum > largestSubset(n, k, first)) return { cells, filter: () => true };
  const table = subsetSums(n, first);
  const allowed = n <= 9 ? permitted(n, k, sum, table) : undefined;
  return {
    cells,
    filter(b) {
      let fixed = 0,
        union = 0;
      for (let i = 0; i < k; i++) {
        const m = b[cells[i]];
        union |= m;
        if (size[m] === 1) fixed |= m;
      }
      let keep = allowed ? allowed[union] : union;
      if (size[keep] < k || fixed & ~keep) return false;
      if (size[keep] === k) {
        if (table.has(keep, sum)) return false;
      } else if (fixed || !allowed) {
        if (table.has(fixed, sum)) return false;
        for (let m = keep & ~fixed; m; m &= m - 1) if (table.has(fixed | low(m), sum)) keep ^= low(m);
        if (size[keep] < k) return false;
      }
      if (keep !== union) for (let i = 0; i < k; i++) if (!(b[cells[i]] &= keep)) return false;
      return true;
    },
  };
}

// On a complete house with freely interchangeable labels, a chosen
// k-set has k! orders in the cage and (n-k)! remaining relabelings.
export function rellikPermutations(n: number, k: number) {
  const hi = largestSubset(n, k);
  const counts = new Uint16Array(hi + 1);
  const table = subsetSums(n);
  let weight = 1;
  for (let i = 1; i <= n; i++) weight = Math.min(512, weight * (i <= k ? i : i - k));
  for (let m = 1; m < 1 << n; m++) {
    if (size[m] !== k) continue;
    for (let v = 1; v <= hi; v++)
      if (counts[v] < 512 && !table.has(m, v)) counts[v] = Math.min(512, counts[v] + weight);
  }
  return counts;
}
