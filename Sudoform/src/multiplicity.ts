import { bit, digit, low, size, type Rule } from "./rules.js";

// Every used digit must occur exactly 'copies' times, or any positive
// number when counts are unconstrained. Unused digits are interchangeable.
export function multiplicity(cells: number[], symbols: number, types: number, equal: boolean): Rule {
  const copies = equal ? cells.length / types : 0,
    possible = new Uint16Array(symbols + 1),
    fixed = possible.slice();
  return {
    cells,
    filter(b) {
      possible.fill(0);
      fixed.fill(0);
      let required = 0,
        available = 0;
      for (const i of cells) {
        const m = b[i];
        if (!m) return false;
        if (size[m] === 1) {
          required |= m;
          fixed[digit(m)]++;
        }
        for (let v = m; v; v &= v - 1) possible[digit(low(v))]++;
      }
      for (let d = 1; d <= symbols; d++) {
        if (copies && fixed[d] > copies) return false;
        if (possible[d] >= (copies || 1)) available |= bit(d);
      }
      if (size[available] < types || size[required] > types || required & ~available) return false;
      if (size[available] === types) required = available;
      if (size[required] === types) available = required;
      let full = 0,
        must = 0;
      for (let m = required; m; m &= m - 1) {
        const v = low(m),
          d = digit(v);
        if (possible[d] === (copies || 1)) must |= v;
        if (copies && fixed[d] === copies) full |= v;
      }
      for (const i of cells) {
        if (size[b[i]] === 1) continue;
        const alone = b[i] & must;
        if (size[alone] > 1 || !(b[i] = alone || b[i] & available & ~full)) return false;
      }
      return true;
    },
  };
}
