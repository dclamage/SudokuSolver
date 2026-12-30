import { fillLabels, fillQuantity } from "./fillomino.js";
import { edgesOf, type Edge } from "./chaos.js";
import { Engine } from "./engine.js";
import { range, type Puzzle } from "./model.js";
import { type Board, type Rule, digit } from "./rules.js";
import { normalizeRegions, RegionPlan, regionOffset, type RegionProbe, unplaced } from "./region-plan.js";
import { localShapes, type LocalRequest } from "./region-shapes.js";

export interface RegionRequest extends LocalRequest {
  level: "local" | "tiling" | "joint";
  cap: number;
  prove: boolean;
}
export interface RegionResult {
  reason?: string;
  count: number;
  capped: boolean;
  // 1 together only, 2 apart only, 3 both, 0 unresolved.
  states: number[];
  freq: number[];
  edges: { pair: Edge; state: number; joined: number }[];
  examples: { area: number[]; regions?: number[]; digits?: number[] }[];
  masks: number[];
}

export function regionRule(p: Puzzle, probe: RegionProbe): Rule {
  if (p.fill) return fillQuantity(p.n, probe.a, [probe.b], probe.same, 1, 1, false);
  const offset = regionOffset(p),
    a = offset + probe.a,
    b = offset + probe.b;
  return {
    cells: [a, b],
    regionProbe: probe,
    filter(board) {
      if (board[a] === unplaced && board[b] === unplaced) return true;
      return (board[a] === board[b]) === probe.same;
    },
  };
}

// Membership is known as soon as either of two cells has been placed,
// since region choices always place the entire shape at once.
export function regionQuantity(
  p: Puzzle,
  anchor: number,
  cells: number[],
  same: boolean,
  lo: number,
  hi: number,
  negate: boolean,
): Rule {
  if (p.fill) return fillQuantity(p.n, anchor, cells, same, lo, hi, negate);
  const off = regionOffset(p),
    center = anchor + off;
  const vars = cells.map((i) => i + off);
  return {
    cells: [...new Set([center, ...vars])],
    filter(board) {
      const a = board[center];
      let min = 0,
        max = 0;
      for (const i of vars) {
        const v = board[i];
        if (i !== center && a === unplaced && v === unplaced) max++;
        else if ((v === a) === same) {
          min++;
          max++;
        }
      }
      return negate ? min < lo || max > hi : max >= lo && min <= hi;
    },
  };
}

// Count unlabeled full partitions without assigning any digits. All digit
// links, including zipper counts, are deferred to the joint check.
function tilings(
  p: Puzzle,
  plan: RegionPlan,
  limit: number,
  visit?: (labels: number[]) => void,
  probe?: RegionProbe,
) {
  const off = regionOffset(p),
    m = p.n * p.n;
  const board = new Uint16Array(off + m).fill((1 << p.n) - 1);
  board.fill(unplaced, off);
  let found = 0;
  function search(b: Board) {
    const next = plan.choices(b, probe);
    if (!next) {
      found++;
      if (visit) visit(Array.from(b.subarray(off), digit));
      return;
    }
    const tmp = b.slice();
    for (const shape of next.options) {
      tmp.set(b);
      plan.place(tmp, next.label, shape);
      search(tmp);
      if (found >= limit) break;
    }
  }
  search(board);
  return found;
}

function state(count: number, joined: number, capped: boolean) {
  if (joined && joined < count) return 3;
  if (!count || capped) return 0;
  return joined ? 1 : 2;
}

export function analyzeRegions(p: Puzzle, q: RegionRequest): RegionResult {
  if (!p.chaos && !(p.fill && q.level === "joint")) throw Error("Enable unknown regions first.");
  const n = p.n,
    m = n * n,
    off = regionOffset(p),
    a = q.anchor;
  if (q.level === "local") {
    const { count, freq, examples, reason } = localShapes(p, q);
    return {
      count,
      reason,
      capped: false,
      states: freq.map((k) => state(count, k, false)),
      freq,
      edges: [],
      examples: examples.map((area) => ({ area })),
      masks: [],
    };
  }
  if (!Number.isInteger(q.cap) || q.cap < 1 || q.cap > 10000) throw Error("Choose a limit from 1 to 10,000.");
  const e = q.level === "joint" ? new Engine(p) : undefined;
  const masks: number[] = [];
  const shapes = q.level === "tiling" ? new RegionPlan(p, true) : undefined;
  const pairs = edgesOf(n);
  const all = range(m),
    freq = all.map(() => 0),
    joins = pairs.map(() => 0);
  const examples: RegionResult["examples"] = [];
  let count = 0,
    capped = false;
  const record = (labels: number[], solution?: number[]) => {
    if (count >= q.cap) {
      capped = true;
      return;
    }
    count++;
    for (const i of all) if (labels[i] === labels[a]) freq[i]++;
    for (let k = 0; k < pairs.length; k++) if (labels[pairs[k][0]] === labels[pairs[k][1]]) joins[k]++;
    if (examples.length < 12)
      examples.push({
        area: all.filter((i) => labels[a] === labels[i]),
        regions: normalizeRegions(labels),
        digits: solution?.slice(0, m),
      });
  };
  if (shapes) tilings(p, shapes, q.cap + 1, record);
  else if (e) {
    const domains = e.root.slice();
    if (e.propagate(domains)) masks.push(...domains.subarray(0, m));
    const s = e.search(q.cap, q.cap);
    for (const sol of s.samples) record(p.fill ? fillLabels(n, sol) : sol.slice(off), sol);
    capped = s.capped;
  }
  const cache = new Map<number, number>();
  function support(i: number, j: number, k: number) {
    const known = state(count, k, capped);
    if (known || !q.prove || !count) return known;
    if (i === j) return 1;
    const key = Math.min(i, j) * m + Math.max(i, j);
    const prior = cache.get(key);
    if (prior !== undefined) return prior;
    const probe = { a: i, b: j, same: !k };
    const far =
      Math.abs((i % n) - (j % n)) + Math.abs(Math.floor(i / n) - Math.floor(j / n)) >= (p.fill?.max ?? n);
    const exists =
      !(far && probe.same) &&
      (shapes
        ? tilings(p, shapes, 1, undefined, probe) > 0
        : new Engine(p, [...e!.rules, regionRule(p, probe)]).firstAnswer().length > 0);
    const result = exists ? 3 : k ? 1 : 2;
    cache.set(key, result);
    return result;
  }
  return {
    count,
    capped,
    freq,
    examples,
    masks: shapes ? [] : masks,
    states: freq.map((k, i) => support(a, i, k)),
    edges: pairs.map((pair, k) => ({ pair, state: support(pair[0], pair[1], joins[k]), joined: joins[k] })),
  };
}
