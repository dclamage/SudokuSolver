import { deterministic } from "./deterministic.js";
import type { ElementSpec } from "./model.js";
import { bit, digit, low, size, type Rule } from "./rules.js";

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

// Recognize the complete family of independent "zero or d copies of
// digit d" machines. Check the actual transition and acceptance tables,
// including the overflow transition, irrespective of state names.
function occurrence(e: ElementSpec, n: number) {
  const a = deterministic(e, n);
  if (!a || a.start !== 0) return 0;
  const d = a.accept.length - 1;
  if (d < 1 || d > n) return 0;
  for (let state = 0; state <= d; state++) {
    if (!!a.accept[state] !== (state === 0 || state === d)) return 0;
    for (let v = 1; v <= n; v++) if (a.next[state * n + v - 1] !== state + (v === d ? 1 : 0)) return 0;
  }
  return bit(d);
}

export function* countingGroups(n: number, rules: Rule[]) {
  const groups = new Map<string, Rule[]>();
  for (const r of rules) {
    if (r.source?.kind !== "machine" || r.cells.length <= n || new Set(r.cells).size !== r.cells.length)
      continue;
    const key = r.cells.join();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(r);
  }
  for (const group of groups.values()) {
    if (group.length !== n || group.reduce((m, r) => m | occurrence(r.source!, n), 0) !== (1 << n) - 1)
      continue;
    yield group;
  }
}

// Native sets and equivalent families of machines share the same
// deductions. House-aware filters can watch more cells than the clue.
export function* circleLocations(n: number, rules: Rule[]) {
  for (const r of rules) if (r.source?.kind === "counting") yield r.source.cells;
  for (const group of countingGroups(n, rules)) yield group[0].cells;
}

export function circleSets(n: number, length: number) {
  const sets: number[] = [];
  for (let m = 1; m < 1 << n; m++) {
    let total = 0;
    for (let ds = m; ds; ds &= ds - 1) total += digit(low(ds));
    if (total === length) sets.push(m);
  }
  return sets;
}

export function countingCircles(n: number, cells: number[], houses: Rule[]): Rule {
  const covers = partitions(n, cells, houses);
  const sets = circleSets(n, cells.length);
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
