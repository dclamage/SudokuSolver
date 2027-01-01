import { FillSearch } from "./fill-search.js";
import { range, type Puzzle } from "./model.js";

// Wide sizes are stored as actual numbers. Only the first 16 have a
// corresponding bit in the digit overlay used on smaller grids.
export interface FillCandidates {
  masks: number[];
  frequency: number[];
  fillSizes?: number[][];
  fillPending?: number[];
  pending?: number[];
  counting?: number[];
}

export function fillCounts(p: Puzzle, samples: number[][], cap: number): FillCandidates {
  const max = p.fill!.max,
    stride = Math.max(16, max);
  const frequency = new Array(p.givens.length * stride).fill(0);
  for (const answer of samples)
    for (let i = 0; i < answer.length; i++) {
      const k = i * stride + answer[i] - 1;
      if (frequency[k] < cap) frequency[k]++;
    }
  return display(p, frequency);
}

function display(p: Puzzle, frequency: number[], open?: Uint8Array): FillCandidates {
  const max = p.fill!.max,
    stride = Math.max(16, max);
  const cells = range(p.givens.length);
  const masks = cells.map(() => 0);
  const result: FillCandidates = { masks, frequency };
  if (max > 16) {
    result.fillSizes = cells.map(() => []);
    if (open) result.fillPending = cells.map(() => 0);
  } else if (open) {
    result.pending = cells.map(() => 0);
    result.counting = cells.map(() => 0);
  }
  for (const i of cells)
    for (let d = 1; d <= max; d++) {
      const j = i * stride + d - 1;
      if (frequency[j]) {
        if (d <= 16) masks[i] |= 1 << (d - 1);
        result.fillSizes?.[i].push(d);
      }
      if (open?.[j]) {
        if (result.fillPending) result.fillPending[i]++;
        else if (frequency[j]) result.counting![i] |= 1 << (d - 1);
        else {
          result.pending![i] |= 1 << (d - 1);
          masks[i] |= 1 << (d - 1);
        }
      }
    }
  return result;
}

// Reflections and rotations preserve counts only when the clues, public
// edges, and the selected answer positions transform onto themselves.
function symmetries(p: Puzzle, selected?: Uint32Array) {
  const { n, givens } = p,
    total = n * n;
  const sides = new Int8Array(total * total);
  for (const [a, b] of p.fill!.joins) sides[a * total + b] = sides[b * total + a] = 1;
  for (const [a, b] of p.fill!.borders) sides[a * total + b] = sides[b * total + a] = -1;
  const groups = new Uint8Array(total);
  if (selected) for (const i of selected) groups[i] = 1;
  const masks = p.givenMarks?.center;
  if (p.givenMarks?.largeSizes) return [];
  const maps: number[][] = [];
  for (let k = 1; k <= 7; k++) {
    const map = range(total).map((i) => {
      let x = i % n,
        y = Math.floor(i / n);
      if (k & 1) [x, y] = [y, x];
      if (k & 2) x = n - 1 - x;
      if (k & 4) y = n - 1 - y;
      return y * n + x;
    });
    if (
      map.every((j, i) => givens[i] === givens[j] && masks?.[i] === masks?.[j] && groups[i] === groups[j]) &&
      p.fill!.joins.every(([a, b]) => sides[map[a] * total + map[b]] === 1) &&
      p.fill!.borders.every(([a, b]) => sides[map[a] * total + map[b]] === -1)
    )
      maps.push(map);
  }
  return maps;
}

// Exhaust small spaces once. For large spaces each witness can settle
// several cells, but two searches can find the very same partition.
export function fillCandidates(
  p: Puzzle,
  cap: number,
  priority = 0,
  progress?: (result: FillCandidates) => void,
  selected?: Uint32Array,
) {
  if (!p.fill || !Number.isInteger(cap) || cap < 1 || cap > 10000)
    throw Error("Choose a Fillomino cap from 1 to 10,000.");
  const max = p.fill.max,
    stride = Math.max(16, max),
    total = p.givens.length;
  const engine = new FillSearch(p, [], selected);
  const root = engine.prepareSizes();
  if (!root.includes(1)) return fillCounts(p, [], cap);
  const sampleLimit = Math.min(1024, Math.max(64, cap));
  const initial = engine.boundedSearch(sampleLimit, sampleLimit, 4000);
  if (initial && !initial.capped && (!selected || !initial.count)) return fillCounts(p, initial.samples, cap);
  const frequency = new Array(total * stride).fill(0);
  const open = new Uint8Array(frequency.length);
  const bound = Math.min(max, total);
  for (let i = 0; i < total; i++) for (let d = 0; d < bound; d++) open[i * stride + d] = root[i * bound + d];
  const maps = symmetries(p, selected);
  function finish(i: number, d: number, count: number) {
    const j = i * stride + d - 1;
    frequency[j] = count;
    open[j] = 0;
    for (let k = 0; k < maps.length; k++) {
      const t = maps[k][i] * stride + d - 1;
      frequency[t] = count;
      open[t] = 0;
    }
  }
  const seen = new Set<string>();
  const projected = selected ? new Uint16Array(selected.length) : undefined;
  const poolLimit = Math.floor(1500000 / total);
  function record(samples: number[][]) {
    for (const sample of samples) {
      if (cap > 1) {
        if (seen.size >= poolLimit) return;
        // A projected tuple can have many completions. Pool it just
        // once, then directly probe all unproven sizes in hidden cells.
        if (projected && selected)
          for (let j = 0; j < selected.length; j++) projected[j] = sample[selected[j]];
        const key = String.fromCharCode(...(projected ?? sample));
        if (seen.has(key)) continue;
        seen.add(key);
      }
      for (let i = 0; i < total; i++) {
        const j = i * stride + sample[i] - 1;
        if (open[j] && ++frequency[j] === cap) finish(i, sample[i], cap);
      }
    }
  }
  if (initial) record(initial.samples);
  let last = performance.now();
  const start = priority >= 0 && priority < total && Number.isInteger(priority) ? priority : 0;
  for (const budget of [256, 2048, Infinity]) {
    for (let step = 0; step < total; step++) {
      const i = (start + step) % total;
      for (let d = 1; d <= bound; d++) {
        const j = i * stride + d - 1;
        if (!open[j]) continue;
        const r = engine.withSize(i, d, cap - 1, seen.size >= poolLimit ? 0 : Math.min(cap, 64), budget);
        if (r) {
          record(r.samples);
          finish(i, d, r.capped ? cap : r.count);
        }
        if (progress && performance.now() - last > 70) {
          progress(display(p, frequency, open));
          last = performance.now();
        }
      }
    }
  }
  return display(p, frequency);
}
