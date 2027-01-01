import { digit, low, size, type Rule } from "./rules.js";

// Any subset with at least two digits defines one pair of extremes and
// one possible filling. The other digits on the path can be anywhere
// outside the filling, but must also lie strictly between the extremes.
// Store the extremes in the upper 16 bits and the filling in the lower 16.
const tables = new Map<number, Uint32Array[]>();
function combinations(n: number, first: 0 | 1) {
  const key = 2 * n + first;
  const cached = tables.get(key);
  if (cached) return cached;
  const sums = new Uint8Array(1 << n);
  const bySum: number[][] = Array.from({ length: (n * (n - 1)) / 2 + 1 }, () => []);
  for (let set = 1; set < sums.length; set++) {
    const min = low(set);
    sums[set] = sums[set ^ min] + digit(min) - 1 + first;
    if (set === min) continue;
    const ends = min | (1 << (digit(set) - 1));
    const inside = set ^ ends;
    bySum[sums[inside]].push((ends << 16) | inside);
  }
  const result = bySum.map((group) => Uint32Array.from(group));
  tables.set(key, result);
  return result;
}

// Count the n! relabelings of one completed grid on a path of distinct
// digits. Insert the two extremes around a permutation of the filling,
// place that block, then fill the remaining path slots and unused labels.
export function lunchboxPermutations(n: number, count: number) {
  const factorial = new Float64Array(n + 1);
  factorial[0] = 1;
  for (let i = 1; i <= n; i++) factorial[i] = i * factorial[i - 1];
  return combinations(n, 1).map((group) => {
    let total = 0;
    for (const code of group) {
      const ends = code >>> 16;
      const inside = size[code & 65535];
      const outside = count - inside - 2;
      const choices = digit(ends) - digit(low(ends)) - 1 - inside;
      if (outside < 0 || choices < outside) continue;
      const orders = factorial[choices] / factorial[choices - outside];
      total += 2 * factorial[inside] * (outside + 1) * orders * factorial[n - count];
    }
    return total;
  });
}

// Pair with distinct(cells, n). During search check the number of available
// digits in each part, leaving their permutations to the search itself.
export function lunchbox(cells: number[], n: number, target: number, first: 0 | 1 = 1): Rule {
  const count = cells.length;
  const options = combinations(n, first)[target];
  if (!options || count > n) return { cells, filter: () => false };
  const splits = options.filter((code) => {
    const ends = code >>> 16;
    return size[code & 65535] <= count - 2 && digit(ends) - digit(low(ends)) >= count - 1;
  });
  const support = new Uint16Array(count);
  return {
    cells,
    filter(b) {
      support.fill(0);
      for (let t = 0; t < splits.length; t++) {
        const code = splits[t];
        const ends = code >>> 16,
          inside = code & 65535;
        const a = low(ends),
          z = ends ^ a;
        const outside = (z - 1) & ~(2 * a - 1) & ~inside;
        const gap = size[inside] + 1;
        pairs: for (let l = 0, r = gap; r < count; l++, r++) {
          const x = b[cells[l]],
            y = b[cells[r]];
          const forward = x & a && y & z,
            reverse = x & z && y & a;
          if (!forward && !reverse) continue;
          let seen = 0;
          for (let i = 0; i < count; i++) {
            if (i === l || i === r) continue;
            const mask = b[cells[i]] & (l < i && i < r ? inside : outside);
            if (!mask) continue pairs;
            seen |= mask;
          }
          if ((seen & inside) !== inside || size[seen] < count - 2) continue;
          support[l] |= (forward ? a : 0) | (reverse ? z : 0);
          support[r] |= (forward ? z : 0) | (reverse ? a : 0);
          for (let i = 0; i < count; i++)
            if (i !== l && i !== r) support[i] |= l < i && i < r ? inside : outside;
        }
      }
      if (!support[0]) return false;
      for (let i = 0; i < count; i++) b[cells[i]] &= support[i];
      return true;
    },
  };
}
