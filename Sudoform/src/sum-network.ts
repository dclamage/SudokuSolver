import { type Board, type Rule, size, digit, low } from "./rules.js";
import { type Puzzle, range } from "./model.js";

// A sum variable is internal search state. A completed digit grid maps to
// exactly one state, so branching on a sum never multiplies solution counts.
interface Total {
  index: number;
  min: number;
  max: number;
}
interface Run {
  cells: number[];
  total: Total;
}
interface Table {
  bySize: number[][];
  sums: Uint8Array;
  full: number;
}
const tables = new Map<number, Table>();
function table(n: number) {
  const known = tables.get(n);
  if (known) return known;
  const full = (1 << n) - 1;
  const sums = new Uint8Array(full + 1),
    bySize: number[][] = range(n + 1).map(() => []);
  for (let m = 0; m <= full; m++) {
    sums[m] = sums[m & (m - 1)] + digit(low(m));
    bySize[size[m]].push(m);
  }
  const answer = { sums, bySize, full };
  tables.set(n, answer);
  return answer;
}

function connect({ cells, total }: Run, houses: number[][], t: Table): Rule {
  const { min, max, index } = total;
  const outside = houses
    .filter((h) => cells.every((i) => h.includes(i)))
    .map((h) => h.filter((i) => !cells.includes(i)));
  const possible = t.bySize[cells.length].filter((m) => t.sums[m] >= min && t.sums[m] <= max);
  const codes = possible.map((m) => 1 << Math.min(15, t.sums[m] - min));
  return {
    cells: [...new Set([...cells, index, ...outside.flat()])],
    filter(b) {
      let pool = 0,
        required = 0,
        excluded = 0;
      for (let j = 0; j < cells.length; j++) {
        const i = cells[j];
        pool |= b[i];
        if (size[b[i]] === 1) required |= b[i];
      }
      // A digit absent from the rest of any common house belongs to this run.
      for (let j = 0; j < outside.length; j++) {
        const h = outside[j];
        let rest = 0;
        for (let k = 0; k < h.length; k++) {
          const i = h[k];
          rest |= b[i];
          if (size[b[i]] === 1) excluded |= b[i];
        }
        required |= t.full & ~rest;
      }
      pool &= ~excluded;
      let keep = 0,
        lock = t.full,
        allowed = 0;
      masks: for (let k = 0; k < possible.length; k++) {
        const m = possible[k];
        if ((m & pool) !== m || (m & required) !== required || !(codes[k] & b[index])) continue;
        for (let j = 0; j < cells.length; j++) if (!(b[cells[j]] & m)) continue masks;
        keep |= m;
        lock &= m;
        allowed |= codes[k];
      }
      if (!keep) return false;
      for (let j = 0; j < cells.length; j++) if (!(b[cells[j]] &= keep)) return false;
      if (lock) {
        for (let j = 0; j < outside.length; j++) {
          const h = outside[j];
          for (let k = 0; k < h.length; k++) if (!(b[h[k]] &= ~lock)) return false;
        }
      }
      b[index] = allowed;
      return true;
    },
  };
}

// Find one maximum-size disjoint cover with small subset DP. Overlapping
// lines are legal. A house can count any subset, each cell at most once.
function cover(house: number[], runs: Run[]) {
  const choices = new Map<number, Run[]>([[0, []]]);
  let best = 0;
  for (const r of runs) {
    let mask = 0;
    for (const i of r.cells) {
      const j = house.indexOf(i);
      if (j >= 0) mask |= 1 << j;
    }
    if (!mask || size[mask] !== r.cells.length) continue;
    for (const [used, parts] of choices) {
      const next = used | mask;
      if (mask & used || choices.has(next)) continue;
      choices.set(next, [...parts, r]);
      if (size[next] > size[best]) best = next;
    }
  }
  return choices.get(best)!;
}

function balance(house: number[], runs: Run[], t: Table): Rule | undefined {
  const parts = cover(house, runs);
  const used = parts.flatMap((r) => r.cells);
  if (used.length < 4) return;
  const rest = house.filter((i) => !used.includes(i));
  const terms = [...new Set(parts.map((r) => r.total))].map((total) => ({
    ...total,
    weight: parts.filter((r) => r.total === total).length,
  }));
  const possible = t.bySize[rest.length],
    target = t.sums[t.full];
  const lo = new Uint16Array(terms.length),
    hi = lo.slice();
  return {
    cells: [...house, ...terms.map((r) => r.index)],
    filter(b) {
      let min = 0,
        max = 0;
      for (let j = 0; j < terms.length; j++) {
        const term = terms[j],
          m = b[term.index];
        min += lo[j] = (digit(low(m)) + term.min - 1) * term.weight;
        max += hi[j] = (m >= 32768 ? term.max : digit(m) + term.min - 1) * term.weight;
      }
      let pool = 0,
        required = 0,
        taken = 0,
        claimed = 0;
      for (let j = 0; j < rest.length; j++) {
        const i = rest[j];
        pool |= b[i];
        if (size[b[i]] === 1) required |= b[i];
      }
      for (let j = 0; j < used.length; j++) {
        const i = used[j];
        taken |= b[i];
        if (size[b[i]] === 1) claimed |= b[i];
      }
      required |= t.full & ~taken;
      pool &= ~claimed;
      let small = target + 1,
        big = -1,
        keep = 0,
        lock = t.full;
      for (let j = 0; j < possible.length; j++) {
        const m = possible[j];
        if ((m & pool) === m && (m & required) === required) {
          const sum = t.sums[m];
          if (sum + min > target || sum + max < target) continue;
          small = Math.min(sum, small);
          big = Math.max(sum, big);
          keep |= m;
          lock &= m;
        }
      }
      if (big < 0) return false;
      for (let j = 0; j < rest.length; j++) if (!(b[rest[j]] &= keep)) return false;
      if (lock) for (let j = 0; j < used.length; j++) if (!(b[used[j]] &= ~lock)) return false;
      for (let j = 0; j < terms.length; j++) {
        const term = terms[j],
          lower = target - max + hi[j] - big,
          upper = target - min + lo[j] - small;
        let valid = 0;
        for (let m = b[term.index]; m; m &= m - 1) {
          const d = low(m),
            s = digit(d) + term.min - 1;
          if (s * term.weight <= upper && (d >= 32768 ? term.max : s) * term.weight >= lower) valid |= d;
        }
        if (!(b[term.index] = valid)) return false;
      }
      return true;
    },
  };
}

// A 16-bit domain stores the first fifteen sums individually. The top
// bit collects all larger sums. Check those sums exactly as runs finish.
function exact(runs: number[][], total: Total): Rule {
  return {
    cells: [total.index, ...runs.flat()],
    filter(b: Board) {
      if (!(b[total.index] & 32768)) return true;
      let known = 0;
      segments: for (let j = 0; j < runs.length; j++) {
        const run = runs[j];
        let sum = 0;
        for (let k = 0; k < run.length; k++) {
          const i = run[k];
          if (size[b[i]] !== 1) continue segments;
          sum += digit(b[i]);
        }
        if (known && known !== sum) return false;
        known = sum;
      }
      return true;
    },
  };
}

export function sumNetwork(p: Puzzle, rules: Rule[], offset: number) {
  if (p.n > 9 || p.chaos || p.fill || p.field || p.route || !rules.some((r) => r.runs)) return;
  const houses = rules.filter((r) => r.house && r.cells.length === p.n).map((r) => r.cells);
  // A short AllDifferent also guarantees a distinct run. Only complete
  // houses can supply the fixed total used by balance and connect.
  const groups = rules.filter((r) => r.distinct).map((r) => r.cells);
  const lines = rules.filter(
    (r) =>
      r.runs &&
      r.runs.length >= 2 &&
      r.runs.every((g) => new Set(g).size === g.length && groups.some((h) => g.every((i) => h.includes(i)))),
  );
  if (lines.length < 2) return;
  const t = table(p.n);
  const slots: number[] = [],
    parts: Run[] = [];
  const schedule = rules.filter((r) => !lines.includes(r));
  for (const r of lines) {
    const min = Math.max(...r.runs!.map((g) => (g.length * (g.length + 1)) / 2));
    const max = Math.min(...r.runs!.map((g) => (g.length * (2 * p.n + 1 - g.length)) / 2));
    if (min > max) {
      schedule.push(r);
      continue;
    }
    const total = { min, max, index: offset + slots.length };
    slots.push((1 << Math.min(16, max - min + 1)) - 1);
    for (const cells of r.runs!) {
      const run = { cells, total };
      parts.push(run);
      schedule.push(connect(run, houses, t));
    }
    if (max - min >= 16) schedule.push(exact(r.runs!, total));
  }
  for (const h of houses) {
    const extra = balance(h, parts, t);
    if (extra) schedule.push(extra);
  }
  return { slots, schedule };
}
