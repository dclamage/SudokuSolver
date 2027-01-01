import type { Edge } from "./chaos.js";
import { paintMarkers } from "./draft-markers.js";
import { Engine } from "./engine.js";
import type { MarkerOption } from "./marker-budget.js";
import { enabled, type Puzzle } from "./model.js";
import { bit } from "./rules.js";
import { withUndecided } from "./undecided.js";

// A short lexical sample often contains very similar marker counts.
// Try other Latin grids near that sample. Row and column trades exchange
// a cycle of values, so neither line loses a symbol. The ordinary solver
// verifies every proposed result, including any givens and variant rules.
export function markerExamples(
  p: Puzzle,
  family: string,
  base: Engine,
  open: Edge[],
  options: MarkerOption[][],
  seeds: number[][],
  min: number,
  max: number,
  accept: (s: number[]) => void,
) {
  const n = p.n,
    length = n * n;
  if (
    !enabled(p).rows ||
    !enabled(p).columns ||
    base.root.length !== length ||
    !seeds.length ||
    open.length < 12
  )
    return;
  const packed = new Uint8Array(open.length * (n + 1) * (n + 1));
  for (let i = 0; i < open.length; i++) {
    const choices = options[i];
    for (let a = 1; a <= n; a++)
      for (let b = 1; b <= n; b++) {
        let kinds = 0;
        for (let k = 0; k < choices.length; k++) if (choices[k].masks[a] & bit(b)) kinds |= k ? 2 : 1;
        packed[(i * (n + 1) + a) * (n + 1) + b] = kinds;
      }
  }
  function score(values: Uint8Array) {
    let lo = 0,
      hi = 0,
      miss = 0;
    for (let i = 0; i < open.length; i++) {
      const pair = open[i];
      const v = packed[(i * (n + 1) + values[pair[0]]) * (n + 1) + values[pair[1]]];
      if (!v) miss++;
      if (v === 2) lo++;
      if (v & 2) hi++;
    }
    return miss + Math.max(0, lo - max, min - hi);
  }
  const board = base.root.slice();
  const used = new Set<string>();
  let tries = 0;
  function check(values: Uint8Array) {
    for (let i = 0; i < length; i++) {
      const m = bit(values[i]);
      if (!(base.root[i] & m)) return;
      board[i] = m;
    }
    tries++;
    if (!base.propagate(board)) return;
    const key = values.join(",");
    if (used.has(key)) return;
    used.add(key);
    accept(Array.from(values));
  }
  // A grid with every mark removed is a useful starting point for a
  // sparse design. Failure here does not constrain the real search.
  if (max * 5 < open.length) {
    const blank = withUndecided(p, family, []);
    const bare = new Engine(blank).boundedSearch(15, 16, 4000);
    if (bare?.samples.length) seeds = bare.samples;
    // A single positive mark changes the negative rule on just one
    // edge. Try a few well-separated locations directly. An ordinary
    // negative puzzle can be much easier than the joint search.
    if (min === 1 && max === 1) {
      const mid = Math.floor(n / 2);
      const first = open.findIndex(([x, y]) => x === mid && y === x + 1);
      const step = Math.max(1, Math.floor(open.length / 6));
      let remaining = 10000;
      for (let j = 0; j < 6 && remaining > 0; j++) {
        const i = (Math.max(0, first) + j * step) % open.length;
        for (let k = 1; k < options[i].length && remaining > 0; k++) {
          const q = paintMarkers(blank, family, [{ cells: open[i], brush: options[i][k].id }]);
          const e = new Engine(q);
          const answer = e.boundedSearch(0, 1, 1100)?.solution;
          remaining -= Math.max(150, e.visits);
          if (answer?.length) {
            const values = Uint8Array.from(answer);
            if (!score(values)) check(values);
            if (used.size) return;
          }
        }
      }
    }
  }
  let values = new Uint8Array(length),
    trial = values.slice();
  const side = Math.sqrt(n);
  let state = 3291;
  const pick = (k: number) => (state = (state * 16807) % 2147483647) % k;
  for (let pass = 0; pass < Math.min(16, seeds.length) && used.size < 16 && tries < 256; pass++) {
    values.set(seeds[pass]);
    let prev = score(values);
    if (!prev) check(values);
    const square = Number.isInteger(side);
    for (let round = 0; round < 1024 && used.size < 16 && tries < 256; round++) {
      trial.set(values);
      const a = pick(n),
        b = square ? a - (a % side) + ((a + 1 + pick(side - 1)) % side) : (a + 1 + pick(n - 1)) % n;
      if (round % 4 === 0) {
        const x = a + 1,
          y = 1 + ((a + 1 + pick(n - 1)) % n);
        for (let i = 0; i < length; i++) trial[i] = values[i] === x ? y : values[i] === y ? x : values[i];
      } else if (round % 4 === 3 && square) {
        const step = pick(2) ? n : 1,
          delta = n + 1 - step;
        for (let j = 0; j < side; j++)
          for (let k = 0; k < n; k++) {
            const x = ((a % side) * side + j) * step + k * delta;
            const y = ((b % side) * side + j) * step + k * delta;
            trial[x] = values[y];
            trial[y] = values[x];
          }
      } else {
        const step = round % 4 === 1 ? n : 1,
          delta = n + 1 - step;
        const first = pick(n);
        let j = first,
          remaining = n;
        do {
          const x = a * step + j * delta,
            y = b * step + j * delta;
          trial[x] = values[y];
          trial[y] = values[x];
          j = 0;
          while (j < n && values[a * step + j * delta] !== values[y]) j++;
        } while (j !== first && j < n && --remaining > 0);
      }
      const cost = score(trial);
      if (cost === 0) check(trial);
      if (cost <= prev || !pick(100)) {
        const temp = values;
        values = trial;
        trial = temp;
        prev = cost;
      }
    }
  }
}
