import { Engine } from "./engine.js";
import { type Puzzle, validate } from "./model.js";
import { sumClue, sumSlots, subtotals, type Term } from "./sum-clue.js";
import { digit, low } from "./rules.js";

export interface Totals {
  complete: boolean;
  rows: { total: number; count: number; exact: boolean }[];
}

// Always remove the edited sum before surveying its possible targets.
// A full enumeration gives the histogram directly. Otherwise, try the
// remaining targets only for small ranges, with independent node limits.
export function findTotals(p: Puzzle, terms: Term[]): Totals {
  const withTotal = (target: number) => ({
    ...p,
    elements: [...p.elements, sumClue(p, { terms, target, op: "==" })],
  });
  validate(withTotal(0));
  const slots = sumSlots(p, terms);
  const engine = new Engine(p);
  const base = engine.boundedSearch(256, 256, 6000);
  const counts = new Map<number, number>();
  for (const answer of base?.samples ?? []) {
    const values = subtotals(terms, slots, answer);
    const total = values.reduce((s, x, k) => s + x * terms[k].weight, 0);
    counts.set(total, (counts.get(total) ?? 0) + 1);
  }
  let complete = !!base && !base.capped;
  const known = new Set<number>();
  if (!complete) {
    // Independent bounds can include impossible totals when groups overlap.
    // Intersect contributions from aliases by summing signed coefficients.
    const weights = new Map<number, number>();
    let start = 0;
    terms.forEach(({ weight, mode }, k) => {
      if (mode === "first") start += 2 * slots[k].length * weight;
      if (mode === "second") start -= slots[k].length * weight;
      slots[k].forEach((i, j) => {
        const factor = mode === "first" ? -1 : mode === "number" ? 10 ** (slots[k].length - 1 - j) : 1;
        weights.set(i, (weights.get(i) ?? 0) + weight * factor);
      });
    });
    let end = start;
    const board = engine.root.slice();
    if (!engine.propagate(board)) return { complete: true, rows: [] };
    for (const [i, w] of weights) {
      const d = board[i];
      start += w * digit(w < 0 ? d : low(d));
      end += w * digit(w < 0 ? low(d) : d);
    }
    if (end - start <= 30 && Math.max(Math.abs(start), Math.abs(end)) <= 999999999) {
      complete = true;
      for (let t = start; t <= end; t++) {
        if ((counts.get(t) ?? 0) >= 100) continue;
        const hit = new Engine(withTotal(t)).boundedSearch(100, 0, 1500);
        if (!hit) {
          complete = false;
          continue;
        }
        if (hit.count) counts.set(t, hit.count);
        if (!hit.capped) known.add(t);
      }
    }
  }
  const rows = Array.from(counts, ([total, count]) => ({
    total,
    count: Math.min(100, count),
    exact: count <= 100 && ((!!base && !base.capped) || known.has(total)),
  }));
  rows.sort((a, b) => a.total - b.total);
  return { complete, rows };
}
