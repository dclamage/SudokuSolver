import { digit, low, size, type Board, type Rule } from "./rules.js";

// In a complete house the bread positions split the other digits into two
// complementary sets. Try each split, never each permutation of a split.
// For a fixed split, the used digits determine the next position in each
// group. Memoize successful suffixes independently on the two sides.
export function sandwich(
  cells: number[],
  options: { bread: number; target: number }[],
  search = false,
): Rule {
  const n = cells.length;
  const sets: { bread: number; inside: number; outside: number }[] = [];
  for (const { bread, target } of options) {
    const filling = ((1 << n) - 1) ^ bread;
    for (let m = filling; ; m = (m - 1) & filling) {
      let total = 0;
      for (let d = m; d; d &= d - 1) total += digit(low(d));
      if (total === target) sets.push({ bread, inside: m, outside: filling ^ m });
      if (!m) break;
    }
  }

  const order = new Uint8Array(n),
    supported = new Uint16Array(n),
    trial = new Uint16Array(n),
    cache = new Int32Array(1 << n);
  let epoch = 0;
  function match(b: Board, j: number, left: number): boolean {
    if (!left) return true;
    const known = cache[left];
    if (known === epoch || known === -epoch) return known > 0;
    const pos = order[j];
    let valid = 0;
    for (let m = b[cells[pos]] & left; m; m &= m - 1) {
      const d = low(m);
      if (match(b, j + 1, left ^ d)) valid |= d;
    }
    trial[pos] |= valid;
    cache[left] = valid ? epoch : -epoch;
    return !!valid;
  }
  return {
    cells,
    filter(b) {
      supported.fill(0);
      for (let k = 0; k < sets.length; k++) {
        const { bread, inside, outside } = sets[k],
          gap = size[inside] + 1,
          small = low(bread),
          big = bread ^ small;
        starts: for (let l = 0, r = gap; r < n; l++, r++) {
          const a = b[cells[l]],
            z = b[cells[r]],
            forward = a & small && z & big,
            reverse = z & small && a & big;
          if (!forward && !reverse) continue;
          // During grid search the full house enforces uniqueness. Check
          // that each digit has a home in its set, deferring permutations.
          if (search) {
            let seen = bread;
            for (let i = 0; i < n; i++) {
              if (i === l || i === r) continue;
              const m = b[cells[i]] & (i > l && i < r ? inside : outside);
              if (!m) continue starts;
              seen |= m;
            }
            if (seen !== (1 << n) - 1) continue;
            supported[l] |= (forward ? small : 0) | (reverse ? big : 0);
            supported[r] |= (reverse ? small : 0) | (forward ? big : 0);
            for (let i = 0; i < n; i++)
              if (i !== l && i !== r) supported[i] |= i > l && i < r ? inside : outside;
            continue;
          }
          // Disjoint sets cannot share a nonempty key. Both matches
          // can safely use the same epoch, even on a failed trial.
          if (++epoch === 0x7fffffff) {
            cache.fill(0);
            epoch = 1;
          }
          trial.fill(0);
          let j = 0;
          for (let i = l + 1; i < r; i++) order[j++] = i;
          for (let i = 0; i < l; i++) order[j++] = i;
          for (let i = r + 1; i < n; i++) order[j++] = i;
          if (!match(b, 0, inside) || !match(b, gap - 1, outside)) continue;
          trial[l] = (forward ? small : 0) | (reverse ? big : 0);
          trial[r] = (reverse ? small : 0) | (forward ? big : 0);
          for (let i = 0; i < n; i++) supported[i] |= trial[i];
        }
      }
      if (!supported[0]) return false;
      for (let i = 0; i < n; i++) b[cells[i]] &= supported[i];
      return true;
    },
  };
}
