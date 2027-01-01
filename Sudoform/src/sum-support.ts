import { type Rule, type Board, low, digit, twoTermSum, equation } from "./rules.js";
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

// Reuse one forward pass for all totals of an ambiguous small cage.
export function cageChoices(n: number, cells: number[], targets: Set<number>, distinct = true): Rule {
  const layer = segment(n, cells, distinct),
    max = cells.length * n,
    allowed = new Uint8Array(max + 1);
  for (const target of targets) allowed[target] = 1;
  return {
    cells,
    filter(b) {
      return layer.forward(b, max) && layer.back(b, allowed);
    },
  };
}

export function sharedHouse(p: Puzzle, cells: number[]) {
  const { n, regions } = p,
    first = cells[0],
    h = enabled(p);
  if (cells.some((i) => i >= n * n)) return false;
  return (
    (h.regions && cells.every((i) => regions[i] === regions[first])) ||
    (h.rows && cells.every((i) => Math.floor(i / n) === Math.floor(first / n))) ||
    (h.columns && cells.every((i) => i % n === first % n))
  );
}

// For a non-distinct fixed sum, bit s means a prefix can total s. Two
// words cover targets through 63. Higher prefixes can never return to
// the target since every digit is positive. The backward pass shifts
// the target toward zero, intersecting the saved prefix at each cell.
function fixedSum(cells: number[], target: number): Rule {
  const lo = new Int32Array(cells.length + 1),
    hi = lo.slice();
  lo[0] = 1;
  return {
    cells,
    filter(b) {
      for (let j = 0; j < cells.length; j++) {
        let a = 0,
          z = 0;
        for (let m = b[cells[j]]; m; m &= m - 1) {
          const d = digit(low(m));
          a |= lo[j] << d;
          z |= (hi[j] << d) | (lo[j] >>> (32 - d));
        }
        if (!(a | z)) return false;
        lo[j + 1] = a;
        hi[j + 1] = z;
      }
      let left = target < 32 ? 1 << target : 0,
        right = target < 32 ? 0 : 1 << (target - 32);
      for (let j = cells.length - 1; j >= 0; j--) {
        let support = 0,
          a = 0,
          z = 0;
        for (let m = b[cells[j]]; m; m &= m - 1) {
          const d = digit(low(m));
          const l = ((left >>> d) | (right << (32 - d))) & lo[j];
          const h = (right >>> d) & hi[j];
          if (l | h) {
            support |= low(m);
            a |= l;
            z |= h;
          }
        }
        if (!support) return false;
        b[cells[j]] = support;
        left = a;
        right = z;
      }
      return true;
    },
  };
}

export function equalTotals(
  p: Puzzle,
  runs: number[][],
  target?: number,
  distinct = false,
  withHouses = false,
): Rule {
  const n = p.n;
  if (
    target !== undefined &&
    target >= 0 &&
    target < 64 &&
    runs.length === 1 &&
    !distinct &&
    !(withHouses && sharedHouse(p, runs[0]))
  )
    return fixedSum(runs[0], target);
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

// The segments are disjoint after canceling a shared window. Mark both
// projections together so either orientation of an absolute gap survives.
export function compareTotals(
  n: number,
  left: number[],
  right: number[],
  difference: number,
  absolute: boolean,
  distinct: boolean,
): Rule {
  const a = segment(n, left, distinct);
  const b = segment(n, right, distinct);
  const keepA = new Uint8Array(a.possible.length);
  const keepB = new Uint8Array(b.possible.length);
  return {
    cells: [...left, ...right],
    comparison: { left, right, difference, absolute },
    filter(board) {
      if (!a.forward(board, keepA.length - 1) || !b.forward(board, keepB.length - 1)) return false;
      keepA.fill(0);
      keepB.fill(0);
      let any = false;
      for (let s = left.length; s < keepA.length; s++) {
        if (!a.possible[s]) continue;
        const up = s + difference;
        if (up < keepB.length && b.possible[up]) {
          keepA[s] = keepB[up] = 1;
          any = true;
        }
        const down = s - difference;
        if (absolute && down >= right.length && down < keepB.length && b.possible[down]) {
          keepA[s] = keepB[down] = 1;
          any = true;
        }
      }
      return any && a.back(board, keepA) && b.back(board, keepB);
    },
  };
}

// A cheap interval is often enough to fail an open sum. With only two
// or three variables left, exact support pays for the holes it removes.
// The public filter stays exact for deductions and individual clue tests.
export function searchSum(rule: Rule): Rule {
  const e = rule.source;
  if (!e || (e.kind !== "little" && e.kind !== "sum") || e.cells.length < 4) return rule;
  const cells = rule.cells,
    target = e.value!;
  return {
    cells,
    filter(b) {
      let min = 0,
        max = 0,
        open = 0;
      for (let j = 0; j < cells.length; j++) {
        const m = b[cells[j]];
        min += digit(low(m));
        max += digit(m);
        if (m & (m - 1)) open++;
      }
      if (target < min || target > max) return false;
      if (open === 2 || open === 3) return rule.filter(b);
      for (let j = 0; j < cells.length; j++) {
        const i = cells[j],
          m = b[i];
        const lower = digit(m) + target - max,
          upper = digit(low(m)) + target - min;
        const below = lower <= 1 ? 0 : (1 << (lower - 1)) - 1;
        const through = upper >= 16 ? 65535 : (1 << upper) - 1;
        if (!(b[i] &= through & ~below)) return false;
      }
      return true;
    },
  };
}

// A one-cell segment bounds every other segment by the symbol limit.
// For three positive terms, scan the first two digits in increasing order.
// One shift checks the entire last cell and the total at the same time.
function threeTermSum(total: number, terms: number[], sees: (i: number, j: number) => boolean): Rule {
  const [x, y, z] = terms;
  const xy = sees(x, y),
    xz = sees(x, z),
    yz = sees(y, z);
  return {
    cells: [x, y, z, total],
    filter(b) {
      let aa = 0,
        bb = 0,
        cc = 0,
        tt = 0;
      const last = digit(b[total]);
      for (let a = b[x]; a; a &= a - 1) {
        const first = low(a);
        const d = digit(first);
        for (let m = b[y] & (xy ? ~first : 65535); m; m &= m - 1) {
          const second = low(m),
            step = d + digit(second);
          if (step >= last) break;
          const possible = (b[total] >>> step) & b[z] & ~((xz ? first : 0) | (yz ? second : 0));
          if (possible) {
            aa |= first;
            bb |= second;
            cc |= possible;
            tt |= possible << step;
          }
        }
      }
      if (!tt) return false;
      b[x] = aa;
      b[y] = bb;
      b[z] = cc;
      b[total] = tt;
      return true;
    },
  };
}

// Apply after shared sum rewrites. Only unconditional peer relationships
// can remove a repeated digit from these ordered sums.
export function shortTotals(rules: Rule[]) {
  if (!rules.some((r) => r.runs?.length === 2 || r.source?.kind === "arrow")) return rules;
  const groups = rules.filter((r) => r.distinct);
  const sees = (a: number, b: number) => groups.some((g) => g.cells.includes(a) && g.cells.includes(b));
  return rules.map((r) => {
    let total: number | undefined, terms: number[] | undefined;
    if (r.runs?.length === 2) {
      const [left, right] = r.runs;
      if (left.length === 1) {
        total = left[0];
        terms = right;
      } else if (right.length === 1) {
        total = right[0];
        terms = left;
      }
    } else if (r.source?.kind === "arrow" && r.source.cells.length <= 4 && r.source.cells.length === r.cells.length) {
      total = r.source.cells[0];
      terms = r.source.cells.slice(1);
    }
    if (
      total === undefined ||
      !terms ||
      terms.length < 2 ||
      terms.length > 3 ||
      new Set(terms).size !== terms.length ||
      terms.includes(total)
    )
      return r;
    const sum =
      terms.length === 2
        ? twoTermSum(total, terms[0], terms[1], sees(terms[0], terms[1]))
        : threeTermSum(total, terms, sees);
    return { ...r, filter: sum.filter };
  });
}

// A segment shared by two lines equates all their subtotals, even if
// the cells are traversed in reverse. Use a singleton segment as the
// total when possible. This avoids both auxiliary sum slots and repeated
// propagation through the same run on every connected line.
export function sharedShortTotals(rules: Rule[]) {
  if (!rules.some((r) => r.source?.kind === "segmentSum" && r.runs?.some((g) => g.length === 1)))
    return rules;
  const adjacent = new Map<string, Rule[]>();
  const keys = new Map<Rule, string[]>();
  for (const r of rules) {
    const runs = r.runs;
    if (
      r.source?.kind !== "segmentSum" ||
      !runs ||
      !runs.every((g) => g.length && g.length <= 3 && new Set(g).size === g.length)
    )
      continue;
    const ids = runs.map((g) =>
      g
        .slice()
        .sort((a, b) => a - b)
        .join(),
    );
    keys.set(r, ids);
    for (const id of ids) {
      if (!adjacent.has(id)) adjacent.set(id, []);
      adjacent.get(id)!.push(r);
    }
  }
  const units = rules.filter((r) => r.distinct);
  const sees = (i: number, j: number) => units.some((u) => u.cells.includes(i) && u.cells.includes(j));
  const seen = new Set<Rule>(),
    replaced = new Set<Rule>();
  const links: Rule[] = [];
  for (const first of keys.keys()) {
    if (seen.has(first)) continue;
    const component = new Set([first]);
    const runs = new Map<string, number[]>();
    for (const r of component) {
      seen.add(r);
      keys.get(r)!.forEach((id, j) => {
        if (runs.has(id)) return;
        runs.set(id, r.runs![j]);
        for (const other of adjacent.get(id)!) component.add(other);
      });
    }
    if (component.size < 2) continue;
    const parts = [...runs.values()];
    const anchor = parts.find((g) => g.length === 1);
    if (!anchor || parts.some((g) => g.length > 1 && g.includes(anchor[0]))) continue;
    for (const r of component) replaced.add(r);
    const total = anchor[0];
    for (const g of parts) {
      if (g === anchor) continue;
      if (g.length === 1) links.push(equation(g, anchor, 0));
      else if (g.length === 2) links.push(twoTermSum(total, g[0], g[1], sees(g[0], g[1])));
      else links.push(threeTermSum(total, g, sees));
    }
  }
  return replaced.size ? rules.filter((r) => !replaced.has(r)).concat(links) : rules;
}
