import { digit, low, size, type Rule } from "./rules.js";

// Each selected digit d needs d cells. For any partition of the circles
// into distinct groups it also needs d different groups. A partition
// missing even one circle cannot bound its occurrences and is discarded.
function partitions(n: number, cells: number[], houses: Rule[]) {
  const covers = [];
  let rest: number[][] = [];
  let covered = new Uint16Array(cells.length);
  let count = 0;
  for (const h of houses) {
    if (!h.house || h.cells.length !== n) continue;
    const part = cells.map((i) => h.cells.includes(i));
    if (!part.some(Boolean) || part.some((member, j) => member && covered[j])) continue;
    for (let j = 0; j < cells.length; j++) if (part[j]) covered[j] = 1 << count;
    rest.push(h.cells.filter((i) => !cells.includes(i)));
    if (++count === 16 || !covered.includes(0)) {
      if (!covered.includes(0))
        covers.push({
          covered,
          rest,
          homes: new Uint16Array(n + 1),
          required: new Uint16Array(n + 1),
        });
      rest = [];
      covered = new Uint16Array(cells.length);
      count = 0;
    }
  }
  return covers;
}

export function countingCircles(n: number, cells: number[], houses: Rule[]): Rule {
  const covers = partitions(n, cells, houses);
  const sets: number[] = [];
  for (let m = 1; m < 1 << n; m++) {
    let total = 0;
    for (let ds = m; ds; ds &= ds - 1) total += digit(low(ds));
    if (total === cells.length) sets.push(m);
  }
  const possible = new Uint16Array(n + 1),
    fixed = possible.slice();
  return {
    cells: [...new Set([...cells, ...covers.flatMap((c) => c.rest.flat())])],
    filter(b) {
      possible.fill(0);
      fixed.fill(0);
      let required = 0;
      // A house with no uncircled home for a digit needs one of its
      // occurrences inside. Every circle belongs to one house per cover.
      for (let k = 0; k < covers.length; k++) {
        const c = covers[k];
        c.homes.fill(0);
        c.required.fill(0);
        for (let j = 0; j < c.rest.length; j++) {
          const rest = c.rest[j];
          let inside = (1 << n) - 1;
          for (let t = 0; t < rest.length; t++) inside &= ~b[rest[t]];
          required |= inside;
          for (let ds = inside; ds; ds &= ds - 1) c.required[digit(low(ds))] |= 1 << j;
        }
      }
      for (let j = 0; j < cells.length; j++) {
        const m = b[cells[j]];
        if (size[m] === 1) {
          required |= m;
          fixed[digit(m)]++;
        }
        for (let ds = m; ds; ds &= ds - 1) {
          const d = digit(low(ds));
          possible[d]++;
          for (let k = 0; k < covers.length; k++) covers[k].homes[d] |= covers[k].covered[j];
        }
      }
      let available = 0,
        full = 0,
        must = 0;
      for (let d = 1; d <= n; d++) {
        if (fixed[d] > d) return false;
        const mask = 1 << (d - 1);
        let max = possible[d];
        for (let k = 0; k < covers.length; k++) {
          const c = covers[k];
          if (size[c.required[d]] > d) return false;
          max = Math.min(max, size[c.homes[d]]);
        }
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
      // If a required digit has d houses left, none of those houses
      // may place it outside the circles.
      for (let k = 0; k < covers.length; k++) {
        const c = covers[k];
        for (let ds = common; ds; ds &= ds - 1) {
          const value = low(ds),
            d = digit(value);
          if (size[c.homes[d]] !== d) continue;
          for (let bits = c.homes[d]; bits; bits &= bits - 1) {
            const rest = c.rest[digit(low(bits)) - 1];
            for (let j = 0; j < rest.length; j++) if (!(b[rest[j]] &= ~value)) return false;
          }
        }
      }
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
