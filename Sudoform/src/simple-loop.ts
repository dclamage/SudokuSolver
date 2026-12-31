import type { Puzzle } from "./model.js";
import { edgeId, emptyRoute, routeEdges, type Route } from "./route.js";
import type { Search } from "./engine.js";

export function simpleRoute(n: number): Route {
  return { ...emptyRoute(n), cover: "open" };
}

// The frontier encodes only ordinary orthogonal steps. A richer puzzle
// still uses the general route solver, including all authored conditions.
export function simpleLoop(p: Puzzle) {
  const r = p.route;
  return (
    !!r &&
    r.kind === "loop" &&
    r.cover === "open" &&
    !r.digits &&
    !p.field &&
    !p.exterior &&
    !p.chaos &&
    !p.fill &&
    !p.elements.some((e) => e.linked) &&
    !r.diagonal &&
    !r.induced &&
    !r.portals?.length &&
    !r.doors?.length &&
    !r.grapes?.length &&
    !r.marks.some(Boolean)
  );
}

export const color = (i: number, n: number) => ((Math.floor(i / n) + (i % n)) & 1 ? -1 : 1);
export const balance = (p: Puzzle) =>
  p.route!.cells.reduce((s, v, i) => (v === 2 ? s : s + color(i, p.n)), 0);

const exhausted = Symbol("loop budget");
const closed = -1,
  invalid = -2;
const down = 1,
  right = 2;

export interface LoopResult extends Search {
  masks: number[];
  frequency: number[];
  // Each entry is the count after toggling just this cell, saturated at cap + 1.
  edits: number[];
}

// Process the grid in reading order. A row frontier contains n+1 slots.
// Each unfinished path crosses it twice. Planarity makes these pairs
// properly nested, so two bits per slot (empty, open, close) suffice.
// Use arithmetic on numbers for the high slots of 15×15 and 16×16 grids.
export function loopCounts(
  p: Puzzle,
  cap: number,
  mode: "count" | "edges" | "edits",
  samples = 1,
  budget = 500000,
): LoopResult | undefined {
  if (!simpleLoop(p) || !Number.isSafeInteger(cap) || cap < 1 || cap > 10000000) return;
  const { n } = p,
    r = p.route!,
    m = n * n;
  const open = r.cells.map((v) => v !== 2);
  const edges = routeEdges(n, r);
  const east = new Int16Array(m).fill(-1),
    south = east.slice();
  const required = new Uint8Array(m),
    allowed = new Uint8Array(m);
  const must = new Set(r.links.map(([a, b]) => edgeId(a, b)));
  const never = new Set([...r.walls, ...r.blocked].map(([a, b]) => edgeId(a, b)));
  for (let k = 0; k < edges.length; k++) {
    const [a, b] = edges[k];
    const dir = b === a + 1 ? right : down;
    (dir === right ? east : south)[a] = m + k;
    if (!never.has(edgeId(a, b))) allowed[a] |= dir;
    if (must.has(edgeId(a, b))) required[a] |= dir;
  }
  const weights = Array.from({ length: n + 1 }, (_, i) => 4 ** i);
  const suffix = Array.from({ length: m }, () => new Map<number, number>());
  let visits = 0;
  // Output slots are down, right. Only a cell with one incoming
  // connection can have two transitions. Reuse the scratch outputs.
  let second = invalid,
    bits = 0;
  function move(i: number, s: number, visit: boolean) {
    const x = i % n,
      w = weights[x];
    second = invalid;
    bits = 0;
    if (s === closed) return visit || required[i] ? invalid : closed;
    const pair = (s / w) & 15,
      a = pair & 3,
      b = pair >> 2;
    const rest = s - pair * w;
    let next = rest;
    if (!visit) {
      if (pair) return invalid;
    } else if (!pair) {
      next += 9 * w;
      bits = down | right;
    } else if (!a || !b) {
      const plug = (a || b) * w;
      if (allowed[i] & right && !(required[i] & down)) {
        bits = right;
        next += 4 * plug;
        if (allowed[i] & down && !required[i]) second = rest + plug;
      } else {
        bits = down;
        next += plug;
      }
    } else if (a === 1 && b === 2) {
      // The two ends already belong to one path. Closing it is legal
      // only with no other paths and no open cells left in the suffix.
      if (rest || required[i]) return invalid;
      return closed;
    } else if (a === b) {
      // Joining two starts or two ends flips the inner end's mate.
      const step = a === 1 ? 1 : -1;
      let depth = 1;
      for (let j = a === 1 ? x + 2 : x - 1; j >= 0 && j <= n; j += step) {
        const plug = (s / weights[j]) & 3;
        if (!plug) continue;
        depth += plug === a ? 1 : -1;
        if (!depth) {
          next -= step * weights[j];
          break;
        }
      }
    }
    if (bits & ~allowed[i] || required[i] & ~bits) return invalid;
    return x === n - 1 ? next * 4 : next;
  }
  const ceiling = cap + 1;
  function ways(i: number, s: number): number {
    if (s === invalid) return 0;
    if (i === m) return Number(s === closed);
    const prior = suffix[i].get(s);
    if (prior !== undefined) return prior;
    if (++visits > budget) throw exhausted;
    const first = move(i, s, open[i]),
      other = second;
    let count = ways(i + 1, first);
    if (other !== invalid && count < ceiling) count = Math.min(ceiling, count + ways(i + 1, other));
    suffix[i].set(s, count);
    return count;
  }

  try {
    const length = m + edges.length;
    const total = mode === "edits" || !balance(p) ? ways(0, 0) : 0;
    const masks = Array<number>(length).fill(0);
    const frequency = Array<number>(length * 16).fill(0);
    const edits: number[] = [];
    const examples: number[][] = [];
    for (let rank = 0; rank < Math.min(samples, cap, total); rank++) {
      const out = Array<number>(length).fill(2);
      let s = 0,
        skip = rank;
      for (let i = 0; i < m; i++) {
        if (open[i]) out[i] = 1;
        const first = move(i, s, open[i]),
          other = second;
        let choice = bits;
        const count = ways(i + 1, first);
        s = first;
        if (skip >= count) {
          skip -= count;
          s = other;
          choice = down;
        }
        if (choice & down) out[south[i]] = 1;
        if (choice & right) out[east[i]] = 1;
      }
      examples.push(out);
    }
    function add(variable: number, yes: boolean, amount: number) {
      if (variable < 0 || !amount) return;
      masks[variable] |= yes ? 1 : 2;
      const at = variable * 16 + (yes ? 0 : 1);
      frequency[at] = Math.min(cap, frequency[at] + amount);
    }
    if (mode === "edits" || (mode === "edges" && total)) {
      // Multiply the number of prefixes by the number of suffixes at
      // each step. A single changed transition tests a whole new puzzle.
      let prefixes = new Map([[0, 1]]);
      for (let i = 0; i < m; i++) {
        const next = new Map<number, number>();
        let changed = 0;
        add(i, open[i], total);
        for (const [s, before] of prefixes) {
          if (++visits > budget) throw exhausted;
          if (mode === "edits" && changed < ceiling && r.cells[i] !== 1) {
            const first = move(i, s, !open[i]),
              other = second;
            changed = Math.min(ceiling, changed + before * (ways(i + 1, first) + ways(i + 1, other)));
          }
          const first = move(i, s, open[i]),
            other = second,
            mask = bits;
          for (let j = 0; j < (other === invalid ? 1 : 2); j++) {
            const t = j ? other : first;
            if (t === invalid) continue;
            const after = total ? ways(i + 1, t) : 0;
            if (!after && mode !== "edits") continue;
            const choice = j ? down : mask;
            add(south[i], !!(choice & down), before * after);
            add(east[i], !!(choice & right), before * after);
            next.set(t, Math.min(ceiling, (next.get(t) ?? 0) + before));
          }
        }
        if (mode === "edits") edits.push(changed);
        prefixes = next;
      }
    }
    return {
      count: Math.min(total, cap),
      capped: total > cap,
      visits,
      solution: examples[0] ?? [],
      samples: examples,
      masks,
      frequency,
      edits,
    };
  } catch (error) {
    if (error !== exhausted) throw error;
    return;
  }
}
