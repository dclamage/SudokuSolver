import { intentionBounds } from "./intentions.js";
import type { Puzzle } from "./model.js";
import { size } from "./rules.js";

export interface StarChange {
  cell: number;
  region: number;
  swap?: number;
}

interface Index {
  n: number;
  k: number;
  total: number;
  bits: Uint32Array;
}

// Row and column quotas and king contact are independent of the regions.
// A word holds one cell's occupancy in 32 layouts. All cells in that group
// are contiguous, so a single scan can score an entire set of border edits.
function generate(n: number, k: number): Index | undefined {
  const m = n * n;
  let total = 0,
    bits = new Uint32Array(m);
  // Adjacent rows need 2k separated columns. At width 4k-1 they must
  // use exactly the odd columns, leaving every even column empty.
  if (n < 4 * k) return { n, k, total, bits };
  // Keep just one index per worker. The largest supported universe has
  // 479,306 layouts. Larger universes go to the general search.
  if (n > 10 && n !== 4 * k && !(n === 13 && k === 3)) return;
  const full = (1 << n) - 1,
    rows: number[] = [];
  for (let v = 1; v <= full; v++) if (size[v] === k && !(v & (v << 1))) rows.push(v);
  const free = rows.map((v) => full & ~(v | (v << 1) | (v >> 1)));
  const adjacent = free.map((mask) => {
    const list: number[] = [];
    for (let j = 0; j < rows.length; j++) if (!(rows[j] & ~mask)) list.push(j);
    return list;
  });
  const choice = rows.map((_, i) => i);
  const path = new Uint16Array(n);
  // At each depth, a bit in level[j] names a column with j stars.
  const levels = Array.from({ length: n + 1 }, () => new Uint16Array(k + 1));
  levels[0][0] = full;
  function record() {
    const base = (total >>> 5) * m,
      bit = 1 << (total & 31);
    if (base === bits.length) {
      const more = new Uint32Array(bits.length * 2);
      more.set(bits);
      bits = more;
    }
    for (let y = 0; y < n; y++)
      for (let v = path[y]; v; v &= v - 1) bits[base + y * n + 31 - Math.clz32(v & -v)] |= bit;
    total++;
  }
  function visit(depth: number, last: number) {
    const level = levels[depth];
    if (depth === n) {
      if (level[k] === full) record();
      return;
    }
    const remaining = n - depth,
      maximum = (remaining + 1) >> 1;
    const can = last < 0 ? full : free[last];
    // A column needing the maximum on an odd number of remaining
    // rows must receive a star now and on every other row.
    for (let j = 0; j < k - maximum; j++) if (level[j]) return;
    const must = remaining & 1 && k >= maximum ? level[k - maximum] : 0;
    if (must & ~can) return;
    const next = levels[depth + 1],
      options = last < 0 ? choice : adjacent[last];
    for (let a = 0; a < options.length; a++) {
      const id = options[a],
        v = rows[id];
      if (level[k] & v || must & ~v) continue;
      next[0] = level[0] & ~v;
      for (let j = 1; j <= k; j++) next[j] = (level[j] & ~v) | (level[j - 1] & v);
      path[depth] = v;
      visit(depth + 1, id);
    }
  }
  visit(0, -1);
  return { n, k, total, bits };
}

let cached: Index | undefined;
const pop = (v: number) => size[v & 65535] + size[v >>> 16];

// Bucket j contains exactly those layouts with j stars in this area.
// Descending updates keep each incoming cell from counting twice.
function buckets(bits: Uint32Array, base: number, cells: number[], highest: number, bins: Uint32Array) {
  bins.fill(0, 1, highest + 1);
  bins[0] = 0xffffffff;
  for (let t = 0; t < cells.length; t++) {
    const set = bits[base + cells[t]];
    for (let j = Math.min(t + 1, highest); j > 0; j--) bins[j] = (bins[j] & ~set) | (bins[j - 1] & set);
    bins[0] &= ~set;
  }
}

export function starCounts(
  p: Puzzle,
  cap: number,
  changes: StarChange[] = [],
  privateGoals = false,
  sampleLimit = 1,
) {
  const { field: f, n, regions } = p;
  if (
    f?.kind !== "stars" ||
    f.digits ||
    p.route ||
    p.chaos ||
    p.fill ||
    p.exterior ||
    p.elements.some((e) => e.linked)
  )
    return;
  if (changes.length && !f.regions) return;
  const k = f.count;
  const catalog = cached?.n === n && cached.k === k ? cached : generate(n, k);
  if (!catalog) return;
  cached = catalog;
  const { bits, total } = catalog,
    m = n * n;
  const areas = Array.from({ length: n }, () => [] as number[]);
  const clues: number[] = [];
  for (let i = 0; i < m; i++) {
    areas[regions[i]].push(i);
    if (f.clues[i]) clues.push(i);
  }
  const goals = (privateGoals ? (p.intentions ?? []) : []).map((t) => {
    const [lo, hi] = intentionBounds(t);
    return t.mask === 1
      ? { cells: t.cells, lo, hi }
      : { cells: t.cells, lo: t.cells.length - hi, hi: t.cells.length - lo };
  });
  const bins = new Uint32Array(m + 1),
    plus = new Uint32Array(n),
    minus = new Uint32Array(n);
  const frequency = Array<number>(m * 16).fill(0);
  const masks = Array<number>(m).fill(0);
  const examples: number[][] = [];
  const edits = changes.map(() => ({ kept: 0, lost: 0, gained: 0, joint: 0 }));
  let count = 0,
    joint = 0,
    jointAnswer: number[] | undefined;
  function answer(base: number, word: number) {
    const mask = word & -word;
    return Array.from({ length: m }, (_, i) => (bits[base + i] & mask ? 1 : 2));
  }
  for (let word = 0; word * 32 < total; word++) {
    const base = word * m;
    let all = total - word * 32 >= 32 ? -1 : (1 << (total - word * 32)) - 1;
    for (let a = 0; a < clues.length; a++) {
      const i = clues[a],
        v = bits[base + i];
      all &= f.clues[i] === 1 ? v : ~v;
    }
    if (!all) continue;
    let pass = all,
      one = 0,
      two = 0;
    if (f.regions) {
      for (let r = 0; r < n; r++) {
        buckets(bits, base, areas[r], k + 1, bins);
        const ok = bins[k];
        if (changes.length) {
          plus[r] = bins[k + 1];
          minus[r] = bins[k - 1];
          two = (two & ok) | (one & ~ok);
          one = (one & ok) | (pass & ~ok);
        }
        pass &= ok;
        if (!(pass | one | two)) break;
      }
    }
    if (!(pass | two)) continue;
    let intended = all;
    for (let t = 0; t < goals.length; t++) {
      const { cells, lo, hi } = goals[t];
      const upper = Math.min(hi, n * k);
      buckets(bits, base, cells, upper, bins);
      let matches = 0;
      for (let j = lo; j <= upper; j++) matches |= bins[j];
      intended &= matches;
      if (!intended) break;
    }
    if (pass) {
      count += pop(pass);
      joint += pop(pass & intended);
      if (!jointAnswer && goals.length && pass & intended) jointAnswer = answer(base, pass & intended);
      for (let v = pass; v && examples.length < sampleLimit; v &= v - 1) examples.push(answer(base, v));
      for (let i = 0; i < m; i++) frequency[i * 16] += pop(bits[base + i] & pass);
    }
    // An occupied transfer changes exactly two populations. The only
    // newly valid layouts must have failed precisely those two quotas.
    // Swaps preserve the old layout when the two cells agree.
    for (let j = 0; j < changes.length; j++) {
      const { cell, region: b, swap } = changes[j],
        a = regions[cell];
      const x = bits[base + cell],
        y = swap === undefined ? 0 : bits[base + swap];
      const changed = x ^ y;
      const gained = two & changed & ((x & plus[a] & minus[b]) | (y & plus[b] & minus[a]));
      const kept = pass & ~changed,
        row = edits[j];
      row.kept += pop(kept);
      row.lost += pop(pass & changed);
      row.gained += pop(gained);
      row.joint += pop((kept | gained) & intended);
    }
  }
  for (let i = 0; i < m; i++) {
    const stars = frequency[i * 16],
      empty = count - stars;
    masks[i] = Number(!!stars) | (empty ? 2 : 0);
    frequency[i * 16] = Math.min(cap, stars);
    frequency[i * 16 + 1] = Math.min(cap, empty);
  }
  return { count, masks, frequency, examples, joint, jointAnswer, edits };
}

// Small uniqueness checks usually finish before building an index.
// Use it on a repeated query, a large count or after a stalled search.
export function starSearch(p: Puzzle, limit: number, samples: number, stalled = false) {
  const f = p.field;
  if (f?.kind !== "stars" || f.digits) return;
  const warm = cached?.n === p.n && cached.k === f.count;
  if (!stalled && limit <= 100 && p.n > 8 && 4 * f.count < p.n && !warm) return;
  const result = starCounts(p, 1, [], false, Math.min(limit, samples));
  if (!result) return;
  return {
    count: Math.min(limit, result.count),
    capped: result.count > limit,
    solution: result.examples[0] ?? [],
    samples: result.examples,
    visits: 0,
  };
}
