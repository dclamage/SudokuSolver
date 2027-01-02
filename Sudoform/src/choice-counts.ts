import { frequencySums } from "./frequency-sums.js";
import { repetition } from "./machine-search.js";
import { bit, digit, low, size, type Rule } from "./rules.js";

interface Alternative {
  selector: number;
  needs: { index: number; count: number }[];
}

// An OR of complete lists of digit frequencies can be indexed by a
// separate cell. Verify every branch against the actual state machines.
// The counts must exhaust the positions. No unseen digit can then occur.
function choices(n: number, rule: Rule) {
  const group = rule.source?.group;
  if (group?.join !== "any" || group.children.length < 2 || group.children.length > 256) return;
  let cells: number[] | undefined,
    selector = -1;
  const rows: Alternative[] = [];
  for (const item of group.children) {
    if (item.kind !== "group" || item.group?.join !== "all") return;
    const row: Alternative = { selector: 0, needs: [] };
    let used = 0,
      total = 0;
    for (const e of item.group.children) {
      if (e.kind === "values" && e.cells.length === 1 && !row.selector) {
        if (selector >= 0 && selector !== e.cells[0]) return;
        selector = e.cells[0];
        for (const d of e.numbers!) row.selector |= bit(d);
        continue;
      }
      if (e.kind !== "machine" || e.cells.length > 16 || e.cells.length < 2) return;
      cells ??= e.cells;
      if (cells.length !== e.cells.length || !cells.every((c, i) => e.cells[i] === c)) return;
      const r = repetition(e, n);
      if (!r || r.mask < 2 || r.mask & (r.mask - 1) || r.d & used) return;
      const count = digit(r.mask) - 1;
      row.needs.push({ index: digit(r.d) - 1, count });
      used |= r.d;
      total += count;
    }
    if (!cells || total !== cells.length) return;
    rows.push(row);
  }
  if (!cells || (selector >= 0 && (cells.includes(selector) || rows.some((r) => !r.selector)))) return;
  return { cells, selector, rows };
}

function bounds(cells: number[], units: Rule[]) {
  const full = (1 << cells.length) - 1;
  const conflicts = new Uint16Array(cells.length);
  for (const u of units) {
    let mask = 0;
    for (let j = 0; j < cells.length; j++) if (u.cells.includes(cells[j])) mask |= 1 << j;
    for (let m = mask; m; m &= m - 1) conflicts[digit(low(m)) - 1] |= mask;
  }
  // Capacity of every subset for one digit. Either leave the first
  // position empty or take it and exclude the positions seeing it.
  const capacity = new Uint8Array(full + 1);
  for (let m = 1; m <= full; m++) {
    const rest = m & (m - 1);
    capacity[m] = Math.max(capacity[rest], 1 + capacity[rest & ~conflicts[digit(low(m)) - 1]]);
  }
  return { full, conflicts, capacity };
}

function compile(n: number, rule: Rule, units: Rule[]) {
  const plan = choices(n, rule);
  if (!plan) return frequencySums(n, rule, (cells) => bounds(cells, units).capacity) ?? rule;
  const { cells, selector } = plan;
  const { full, conflicts, capacity } = bounds(cells, units);
  const rows = plan.rows.filter((r) => r.needs.every((x) => x.count <= capacity[full]));
  const possible = new Uint16Array(n),
    fixed = new Uint16Array(n),
    keep = new Uint16Array(n),
    support = new Uint16Array(n);
  const tracked = selector < 0 ? cells : cells.concat(selector);
  return {
    cells: tracked,
    source: rule.source,
    filter(b) {
      possible.fill(0);
      fixed.fill(0);
      keep.fill(0);
      for (let j = 0; j < cells.length; j++) {
        const mask = b[cells[j]];
        for (let m = mask; m; m &= m - 1) possible[digit(low(m)) - 1] |= 1 << j;
        if (size[mask] === 1) fixed[digit(mask) - 1] |= 1 << j;
      }
      for (let d = 0; d < n; d++) {
        let blocked = 0;
        for (let m = fixed[d]; m; m &= m - 1) {
          if (m & blocked) return false;
          blocked |= conflicts[digit(low(m)) - 1];
        }
        possible[d] &= ~(blocked | fixed[d]);
      }
      let allowed = 0;
      next: for (let j = 0; j < rows.length; j++) {
        const row = rows[j];
        if (selector >= 0 && !(b[selector] & row.selector)) continue;
        let cover = 0;
        for (let k = 0; k < row.needs.length; k++) {
          const { index: d, count } = row.needs[k];
          const left = count - size[fixed[d]],
            options = possible[d];
          if (left < 0 || left > capacity[options]) continue next;
          let positions = fixed[d];
          if (left === 1) positions |= options;
          else if (left > 1) {
            for (let m = options; m; m &= m - 1) {
              const x = low(m);
              if (1 + capacity[options & ~(x | conflicts[digit(x) - 1])] >= left) positions |= x;
            }
          }
          support[k] = positions;
          cover |= positions;
        }
        if (cover !== full) continue;
        allowed |= row.selector;
        for (let k = 0; k < row.needs.length; k++) keep[row.needs[k].index] |= support[k];
      }
      if (selector >= 0 && !(b[selector] &= allowed)) return false;
      for (let j = 0; j < cells.length; j++) {
        let mask = 0;
        for (let d = 0; d < n; d++) if (keep[d] & (1 << j)) mask |= 1 << d;
        if (!(b[cells[j]] &= mask)) return false;
      }
      return true;
    },
  } satisfies Rule;
}

export function choiceCounts(n: number, rules: Rule[]) {
  if (
    !rules.some(
      (r) =>
        r.source?.group?.join === "any" &&
        r.source.group.children[0]?.group?.children.some((e) => e.kind === "machine"),
    )
  )
    return rules;
  const units = rules.filter((r) => r.distinct);
  return rules.map((rule) => compile(n, rule, units));
}
