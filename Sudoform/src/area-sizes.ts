import { Engine } from "./engine.js";
import { type Puzzle, groups, validate } from "./model.js";
import { bit } from "./rules.js";
import { linkProgram } from "./linked.js";
import { connectionClue, type Source } from "./connection-clue.js";
import { intentionRule } from "./intentions.js";
import type { AnswerSelection } from "./answer-groups.js";

export interface AreaRequest {
  read: Source;
  cells: number[];
  values: number[];
  protect?: boolean;
  groups?: AnswerSelection;
}
export interface AreaSizes {
  complete: boolean;
  rows: { size: number; count: number; exact: boolean }[];
}

export function areaEngine(p: Puzzle, protect?: boolean, selected?: AnswerSelection) {
  if (!protect || !p.intentions?.length) return new Engine(p, undefined, selected);
  const goals = p.intentions.map((t) => intentionRule(p, t));
  return new Engine(p, [...new Engine(p).rules, ...goals], selected);
}

// A complete row, column or box has a fixed population. Each family
// partitions the grid, so sum within the family and intersect across them.
function bounds(p: Puzzle, spec: AreaRequest, slots: number[], mask: number, b: Uint16Array) {
  const { read, cells, values } = spec;
  let min = 0,
    max = 0;
  for (const i of slots) {
    if (!(b[i] & ~mask)) min++;
    if (b[i] & mask) max++;
  }
  const n = p.n;
  if (read === "digit") {
    const area = new Set(cells);
    const houses = groups(p);
    for (let h = 0; h < houses.length; h += n) {
      let lower = 0,
        upper = 0;
      for (let j = h; j < h + n; j++) {
        let inside = 0;
        for (const i of houses[j]) if (area.has(i)) inside++;
        lower += Math.max(0, values.length - (n - inside));
        upper += Math.min(inside, values.length);
      }
      min = Math.max(min, lower);
      max = Math.min(max, upper);
    }
  }
  if (read === "field" && p.field?.kind === "stars") {
    const total = n * (values[0] === 1 ? p.field.count : n - p.field.count);
    min = Math.max(min, total - (n * n - cells.length));
    max = Math.min(max, total);
  }
  return { min: Math.max(1, min), max };
}

// The caller omits the old rule. Observe sizes on a connected area with
// no quota. Counts for a projected layer need separate searches because
// a single layout can have witnesses at several different sizes.
export function areaSizes(p: Puzzle, spec: AreaRequest, progress?: (r: AreaSizes) => void): AreaSizes {
  const { cells, read, values, protect, groups: selected } = spec;
  const clue = (target?: number) => connectionClue(p, read, values, cells, target);
  const add = (e: ReturnType<typeof clue>) => ({ ...p, elements: [...p.elements, e] });
  const loose = clue();
  const q = validate(add(loose));
  const {
    inputs: [slots],
  } = linkProgram(q, loose);
  const mask = values.reduce((m, d) => m | bit(d), 0);
  const base = areaEngine(q, protect);
  const board = base.root.slice();
  if (!base.propagate(board)) return { complete: true, rows: [] };
  const { min, max } = bounds(q, spec, slots, mask, board);
  if (min > max) return { complete: true, rows: [] };

  const counts = new Uint16Array(cells.length + 1);
  const known = new Uint8Array(counts.length);
  const output = () => {
    let complete = true;
    const rows: AreaSizes["rows"] = [];
    for (let size = min; size <= max; size++) {
      if (counts[size])
        rows.push({ size, count: Math.min(counts[size], 100), exact: !!known[size] && counts[size] <= 100 });
      else if (!known[size]) complete = false;
    }
    return { complete, rows };
  };
  if (min < max) {
    const sample = base.sampleSpace(256, 256, 5000);
    for (const answer of sample.samples) {
      let size = 0;
      for (const i of slots) if (bit(answer[i]) & mask) size++;
      if (selected) counts[size] = 1;
      else counts[size]++;
    }
    if (sample.complete) {
      for (let i = min; i <= max; i++) if (!selected || !counts[i]) known[i] = 1;
      if (!selected) return output();
    }
    if (sample.samples.length) progress?.(output());
  }
  let budget = 15000;
  const perSize = Math.max(200, Math.floor(budget / (max - min + 1)));
  for (let size = min; size <= max && budget > 0; size++) {
    if (known[size] || counts[size] >= 100) continue;
    const trial = areaEngine(add(clue(size)), protect, selected);
    const hit = trial.sampleSpace(100, 100, perSize);
    budget -= Math.max(64, trial.visits);
    counts[size] = Math.max(counts[size], hit.samples.length);
    if (hit.complete) known[size] = 1;
  }
  return output();
}
