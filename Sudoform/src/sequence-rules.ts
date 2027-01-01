import { bit, digit, low, size, type Rule } from "./rules.js";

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
