import { checkGrid, gridEngine, type CustomGrid } from "./custom-grid.js";
import { Engine } from "./engine.js";
import { bit, distinct } from "./rules.js";
import { cageChoices } from "./sum-support.js";
import { setCrossTotal, totalRange } from "./cross-sums.js";
import { tally, type Tally } from "./edit-outcomes.js";

export interface SumOption {
  total?: number;
  answers?: Tally;
  intended?: boolean;
}
export interface SumSurvey {
  key: number;
  options: SumOption[];
  reason?: string;
}

export function compareCrossSums(p: CustomGrid, key: number, cap: number, prove = false): SumSurvey {
  if (!p.sums || !Number.isInteger(key) || !Number.isInteger(cap) || cap < 1 || cap > 10000)
    throw Error("Choose a valid sum and count cap.");
  const q = { ...p, sums: { kind: p.sums.kind, totals: { ...p.sums.totals } } };
  const result: SumSurvey = { key, options: [] };
  let g;
  try {
    setCrossTotal(q, key);
    g = checkGrid(q);
  } catch (error) {
    result.reason = (error as Error).message;
    return result;
  }
  const scope = g.sums!.get(key);
  if (!scope) return { ...result, reason: "Select a clue position." };
  const around = scope.axis === "around";
  const slots = scope.cells.map((id) => g.index.get(id)!);
  const base = gridEngine(q, g);
  const goals = Object.keys(q.intentions).length > 0;
  const wanted = goals ? gridEngine(q, g, true).root : undefined;
  const budget = prove ? Infinity : 2200;
  // Only share witnesses after removing the previous clue and changing
  // the shape. A blank Kakuru block allows repeats around it.
  const { samples, complete } = base.sampleSpace(1, Math.min(256, 48 + cap * 4), budget);
  const hist = new Uint16Array(46),
    matched = new Uint8Array(46);
  for (const sample of samples) {
    const joint = !!wanted && sample.every((v, i) => wanted[i] & bit(v));
    hist[0]++;
    if (joint) matched[0] = 1;
    let sum = 0,
      mask = 0;
    for (const i of slots) {
      const d = sample[i];
      if (mask & bit(d)) {
        sum = 0;
        break;
      }
      sum += d;
      mask |= bit(d);
    }
    if (sum) {
      hist[sum]++;
      if (joint) matched[sum] = 1;
    }
  }
  function option(total: number) {
    const row: SumOption = { total: total || undefined };
    result.options.push(row);
    if (complete || hist[total] > cap)
      row.answers = { count: Math.min(cap, hist[total]), capped: hist[total] > cap };
    if (goals) {
      if (matched[total]) row.intended = true;
      else if (complete || row.answers?.count === 0) row.intended = false;
    }
    if (row.answers && (!goals || row.intended !== undefined)) return;
    let engine = base;
    if (total) {
      const filters = base.rules.slice();
      if (around) filters.push(distinct(slots, 9));
      filters.push(cageChoices(9, slots, new Set([total])));
      engine = new Engine({ symbols: 9, domains: base.root, filters });
    }
    if (!row.answers) row.answers = tally(engine.boundedSearch(cap, 0, budget));
    if (wanted && row.intended === undefined)
      row.intended = row.answers?.count === 0 ? false : engine.boundedSearch(0, 0, budget, wanted)?.capped;
  }
  option(0);
  if (slots.length && slots.length <= 9) {
    const { min, max } = totalRange(slots.length);
    for (let total = min; total <= max; total++) option(total);
  }
  return result;
}
