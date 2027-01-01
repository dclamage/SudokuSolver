import { FillSearch } from "./fill-search.js";
import { fillLabels, fillQuantity } from "./fillomino.js";
import { markValue, regionRays, type RegionBrush } from "./region-clues.js";
import { edgesOf, type Edge } from "./chaos.js";
import { Engine } from "./engine.js";
import { range, type Puzzle } from "./model.js";
import { type Board, type Rule, digit, bit } from "./rules.js";
import { normalizeRegions, RegionPlan, regionOffset, type RegionProbe, unplaced } from "./region-plan.js";
import { localShapes, type LocalRequest } from "./region-shapes.js";

export interface RegionRequest extends LocalRequest {
  level: "local" | "tiling" | "joint";
  cap: number;
  prove: boolean;
  brush?: RegionBrush;
}
export interface RegionResult {
  reason?: string;
  // Number of observed solutions retained by a new mark. Occupied cells are skipped.
  retained?: number[];
  possibleMarks?: boolean[];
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

// A layout can admit a very expensive digit search even when another
// partition gives an immediate witness. Spread short attempts across
// the available shapes before committing to an unbounded proof.
function probeAnswer(p: Puzzle, base: Engine, rule: Rule) {
  const test = new Engine(p, [...base.rules, rule]);
  const probe = rule.regionProbe;
  if (probe && p.n >= 7) {
    for (const pivot of [0, 1, 0.5, 0.25, 0.75, 0.125, 0.625, 0.375, 0.875]) {
      probe.pivot = pivot;
      const trial = test.boundedSearch(0, 1, 180);
      if (trial) return trial.solution;
    }
    probe.pivot = 0;
  }
  return test.firstAnswer();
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
  const e = q.level === "joint" && !p.fill ? new Engine(p) : undefined;
  const masks: number[] = [];
  const shapes = q.level === "tiling" ? new RegionPlan(p, true) : undefined;
  const pairs = edgesOf(n);
  const all = range(m),
    freq = all.map(() => 0),
    joins = pairs.map(() => 0);
  const examples: RegionResult["examples"] = [];
  let count = 0,
    capped = false;
  const brush = q.level === "joint" && p.chaos ? q.brush : undefined;
  const rays = brush
    ? all.map((i) => (p.chaos?.marks?.some((m) => m.at === i) ? undefined : regionRays(n, i, brush)))
    : undefined;
  const retained = rays?.map((r) => (r ? 0 : -1));
  const record = (labels: number[], solution?: number[]) => {
    if (count >= q.cap) {
      capped = true;
      return;
    }
    count++;
    if (rays && retained && brush && solution)
      for (const i of all) {
        const path = rays[i];
        if (path && solution[i] === markValue(path, brush.include, labels)) retained[i]++;
      }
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
  else if (p.fill) {
    const s = new FillSearch(p).search(q.cap, q.cap);
    for (const sol of s.samples) record(fillLabels(n, sol), sol);
    capped = s.capped;
  } else if (e) {
    const domains = e.root.slice();
    if (e.propagate(domains)) masks.push(...domains.subarray(0, m));
    const s = e.search(q.cap, q.cap);
    for (const sol of s.samples) record(sol.slice(off), sol);
    capped = s.capped;
  }
  let possibleMarks: boolean[] | undefined;
  if (capped && count && q.prove && e && brush && rays && retained) {
    // Reuse the public shape catalog. Choosing the clue's whole region
    // first fixes the length on every ray, even before the other regions
    // are named. One witness may prove several other placements too.
    possibleMarks = retained.map((k) => k > 0);
    for (const i of all) {
      const path = rays[i];
      if (!path || possibleMarks[i]) continue;
      const rule: Rule = {
        cells: [i, off + i],
        regionProbe: { a: i, b: i, same: true },
        filter(b) {
          if (b[off + i] === unplaced) return true;
          const total = markValue(path, brush.include, b, off);
          return !!total && !!(b[i] &= bit(total));
        },
      };
      const witness = probeAnswer(p, e, rule);
      if (!witness.length) continue;
      for (const j of all) {
        const other = rays[j];
        if (other && witness[j] === markValue(other, brush.include, witness, off)) possibleMarks[j] = true;
      }
    }
  }
  // A witness for one question can settle many others. Keep this
  // evidence separate from the frequencies in the original sample.
  const checking = q.prove && capped && !brush;
  const observed = new Uint8Array(checking ? m * m : 0);
  function remember(labels: number[]) {
    for (const j of all) observed[a * m + j] |= labels[a] === labels[j] ? 1 : 2;
    for (const [i, j] of pairs) observed[i * m + j] |= labels[i] === labels[j] ? 1 : 2;
  }
  function find(probe: RegionProbe) {
    if (shapes) return tilings(p, shapes, 1, remember, probe) > 0;
    const sample = p.fill
      ? new FillSearch(p, [{ anchor: probe.a, cells: [probe.b], lo: 1, hi: 1, negate: !probe.same }]).search(
          0,
          1,
        ).solution
      : probeAnswer(p, e!, regionRule(p, probe));
    if (!sample.length) return false;
    remember(p.fill ? fillLabels(n, sample) : sample.slice(off));
    return true;
  }
  const cache = new Map<number, number>();
  function support(i: number, j: number, k: number) {
    const known = state(count, k, capped);
    // Rings and memberships have different hypotheses. A ring preview
    // should not wait for exhaustive proofs of every border on the grid.
    if (known || !q.prove || brush || !count) return known;
    if (i === j) return 1;
    const key = Math.min(i, j) * m + Math.max(i, j);
    const prior = cache.get(key);
    if (prior !== undefined) return prior;
    const probe = { a: i, b: j, same: !k };
    const far =
      Math.abs((i % n) - (j % n)) + Math.abs(Math.floor(i / n) - Math.floor(j / n)) >= (p.fill?.max ?? n);
    const exists = !(far && probe.same) && (!!(observed[i * m + j] & (probe.same ? 1 : 2)) || find(probe));
    const result = exists ? 3 : k ? 1 : 2;
    cache.set(key, result);
    return result;
  }
  // Distant cells often force intervening cells into the same region.
  const order = checking ? all.slice() : all;
  if (checking) {
    const distances = all.map(
      (i) => Math.abs((i % n) - (a % n)) + Math.abs(Math.floor(i / n) - Math.floor(a / n)),
    );
    order.sort((i, j) => distances[j] - distances[i]);
  }
  const states: number[] = [];
  for (const j of order) states[j] = support(a, j, freq[j]);
  return {
    count,
    capped,
    freq,
    examples,
    masks: shapes ? [] : masks,
    retained,
    possibleMarks,
    states,
    edges: pairs.map((pair, k) => ({ pair, state: support(pair[0], pair[1], joins[k]), joined: joins[k] })),
  };
}
