import { repetition } from "./machine-search.js";
import { bit, digit, low, size, type Rule } from "./rules.js";

// Match an OR of (total AND frequency) on one unordered set, including
// a Look-and-Say total. The machine itself proves the frequency test.
export function frequencySums(
  n: number,
  rule: Rule,
  capacityOf: (cells: number[]) => Uint8Array,
): Rule | undefined {
  const group = rule.source?.group;
  if (!group || group.join !== "any" || n > 9 || group.children.length < 2) return;
  const cells = rule.cells;
  if (cells.length < 2 || cells.length > 6 || new Set(cells).size !== cells.length) return;
  const sums = new Map<number, { index: number; mask: number }[]>();
  for (const branch of group.children) {
    const pair = branch.group;
    if (branch.kind !== "group" || pair?.join !== "all" || pair.children.length !== 2) return;
    const [a, b] = pair.children;
    const sum = a.kind === "sum" ? a : b;
    const machine = a === sum ? b : a;
    if (sum.kind !== "sum" || machine.kind !== "machine") return;
    if (
      a.cells.length !== cells.length || b.cells.length !== cells.length ||
      !cells.every((i) => a.cells.includes(i) && b.cells.includes(i))
    ) return;
    const r = repetition(machine, n);
    if (!r) return;
    const bucket = sums.get(sum.value!) ?? [];
    bucket.push({ index: digit(r.d) - 1, mask: r.mask });
    sums.set(sum.value!, bucket);
  }
  const capacity = capacityOf(cells);
  const limit = capacity[capacity.length - 1];
  if (n * limit > 31) return;
  // Use a unary counter per digit. Bit d + k*n means that digit occurs
  // at least k+1 times. Generate each multiset once, in increasing order.
  const list: number[] = [];
  const counts = new Uint8Array(n);
  function visit(depth: number, first: number, total: number, mask: number) {
    if (depth === cells.length) {
      const tests = sums.get(total);
      if (tests?.some((t) => t.mask & (1 << counts[t.index]))) list.push(mask);
      return;
    }
    for (let d = first; d < n; d++) {
      if (counts[d] === limit) continue;
      const next = mask | (1 << (d + n * counts[d]));
      counts[d]++;
      visit(depth + 1, d, total + d + 1, next);
      counts[d]--;
    }
  }
  visit(0, 0, 0, 0);
  const possible = new Uint8Array(n), table = Uint32Array.from(list);
  const unary = new Uint32Array(limit + 1);
  for (let k = 1; k <= limit; k++) unary[k] = unary[k - 1] | (1 << (n * (k - 1)));
  return {
    cells,
    source: rule.source,
    filter(board) {
      possible.fill(0);
      counts.fill(0);
      for (let j = 0; j < cells.length; j++) {
        const mask = board[cells[j]];
        if (size[mask] === 1) counts[digit(mask) - 1]++;
        for (let m = mask; m; m &= m - 1) possible[digit(low(m)) - 1] |= 1 << j;
      }
      let min = 0, max = 0;
      for (let d = 0; d < n; d++) {
        const high = capacity[possible[d]];
        if (counts[d] > high) return false;
        min |= unary[counts[d]] << d;
        max |= unary[high] << d;
      }
      // A multiset between these bounds may still have no placement.
      // Search handles that. Only use consequences shared by all survivors.
      let some = 0, every = max;
      for (let i = 0; i < table.length; i++) {
        const row = table[i];
        if ((min & ~row) || (row & ~max)) continue;
        some |= row;
        every &= row;
      }
      if (!some) return false;
      let open = 0;
      for (let d = 0; d < n; d++) {
        if (!possible[d]) continue;
        if (counts[d] < limit && (some & (1 << (d + counts[d] * n)))) open |= 1 << d;
        const spots = size[possible[d]];
        if (spots <= limit && spots > counts[d] && (every & (1 << (d + (spots - 1) * n))))
          for (let m = possible[d]; m; m &= m - 1)
            if (!(board[cells[digit(low(m)) - 1]] &= bit(d + 1))) return false;
      }
      for (let j = 0; j < cells.length; j++) {
        const i = cells[j];
        if (size[board[i]] !== 1 && !(board[i] &= open)) return false;
      }
      return true;
    },
  };
}
