import { type Rule, type Board, low, digit } from "./rules.js";
import { type Puzzle, enabled } from "./model.js";

// Distinct groups track reachable digit sets, not permutations. Runs
// allowing repeats need only their partial total. The last pass walks
// reachable prefixes backward to retain support for each cell.
const totals = new Uint8Array(1024);
for (let m = 1; m < totals.length; m++) totals[m] = totals[m & (m - 1)] + 32 - Math.clz32(m & -m);
function segment(n: number, cells: number[], unique: boolean) {
  const distinct = unique && n <= 10;
  const space = distinct ? 1 << n : cells.length * n + 1;
  const lists = Array.from({ length: cells.length + 1 }, () => new Uint16Array(space));
  const lengths = new Uint16Array(lists.length);
  lengths[0] = 1;
  const seen = new Uint16Array(space);
  let good = new Uint16Array(space),
    prior = new Uint16Array(space);
  const possible = new Uint8Array(n * cells.length + 1);
  let epoch = 0;
  return {
    possible,
    forward(b: Board, limit: number) {
      possible.fill(0);
      if (epoch + cells.length >= 65535) {
        seen.fill(0);
        epoch = 0;
      }
      for (let j = 0; j < cells.length; j++) {
        const m = b[cells[j]],
          src = lists[j],
          out = lists[j + 1];
        epoch++;
        let count = 0;
        for (let k = 0; k < lengths[j]; k++) {
          const state = src[k];
          for (let d = distinct ? m & ~state : m; d; d &= d - 1) {
            const next = distinct ? state | low(d) : state + digit(low(d));
            if (seen[next] === epoch) continue;
            seen[next] = epoch;
            if ((distinct ? totals[next] : next) <= limit) out[count++] = next;
          }
        }
        if (!count) return false;
        lengths[j + 1] = count;
      }
      const last = lists[cells.length];
      for (let j = 0; j < lengths[cells.length]; j++) possible[distinct ? totals[last[j]] : last[j]] = 1;
      return true;
    },
    back(b: Board, allowed: Uint8Array) {
      good.fill(0);
      prior.fill(0);
      const end = cells.length;
      for (let k = 0; k < lengths[end]; k++) {
        const state = lists[end][k];
        if (allowed[distinct ? totals[state] : state]) good[state] = end + 1;
      }
      for (let j = end - 1; j >= 0; j--) {
        const m = b[cells[j]],
          src = lists[j];
        let support = 0;
        for (let k = 0; k < lengths[j]; k++) {
          const state = src[k];
          for (let d = distinct ? m & ~state : m; d; d &= d - 1) {
            const next = distinct ? state | low(d) : state + digit(low(d));
            if (good[next] === j + 2) {
              prior[state] = j + 1;
              support |= low(d);
            }
          }
        }
        if (!support) return false;
        b[cells[j]] = support;
        const temp = good;
        good = prior;
        prior = temp;
      }
      return true;
    },
  };
}

export function sharedHouse(p: Puzzle, cells: number[]) {
  const { n, regions } = p,
    first = cells[0],
    h = enabled(p);
  return (
    (h.regions && cells.every((i) => regions[i] === regions[first])) ||
    (h.rows && cells.every((i) => Math.floor(i / n) === Math.floor(first / n))) ||
    (h.columns && cells.every((i) => i % n === first % n))
  );
}

export function equalTotals(
  p: Puzzle,
  runs: number[][],
  target?: number,
  distinct = false,
  withHouses = false,
): Rule {
  const n = p.n;
  const layers = runs.map((run) => segment(n, run, distinct || (withHouses && sharedHouse(p, run))));
  const max = Math.min(target ?? Infinity, ...runs.map((run) => run.length * n));
  const allowed = new Uint8Array(max + 1);
  const cells = runs.flat();
  return {
    cells,
    filter(b) {
      if (target !== undefined && target > max) return false;
      allowed.fill(target === undefined ? 1 : 0);
      if (target !== undefined) allowed[target] = 1;
      for (const layer of layers) {
        if (!layer.forward(b, max)) return false;
        let any = 0;
        for (let s = 1; s <= max; s++) any |= allowed[s] &= layer.possible[s];
        if (!any) return false;
      }
      for (const layer of layers) if (!layer.back(b, allowed)) return false;
      return true;
    },
  };
}
