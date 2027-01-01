import { arithmeticValues } from "./tomtom-values.js";
import { largestSubset, rellikPermutations, subsetSums } from "./rellik.js";
import { lunchboxPermutations } from "./lunchbox.js";
import { distinct } from "./rules.js";
import { Engine } from "./engine.js";
import { intentionRule } from "./intentions.js";
import { enabled, hasValueChoices, validate, type ElementSpec, type Puzzle } from "./model.js";
import { rankOf } from "./full-rank.js";
import { distinctParts } from "./cage-support.js";
import { linePermutations, sumPermutations } from "./line-permutations.js";

export interface ValueRow {
  value: number;
  count: number;
  exact: boolean;
  view?: number[];
}
export interface OutsideValues {
  complete: boolean;
  rows: ValueRow[];
}

function evaluate(e: ElementSpec, n: number, grid: number[]) {
  const c = e.cells;
  switch (e.kind) {
    case "hiddenSky":
      for (let i = 1; i < c.length; i++)
        if (grid[c[i]] <= grid[c[i - 1]]) return grid[c[i]];
      return;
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
    case "sum":
    case "killer":
    case "little":
      return c.reduce((v, i) => v + grid[i], 0);
    case "xsum": {
      let sum = 0;
      for (let j = 0; j < grid[c[0]]; j++) sum += grid[c[j]];
      return sum;
    }
    case "lunchbox": {
      let min = 0,
        max = 0;
      for (let i = 1; i < c.length; i++) {
        if (grid[c[i]] < grid[c[min]]) min = i;
        if (grid[c[i]] > grid[c[max]]) max = i;
      }
      let sum = 0;
      for (let i = Math.min(min, max) + 1; i < Math.max(min, max); i++) sum += grid[c[i]];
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
    case "rellik":
      return [1, largestSubset(n, e.cells.length)];
    case "hiddenSky":
      return [1, unique ? n - 1 : n];
    case "sky":
      return [1, n];
    case "sum":
    case "little":
      return [e.cells.length, n * e.cells.length];
    case "killer": {
      const k = e.cells.length;
      return [(k * (k + 1)) / 2, (k * (2 * n - k + 1)) / 2];
    }
    case "lunchbox": {
      const k = e.cells.length - 2;
      return [0, (k * (2 * n - 1 - k)) / 2];
    }
    case "sandwich":
      return [0, unique ? ((n + 1) * (n - 2)) / 2 : (n - 1) * (n - 2)];
    case "xsum":
      return [1, unique ? (n * (n + 1)) / 2 : n * n];
    case "fullRank":
      return [1, 4 * n];
    default:
      throw Error("Choose a numeric clue.");
  }
}

// Replacing a clue can restore answers, so first remove just the edited
// instance. A complete histogram costs one solve for all totals.
// Otherwise use marked examples as lower bounds and probe missing values.
export function outsideValues(
  p: Puzzle,
  e: ElementSpec,
  index = -1,
  protect = false,
  progress?: (r: OutsideValues) => void,
  illustrate = false,
  cap = 512,
): OutsideValues {
  if (!hasValueChoices(e.kind)) throw Error("Choose a numeric clue.");
  const q = index < 0 ? p : { ...p, elements: p.elements.filter((_, i) => i !== index) };
  const withValue = (value: number) => ({ ...q, elements: q.elements.concat({ ...e, value }) });
  validate(withValue(1));
  const goals = protect ? q.intentions?.map((t) => intentionRule(q, t)) : undefined;
  function engine(doc: Puzzle, requireDistinct = false) {
    const base = new Engine(doc);
    if (!goals?.length && !requireDistinct) return base;
    const rules = [...(goals ?? []), ...base.rules];
    if (requireDistinct) rules.push(distinct(e.cells, p.n));
    return new Engine(doc, rules);
  }
  if (e.kind === "tomtom") return arithmeticValues(engine(q), q.n, e, v => engine(withValue(v)), cap, progress);
  let [lo, hi] = bounds(q, e);
  const skyline = illustrate && (e.kind === "hiddenSky" || e.kind === "sky");
  const views: number[][] = [];
  const unique = e.kind === "lunchbox" || e.kind === "killer" || e.kind === "rellik";
  if (unique && e.cells.length > p.n) return { complete: true, rows: [] };
  // The distinctness part of the proposed clue holds for every value.
  // Impose it once, including on an arbitrary path crossing several houses.
  const base = engine(q, unique);
  const sum = e.kind === "sum" || e.kind === "killer" || e.kind === "little";
  if (sum && !unique) {
    const parts = distinctParts(
      e.cells,
      base.rules.filter((r) => r.distinct),
    );
    lo = parts?.min ?? lo;
    hi = e.cells.length * (q.n + 1) - lo;
    if (lo > hi) return { complete: true, rows: [] };
  }
  const result = base.boundedSearch(512, 512, 4096);
  const free = base.permutableDigits;
  if (result?.capped && free === (1 << q.n) - 1 && (e.kind === "lunchbox" || e.kind === "rellik")) {
    // A full house makes every relabeling a distinct answer.
    const rows: ValueRow[] = [];
    const permutations = e.kind === "rellik" ? rellikPermutations : lunchboxPermutations;
    permutations(q.n, e.cells.length).forEach((count, value) => {
      if (count) rows.push({ value, count: Math.min(512, count), exact: false });
    });
    return { complete: true, rows };
  }
  if (
    result?.capped &&
    free === (1 << q.n) - 1 &&
    e.cells.length === q.n &&
    (Math.abs(e.cells[0] - e.cells[1]) === 1 ? enabled(q).rows : enabled(q).columns)
  ) {
    const symmetric = linePermutations(e, result.samples);
    if (symmetric) {
      if (skyline) {
        // Every permutation of the full house extends to a solution by
        // renaming the digits of a witness. Show one per offered value.
        for (const row of symmetric.rows as ValueRow[]) {
          const v = row.value;
          const heights = Array.from({ length: q.n }, (_, i) => i + 1);
          if (e.kind === "hiddenSky") [heights[v - 1], heights[v]] = [v + 1, v];
          else heights.splice(v - 1, 0, heights.pop()!);
          row.view = heights;
        }
      }
      return symmetric;
    }
  }
  const counts = new Uint32Array(hi + 1),
    settled = new Uint8Array(hi + 1);
  const subsets = e.kind === "rellik" ? subsetSums(p.n) : undefined;
  for (const answer of result?.samples ?? []) {
    // One assignment supports every target absent from its subset sums.
    if (subsets) {
      let mask = 0;
      for (const i of e.cells) mask |= 1 << (answer[i] - 1);
      for (let v = lo; v <= hi; v++) if (!subsets.has(mask, v)) counts[v]++;
      continue;
    }
    const v = evaluate(e, q.n, answer);
    if (v !== undefined) {
      if (skyline && !views[v]) views[v] = e.cells.map((i) => answer[i]);
      counts[v]++;
    }
  }
  const output = () => {
    const rows: ValueRow[] = [];
    let complete = true;
    for (let v = lo; v <= hi; v++) {
      if (counts[v]) {
        const row: ValueRow = { value: v, count: counts[v], exact: !!settled[v] };
        if (views[v]) row.view = views[v];
        rows.push(row);
      }
      else if (!settled[v]) complete = false;
    }
    return { complete, rows };
  };
  if (result && !result.capped) {
    settled.fill(1);
    return output();
  }
  if (result?.capped && free && sum) sumPermutations(e.cells, free, result.samples, counts);
  if (counts.some(Boolean)) progress?.(output());
  if (result?.capped && free && e.kind === "fullRank") {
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
  // Very long sum regions can have thousands of totals. Keep their
  // proven witnesses rather than repeatedly compiling a large puzzle.
  if (hi - lo > 256) return output();
  // Get a quick existence proof first. A cutoff does not eliminate an option.
  let work = q.n > 10 ? 4000 : 12500;
  const probes = hi - lo + 1,
    per = Math.min(1000, Math.max(sum ? q.n * q.n + 1 : 100, Math.floor(work / probes)));
  for (let v = lo; v <= hi && work > 0; v++) {
    if (counts[v]) continue;
    const trial = engine(withValue(v));
    const proof = trial.boundedSearch(1, skyline || (sum && free) ? 1 : 0, per);
    work -= Math.max(trial.visits, 32);
    if (proof) {
      counts[v] = proof.count + Number(proof.capped);
      if (skyline && proof.samples.length) views[v] = e.cells.map((i) => proof.samples[0][i]);
      if (!proof.capped) settled[v] = 1;
      // A probe can uncover a new pattern of repeats. Relabel its
      // witness under the original rules to cover other totals too.
      if (sum && free && proof.samples.length) sumPermutations(e.cells, free, proof.samples, counts);
    }
  }
  return output();
}
