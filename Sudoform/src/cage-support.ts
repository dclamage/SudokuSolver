import { equalTotals } from "./sum-support.js";
import type { Rule } from "./rules.js";
import { type Puzzle } from "./model.js";
import { size, low, digit } from "./rules.js";

// A cage's mandatory digits can be locked even when the cage crosses a
// house boundary. Every possible position must see the eliminated cell.
export function cageSchedule(p: Puzzle, rules: Rule[]) {
  const n = p.n;
  if (n > 9 || p.chaos) return rules;
  const cages = rules.filter((r) => r.source?.kind === "killer" && !r.distinct);
  if (!cages.length) return rules;
  const extra: Rule[] = [];
  for (const h of rules)
    if (h.house) {
      const inside = new Set(h.cells);
      const target = (n * (n + 1)) / 2;
      for (const outside of [false, true]) {
        const cover = new Set<number>();
        let sum = 0,
          count = 0;
        for (const r of cages) {
          if (
            !(outside ? r.cells.some((i) => inside.has(i)) : r.cells.every((i) => inside.has(i))) ||
            r.cells.some((i) => cover.has(i))
          )
            continue;
          for (const i of r.cells) cover.add(i);
          sum += r.source!.value!;
          count++;
        }
        if (!count) continue;
        if (outside && h.cells.some((i) => !cover.has(i))) continue;
        const left = outside
          ? [...cover].filter((i) => !inside.has(i))
          : h.cells.filter((i) => !cover.has(i));
        const value = outside ? sum - target : target - sum;
        if (!left.length || left.length > 4 || count < 2) continue;
        if (value <= 0 || value > left.length * n) extra.push({ cells: left, filter: () => false });
        else extra.push(equalTotals(p, [left], value, !outside));
      }
    }
  // Small cages already have exact positional support at low cost.
  if (!cages.some((r) => r.cells.length >= 5)) return extra.length ? rules.concat(extra) : rules;
  const peers = Array.from({ length: n * n }, () => new Set<number>());
  for (const r of rules) {
    if (r.cells.some((i) => i >= peers.length)) continue;
    if (r.distinct) {
      for (const i of r.cells) for (const j of r.cells) if (i !== j) peers[i].add(j);
    } else if (r.allowed && r.cells.length === 2) {
      let unequal = true;
      for (let d = 1; d <= n; d++) if (r.allowed[d] & (1 << (d - 1))) unequal = false;
      if (!unequal) continue;
      const [a, b] = r.cells;
      peers[a].add(b);
      peers[b].add(a);
    }
  }
  const sums = new Uint8Array(1 << n);
  for (let m = 1; m < sums.length; m++) sums[m] = sums[m & (m - 1)] + digit(low(m));
  return rules.concat(extra).map((r): Rule => {
    const clue = r.source;
    if (clue?.kind !== "killer" || r.distinct || r.cells.length < 5) return r;
    const cells = r.cells,
      full = (1 << n) - 1;
    const masks: number[] = [];
    for (let m = 1; m <= full; m++) if (size[m] === cells.length && sums[m] === clue.value) masks.push(m);
    const seen = new Uint16Array(n * n);
    for (let j = 0; j < cells.length; j++) for (const i of peers[cells[j]]) seen[i] |= 1 << j;
    const outside: number[] = [];
    for (let i = 0; i < seen.length; i++) if (size[seen[i]] >= 2 && !cells.includes(i)) outside.push(i);
    const positions = new Uint16Array(n + 1);
    return {
      cells: [...cells, ...outside],
      filter(b) {
        let pool = 0,
          fixed = 0;
        for (const i of cells) {
          pool |= b[i];
          if (size[b[i]] === 1) fixed |= b[i];
        }
        let any = 0,
          must = full;
        sets: for (const m of masks) {
          if ((pool & m) !== m || (fixed & m) !== fixed) continue;
          for (const i of cells) if (!(m & b[i])) continue sets;
          any |= m;
          must &= m;
        }
        if (!any) return false;
        positions.fill(0);
        for (let j = 0; j < cells.length; j++) {
          const i = cells[j];
          if (!(b[i] &= any)) return false;
          for (let m = b[i] & must; m; m &= m - 1) positions[digit(low(m))] |= 1 << j;
        }
        for (let m = must; m; m &= m - 1) {
          const d = low(m),
            pos = positions[digit(d)];
          if (size[pos] === 1) {
            if (!(b[cells[digit(pos) - 1]] &= d)) return false;
          } else for (const i of outside) if ((seen[i] & pos) === pos && !(b[i] &= ~d)) return false;
        }
        return true;
      },
    };
  });
}
