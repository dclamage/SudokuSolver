import { Engine } from "./engine.js";
import { intentionRule } from "./intentions.js";
import { enabled, outside, validate, type ElementSpec, type Puzzle } from "./model.js";
import { rankOf } from "./full-rank.js";
import { linePermutations } from "./line-permutations.js";

export interface ValueRow {
  value: number;
  count: number;
  exact: boolean;
}
export interface OutsideValues {
  complete: boolean;
  rows: ValueRow[];
}

function evaluate(e: ElementSpec, n: number, grid: number[]) {
  const c = e.cells;
  switch (e.kind) {
    case "sky": {
      let high = 0,
        total = 0;
      for (const i of c)
        if (grid[i] > high) {
          high = grid[i];
          total++;
        }
      return total;
    }
    case "little":
      return c.reduce((v, i) => v + grid[i], 0);
    case "xsum": {
      let sum = 0;
      for (let j = 0; j < grid[c[0]]; j++) sum += grid[c[j]];
      return sum;
    }
    case "sandwich": {
      let bread = 0,
        total = 0;
      for (const i of c) {
        const v = grid[i];
        if (v === 1 || v === n) {
          const flag = v === 1 ? 1 : 2;
          if (bread & flag) return;
          bread |= flag;
        } else if (bread === 1 || bread === 2) total += v;
      }
      if (bread === 3) return total;
      return;
    }
    case "fullRank":
      return rankOf(n, c, grid);
  }
}

function bounds(p: Puzzle, e: ElementSpec) {
  const n = p.n,
    h = enabled(p);
  const unique = e.cells[1] - e.cells[0] === n || e.cells[0] - e.cells[1] === n ? h.columns : h.rows;
  switch (e.kind) {
    case "sky":
      return [1, n];
    case "little":
      return [e.cells.length, n * e.cells.length];
    case "sandwich":
      return [0, unique ? ((n + 1) * (n - 2)) / 2 : (n - 1) * (n - 2)];
    case "xsum":
      return [1, unique ? (n * (n + 1)) / 2 : n * n];
    case "fullRank":
      return [1, 4 * n];
    default:
      throw Error("Choose an outside clue.");
  }
}

// Replacing a clue can restore answers, so first remove just the edited
// instance. A complete histogram costs one solve for the whole ray.
// Otherwise use marked examples as lower bounds and probe missing values.
export function outsideValues(
  p: Puzzle,
  e: ElementSpec,
  index = -1,
  protect = false,
  progress?: (r: OutsideValues) => void,
): OutsideValues {
  if (!outside.includes(e.kind)) throw Error("Choose an outside clue.");
  const q = index < 0 ? p : { ...p, elements: p.elements.filter((_, i) => i !== index) };
  const withValue = (value: number) => ({ ...q, elements: q.elements.concat({ ...e, value }) });
  validate(withValue(1));
  const [lo, hi] = bounds(q, e);
  const goals = protect ? q.intentions?.map((t) => intentionRule(q, t)) : undefined;
  function engine(doc: Puzzle) {
    const base = new Engine(doc);
    return goals?.length ? new Engine(doc, [...goals, ...base.rules]) : base;
  }
  const base = engine(q);
  const result = base.boundedSearch(512, 512, 4096);
  const free = base.permutableDigits;
  if (
    result?.capped &&
    free === (1 << q.n) - 1 &&
    e.cells.length === q.n &&
    (Math.abs(e.cells[0] - e.cells[1]) === 1 ? enabled(q).rows : enabled(q).columns)
  ) {
    const symmetric = linePermutations(e, result.samples);
    if (symmetric) return symmetric;
  }
  const counts = new Uint32Array(hi + 1),
    settled = new Uint8Array(hi + 1);
  for (const answer of result?.samples ?? []) {
    const v = evaluate(e, q.n, answer);
    if (v !== undefined) counts[v]++;
  }
  const output = () => {
    const rows: ValueRow[] = [];
    let complete = true;
    for (let v = lo; v <= hi; v++) {
      if (counts[v]) rows.push({ value: v, count: counts[v], exact: !!settled[v] });
      else if (!settled[v]) complete = false;
    }
    return { complete, rows };
  };
  if (result && !result.capped) {
    settled.fill(1);
    return output();
  }
  if (counts.some(Boolean)) progress?.(output());
  if (result?.capped && free && (e.kind === "fullRank" || e.kind === "little")) {
    // Try distinct relabelings of a complete grid. Keep them separate
    // from the initial sample so overlapping witnesses never count twice.
    const extra = new Uint32Array(hi + 1);
    const original = result.samples[0];
    const mapping = Array.from({ length: q.n + 1 }, (_, i) => i);
    const labels = mapping.filter((i) => i > 0 && free & (1 << (i - 1)));
    const trial = original.slice(),
      used = new Set<string>();
    let seed = 5427;
    for (let round = 0; round < 768; round++) {
      for (let j = labels.length - 1; j > 0; j--) {
        seed = (seed * 16807) % 2147483647;
        const a = labels[j],
          b = labels[seed % (j + 1)],
          temp = mapping[a];
        mapping[a] = mapping[b];
        mapping[b] = temp;
      }
      const key = mapping.join(",");
      if (used.has(key)) continue;
      used.add(key);
      for (let i = 0; i < trial.length; i++) trial[i] = mapping[original[i]];
      const v = evaluate(e, q.n, trial);
      if (v !== undefined) extra[v]++;
    }
    for (let v = lo; v <= hi; v++) counts[v] = Math.max(counts[v], extra[v]);
    progress?.(output());
  }
  if (q.n > 10 && (e.kind === "sandwich" || e.kind === "xsum")) return output();
  // Get a quick existence proof first. A cutoff does not eliminate an option.
  let work = q.n > 10 ? 4000 : 12500;
  const probes = hi - lo + 1,
    per = Math.min(1000, Math.max(100, Math.floor(work / probes)));
  for (let v = lo; v <= hi && work > 0; v++) {
    if (counts[v]) continue;
    const trial = engine(withValue(v));
    const proof = trial.boundedSearch(1, 0, per);
    work -= Math.max(trial.visits, 32);
    if (proof) {
      counts[v] = proof.count + Number(proof.capped);
      if (!proof.capped) settled[v] = 1;
    }
  }
  return output();
}
