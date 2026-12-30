import { digit, low, size, type Rule } from "./rules.js";

// Each selected digit d needs d cells. For any partition of the circles
// into distinct groups it also needs d different groups. A partition
// missing even one circle cannot bound its occurrences and is discarded.
function partitions(cells: number[], houses: Rule[]) {
  const covers: Uint16Array[] = [];
  let covered = new Uint16Array(cells.length);
  let count = 0;
  for (const h of houses) {
    const part = cells.map((i) => h.cells.includes(i));
    if (!part.some(Boolean) || part.some((member, j) => member && covered[j])) continue;
    for (let j = 0; j < cells.length; j++) if (part[j]) covered[j] = 1 << count;
    if (++count === 16 || !covered.includes(0)) {
      if (!covered.includes(0)) covers.push(covered);
      covered = new Uint16Array(cells.length);
      count = 0;
    }
  }
  return covers;
}

export function countingCircles(n: number, cells: number[], houses: Rule[]): Rule {
  const covers = partitions(cells, houses);
  const sets: number[] = [];
  for (let m = 1; m < 1 << n; m++) {
    let total = 0;
    for (let ds = m; ds; ds &= ds - 1) total += digit(low(ds));
    if (total === cells.length) sets.push(m);
  }
  const possible = new Uint16Array(n + 1),
    fixed = possible.slice();
  const homes = covers.map(() => possible.slice());
  return {
    cells,
    filter(b) {
      possible.fill(0);
      fixed.fill(0);
      for (let k = 0; k < homes.length; k++) homes[k].fill(0);
      let required = 0;
      for (let j = 0; j < cells.length; j++) {
        const m = b[cells[j]];
        if (size[m] === 1) {
          required |= m;
          fixed[digit(m)]++;
        }
        for (let ds = m; ds; ds &= ds - 1) {
          const d = digit(low(ds));
          possible[d]++;
          for (let k = 0; k < covers.length; k++) homes[k][d] |= covers[k][j];
        }
      }
      let available = 0,
        full = 0,
        must = 0;
      for (let d = 1; d <= n; d++) {
        if (fixed[d] > d) return false;
        const mask = 1 << (d - 1);
        let max = possible[d];
        for (let k = 0; k < covers.length; k++) max = Math.min(max, size[homes[k][d]]);
        if (max >= d) available |= mask;
        if (fixed[d] === d) full |= mask;
        if (possible[d] === d) must |= mask;
      }
      let any = 0,
        common = available;
      for (let j = 0; j < sets.length; j++) {
        const m = sets[j];
        if ((m & required) !== required || (m & available) !== m) continue;
        any |= m;
        common &= m;
      }
      if (!any) return false;
      for (let j = 0; j < cells.length; j++) {
        const i = cells[j];
        if (size[b[i]] === 1) continue;
        const only = b[i] & common & must;
        if (size[only] > 1 || !(b[i] = only || b[i] & any & ~full)) return false;
      }
      return true;
    },
  };
}
