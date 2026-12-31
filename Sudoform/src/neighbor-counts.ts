import { houseComplement } from "./house-sums.js";
import { deterministic } from "./deterministic.js";
import type { ElementSpec } from "./model.js";
import { bit, digit, low, size, type Rule } from "./rules.js";

// After reading the first digit, some machines only count neighbors
// matching a predicate chosen by that digit. Prove this for the actual
// sequence length. All orders with k matches must lead to the same state.
function classify(e: ElementSpec, n: number, width: number, houses: number) {
  const length = e.cells.length - 1;
  const a = deterministic(e, n);
  if (!a) return;
  const matching = new Uint16Array(n + 1);
  const allowed = new Uint16Array(n + 1);
  const row = new Uint16Array(length + 1);
  const next = row.slice();
  for (let d = 1; d <= n; d++) {
    const start = a.next[a.start * n + d - 1];
    let mask = 0;
    for (let j = 1; j < n; j++) if (a.next[start * n + j] !== a.next[start * n]) mask |= 1 << j;
    matching[d] = mask;
    const representative = mask ? digit(low(mask)) - 1 : 0;
    row[0] = start;
    for (let step = 0; step < length; step++) {
      for (let k = 0; k <= (mask ? step : 0); k++) {
        const index = row[k] * n;
        const miss = a.next[index],
          hit = a.next[index + representative];
        // The previous count followed by a hit also reaches k.
        if (k && next[k] !== miss) return;
        for (let j = 1; j < n; j++) if (a.next[index + j] !== (mask & (1 << j) ? hit : miss)) return;
        next[k] = miss;
        next[k + 1] = hit;
      }
      row.set(next);
    }
    for (let k = 0; k <= (mask ? length : 0); k++) {
      if (!a.accept[row[k]]) continue;
      // A complete house contains every matching digit once. Subtract
      // the first cell separately because the machine reads it as a key.
      const hits = houses ? houses * size[mask] - Number(!!(mask & bit(d))) - k : k;
      if (hits >= 0 && hits <= width) allowed[d] |= 1 << hits;
    }
  }
  return { matching, allowed };
}

// Each neighbor can miss, hit, or do either. Begin with the fully specified
// patterns. A wildcard is the union of the two ways to resolve it. The low
// byte holds positions that may hit and the high byte those that may miss.
const ternary = new Uint16Array(256);
for (let i = 1; i < 256; i++) ternary[i] = 3 * ternary[i >> 1] + (i & 1);

function supports(patterns: Uint8Array, cache: Map<string, Uint16Array>) {
  const key = patterns.join("");
  const saved = cache.get(key);
  if (saved) return saved;
  const full = patterns.length - 1;
  const table = new Uint16Array(2 * ternary[full] + 1);
  for (let i = 0; i <= full; i++) if (patterns[i]) table[2 * ternary[i]] = i | ((full ^ i) << 8);
  for (let stride = 1; stride < table.length; stride *= 3)
    for (let base = 0; base < table.length; base += 3 * stride)
      for (let j = base; j < base + stride; j++) table[j + stride] = table[j] | table[j + 2 * stride];
  cache.set(key, table);
  return table;
}

export function neighborCounts(
  e: ElementSpec,
  n: number,
  units: Rule[],
  cache: Map<string, Uint16Array>,
): Rule | undefined {
  if (e.cuts?.length || e.cells.length < 3 || new Set(e.cells).size !== e.cells.length) return;
  const head = e.cells[0];
  let cells = e.cells,
    houses = 0;
  if (cells.length > 9) {
    const cover = houseComplement(
      n,
      cells,
      units.filter((u) => u.house && u.cells.length === n),
      8,
    );
    if (!cover) return;
    cells = [head, ...cover.rest];
    houses = cover.count;
  }
  const length = cells.length - 1;
  const a = classify(e, n, length, houses);
  if (!a) return;
  const { matching, allowed } = a;
  if (!length) {
    let keep = 0;
    for (let d = 1; d <= n; d++) if (allowed[d]) keep |= bit(d);
    return { cells, filter: (b) => !!(b[head] &= keep) };
  }
  const full = (1 << length) - 1;
  const peer = new Uint8Array(length);
  const limits = [];
  for (const unit of units) {
    const center = unit.cells.includes(head);
    let positions = 0;
    for (let j = 0; j < length; j++) {
      if (!unit.cells.includes(cells[j + 1])) continue;
      positions |= 1 << j;
      if (center) peer[j] = 1;
    }
    if (size[positions] + Number(center) > 1) limits.push({ positions, center });
  }
  let enabled = 0;
  const tables: Uint16Array[] = [];
  const patterns = new Uint8Array(full + 1);
  for (let d = 1; d <= n; d++) {
    if (!allowed[d]) continue;
    const width = size[matching[d]];
    const headMatches = !!(matching[d] & bit(d));
    patterns.fill(0);
    pattern: for (let hits = 0; hits <= full; hits++) {
      if (!(allowed[d] & (1 << size[hits]))) continue;
      // A distinct group can use at most as many matching positions
      // as there are matching digits. Its complement has the same bound.
      for (const { positions, center } of limits) {
        const count = size[positions & hits] + Number(center && headMatches);
        if (count > width || size[positions] + Number(center) - count > n - width) continue pattern;
      }
      patterns[hits] = 1;
    }
    if (patterns.includes(1)) {
      enabled |= bit(d);
      tables[d] = supports(patterns, cache);
    }
  }
  const values = new Uint16Array(length),
    keep = values.slice();
  return {
    cells,
    filter(b) {
      let possible = 0;
      keep.fill(0);
      for (let m = b[head] & enabled; m; m &= m - 1) {
        const first = low(m),
          d = digit(first),
          match = matching[d];
        let yes = 0,
          no = 0;
        for (let j = 0; j < length; j++) {
          const mask = b[cells[j + 1]] & ~(peer[j] * first);
          values[j] = mask;
          if (mask & match) yes |= 1 << j;
          if (mask & ~match) no |= 1 << j;
        }
        if ((yes | no) !== full) continue;
        const support = tables[d][ternary[full] + ternary[yes] - ternary[no]];
        if (!support) continue;
        possible |= first;
        for (let j = 0; j < length; j++) {
          const mask = (support & (1 << j) ? match : 0) | (support & (256 << j) ? ~match : 0);
          keep[j] |= values[j] & mask;
        }
      }
      if (!possible) return false;
      b[head] = possible;
      for (let j = 0; j < length; j++) b[cells[j + 1]] = keep[j];
      return true;
    },
  };
}

// A complement changes which cells trigger a filter. Apply it before
// the initial propagation. Otherwise its entire new footprint might be
// fixed already, and no branch would ever wake the replacement rule.
export function complementCounts(n: number, rules: Rule[]) {
  if (!rules.some((r) => r.source?.kind === "machine" && r.cells.length > 9)) return rules;
  const units = rules.filter((r) => r.distinct);
  const cache = new Map<string, Uint16Array>();
  return rules.map((r) => {
    if (r.source?.kind !== "machine" || r.cells.length <= 9) return r;
    return neighborCounts(r.source, n, units, cache) ?? r;
  });
}
