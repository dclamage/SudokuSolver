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
export function countDistinct(out: number, positions: number[]): Rule {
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
      const counts = b[out] & ((1 << max) - 1) & ~((1 << Math.max(0, min - 1)) - 1);
      if (!counts) return false;
      b[out] = counts;
      if (open && fixed) {
        if (digit(counts) === size[fixed]) {
          for (let i = 0; i < ids.length; i++) if (!(b[ids[i]] &= fixed)) return false;
        } else if (digit(low(counts)) === size[fixed] + newSlots) {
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
  const count = /^countDistinct\s*\(\s*([A-Z])\s*\)\s*==\s*([A-Z]\d*)$/.exec(line);
  if (count) return countDistinct(one(count[2]), get(count[1]));
  const at = /^at\s*\(\s*([A-Z])\s*,\s*([A-Z]\d*)\s*\)\s*==\s*([A-Z]\d*)$/.exec(line);
  if (at) return indexedValue(one(at[3]), one(at[2]), get(at[1]));
}
