import { bit, digit, low, size, type Board, type Rule } from "./rules.js";

// A value at index 1 refers to the first item. Equal addresses represent
// one variable, including an index read from the sequence itself.
export function indexedValue(out: number, control: number, positions: number[], unique = false): Rule {
  const ray = positions.slice(0, 16);
  const cells = [...new Set([out, control, ...ray])];
  const distinct = unique && ray.includes(control);
  return {
    cells,
    filter(b) {
      let starts = 0,
        values = 0;
      for (let j = 0; j < ray.length; j++) {
        const d = bit(j + 1);
        if (!(b[control] & d)) continue;
        const i = ray[j];
        let possible = b[out] & b[i];
        if (control === out || i === control) possible &= d;
        if (distinct && i !== control) possible &= ~d;
        if (!possible) continue;
        starts |= d;
        values |= possible;
      }
      if (!starts) return false;
      b[control] &= starts;
      b[out] &= values;
      if (!(starts & (starts - 1))) b[ray[digit(starts) - 1]] &= values;
      return true;
    },
  };
}

// Disjoint domains require different symbols. Each remaining position
// can add at most one more symbol. At either extreme prune in one pass.
export function countDistinct(out: number, positions: number[], offset = 0): Rule {
  const ids = [...new Set(positions)];
  const cells = [...new Set([out, ...ids])];
  return {
    cells,
    distinctCount: { out, positions: ids, offset },
    filter(b) {
      let fixed = 0,
        union = 0,
        open = 0;
      for (let i = 0; i < ids.length; i++) {
        const m = b[ids[i]];
        if (!m) return false;
        union |= m;
        if (m & (m - 1)) open++;
        else fixed |= m;
      }
      let packed = fixed,
        min = size[fixed],
        newSlots = 0;
      for (let i = 0; i < ids.length; i++) {
        const m = b[ids[i]];
        if (m & ~fixed) newSlots++;
        if (!(m & packed)) {
          packed |= m;
          min++;
        }
      }
      const max = Math.min(size[union], size[fixed] + newSlots);
      // A display offset belongs to the result, even when that same
      // address is read as a member of the sequence.
      const lo = Math.max(1, min + offset),
        hi = Math.min(16, max + offset);
      if (lo > hi) return false;
      const counts = b[out] & ((1 << hi) - 1) & ~((1 << (lo - 1)) - 1);
      if (!counts) return false;
      b[out] = counts;
      if (open && fixed) {
        if (digit(counts) - offset === size[fixed]) {
          for (let i = 0; i < ids.length; i++) if (!(b[ids[i]] &= fixed)) return false;
        } else if (digit(low(counts)) - offset === size[fixed] + newSlots) {
          for (let i = 0; i < ids.length; i++) if (b[ids[i]] & ~fixed) b[ids[i]] &= ~fixed;
        }
      }
      return true;
    },
  };
}

// A k-cell overlap with a distinct group requires at least k symbols.
// In a complete house, an outside cell that sees every uncounted member
// must repeat a counted symbol if it uses the same alphabet.
export function bindDistinctCounts(domains: Board, rules: Rule[]): Rule[] {
  if (!rules.some((r) => r.distinctCount)) return rules;
  const units = rules.filter((r) => r.distinct);
  const peers = (a: number, b: number) => units.some((r) => r.cells.includes(a) && r.cells.includes(b));
  return rules.map((rule) => {
    if (!rule.distinctCount) return rule;
    const { positions, out, offset } = rule.distinctCount;
    const largest: number[][] = [];
    let min = 1, max = positions.length;
    for (const { cells, house } of units) {
      const overlap = cells.filter((i) => positions.includes(i));
      if (overlap.length < 2) continue;
      if (overlap.length > min) {
        largest.length = 0;
        min = overlap.length;
      }
      if (overlap.length === min) largest.push(overlap);
      if (!house || overlap.length >= max) continue;
      const pool = cells.reduce((m, i) => m | domains[i], 0);
      if (size[pool] !== cells.length) continue;
      const rest = cells.filter((i) => !overlap.includes(i));
      let bound = overlap.length;
      for (const i of positions) {
        if (overlap.includes(i)) continue;
        if (domains[i] & ~pool || rest.some((j) => !peers(i, j))) bound++;
      }
      max = Math.min(max, bound);
    }
    if (!largest.length) return rule;
    const lo = Math.max(1, min + offset), hi = Math.min(16, max + offset);
    const allowed = lo > hi ? 0 : (1 << hi) - (1 << (lo - 1));
    return {
      ...rule,
      filter(b: Board) {
        if (!(b[out] &= allowed) || !rule.filter(b)) return false;
        if (digit(b[out]) - offset > min) return true;
        // At the lower bound every largest group contains the whole set.
        let possible = 65535;
        for (let j = 0; j < largest.length; j++) {
          const group = largest[j];
          let union = 0;
          for (let k = 0; k < group.length; k++) union |= b[group[k]];
          possible &= union;
        }
        if (size[possible] < min) return false;
        for (let j = 0; j < positions.length; j++) if (!(b[positions[j]] &= possible)) return false;
        return true;
      },
    };
  });
}

// The general expression parser has already checked these addresses.
// These forms avoid a Cartesian table over all the unselected inputs.
export function sequenceCheck(line: string, inputs: number[][], cells: number[]) {
  const get = (s: string) => inputs[s.charCodeAt(0) - 65].map((j) => cells[j]);
  const one = (s: string) => get(s)[s.length > 1 ? Number(s.slice(1)) - 1 : 0];
  const count =
    /^countDistinct\s*\(\s*([A-Z])\s*\)\s*(?:([+-])\s*(\d{1,2}))?\s*==\s*([A-Z]\d*)\s*(?:([+-])\s*(\d{1,2}))?$/.exec(
      line,
    );
  if (count) {
    const shift = (sign: string, value: string) => (value ? Number(value) * (sign === "-" ? -1 : 1) : 0);
    return countDistinct(one(count[4]), get(count[1]), shift(count[2], count[3]) - shift(count[5], count[6]));
  }
  const at = /^at\s*\(\s*([A-Z])\s*,\s*([A-Z]\d*)\s*\)\s*==\s*([A-Z]\d*)$/.exec(line);
  if (at) return indexedValue(one(at[3]), one(at[2]), get(at[1]));
}
