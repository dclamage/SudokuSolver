import {
  classifyEdit,
  exact,
  measureEdit,
  tally,
  type EditStatus,
  type Outcome,
  type Tally,
} from "./edit-outcomes.js";
import { Engine, type Search } from "./engine.js";
import { intentionRules } from "./intentions.js";
import { range, type Puzzle } from "./model.js";
import {
  allTapaValues,
  tapaClues,
  parseTapa,
  tapaDigits,
  tapaRing,
  tapaValue,
  tapaValues,
  tapaMatches,
  tapaWildcards,
} from "./tapa.js";

export interface TapaRequest {
  cell?: number;
  value?: number;
  cap: number;
  protect: boolean;
  prove?: boolean;
  wildcards?: boolean;
}

export interface TapaOption {
  cell: number;
  value: number;
  status: EditStatus;
  total?: Tally;
  joint?: Tally;
}

export interface TapaReport {
  current: Outcome;
  options: TapaOption[];
  total: number;
}

export function setTapa(p: Puzzle, cell: number, value: number, order?: string): Puzzle {
  if (p.field?.kind !== "tapa" || !Number.isInteger(cell) || cell < 0 || cell >= p.n * p.n)
    throw Error("Choose a Tapa cell.");
  if (value !== 0 && !allTapaValues.includes(value)) throw Error("Choose a Tapa clue.");
  const clues = p.field.clues.slice();
  clues[cell] = value;
  const field = { ...p.field, clues };
  if (order && parseTapa(order) !== value) throw Error("The printed runs must match the clue.");
  const text = order && order !== tapaDigits(value) ? order : "";
  if (text || field.printOrder) {
    const printed = field.printOrder?.slice() ?? Array(clues.length).fill("");
    printed[cell] = text;
    if (printed.some(Boolean)) field.printOrder = printed;
    else delete field.printOrder;
  }
  return { ...p, field };
}

// Each solution with this cell light supplies exactly one possible label.
// At an occupied cell, remove the old constraint before generating labels.
// Wildcards can share answers with exact clues or other wildcard groups.
function classify(
  samples: number[][],
  ring: number[],
  center: number,
  offset: number,
  value: number,
  emptyWildcard = false,
) {
  let count = 0;
  for (const a of samples) if (tapaMatches(tapaValue(a, center, ring, offset), value, emptyWildcard)) count++;
  return count;
}

function alternatives(n: number, cell: number, wildcards = false) {
  const ring = tapaRing(n, cell);
  const outside = ring.reduce((m, v, k) => (v < 0 ? m | (1 << k) : m), 0);
  const labels = new Set<number>();
  for (let bits = 0; bits < 256; bits++) if (!(bits & outside)) labels.add(tapaClues[bits]);
  if (wildcards) {
    const actual = [...labels];
    return tapaWildcards.filter((v) => actual.some((a) => tapaMatches(a, v)));
  }
  return tapaValues.filter((v) => labels.has(v));
}

export function surveyTapa(
  p: Puzzle,
  request: TapaRequest,
  progress?: (report: TapaReport) => void,
): TapaReport {
  const { cap, cell, value, prove } = request;
  const f = p.field;
  if (f?.kind !== "tapa") throw Error("Choose a Tapa puzzle.");
  const m = p.n * p.n,
    offset = f.digits ? m : 0;
  if (cell !== undefined && (!Number.isInteger(cell) || cell < 0 || cell >= m || value !== undefined))
    throw Error("Choose a cell or a number group.");
  if (value !== undefined && !allTapaValues.includes(value)) throw Error("Choose a Tapa clue.");
  const goals = !!p.intentions?.length;
  const budget = prove ? Infinity : 16000;
  const current = measureEdit(p, cap, budget, true, cap);
  const report: TapaReport = { current: current.outcome, options: [], total: 0 };
  if (cell === undefined && value === undefined) return report;
  const choices =
    cell !== undefined
      ? (f.clues[cell]
          ? [0, ...alternatives(p.n, cell, request.wildcards)]
          : alternatives(p.n, cell, request.wildcards)
        ).map((v) => ({
          cell,
          value: v,
        }))
      : range(m)
          .filter((i) => !f.clues[i])
          .map((i) => ({ cell: i, value: value! }));
  report.total = choices.length;
  progress?.(report);
  const base =
    cell !== undefined && f.clues[cell] ? measureEdit(setTapa(p, cell, 0), cap, budget, true, cap) : current;
  // Complete samples can answer every option without further searches.
  // Capped samples give lower bounds only. Probe any unresolved group.
  let last = performance.now();
  for (const change of choices) {
    const { cell: i, value: v } = change;
    let total: Tally | undefined, compatible: Tally | undefined;
    const ring = tapaRing(p.n, i);
    function count(search?: Search) {
      if (!search || search.capped) return;
      return exact(classify(search.samples, ring, i, offset, v, f?.kind === "tapa" && f.emptyWildcard));
    }
    if (!v || f.clues[i] === v) {
      const result = v ? current.outcome : base.outcome;
      total = result.public;
      compatible = result.joint;
    } else {
      total = count(base.search);
      if (goals)
        compatible = total?.count === 0 || base.outcome.joint?.count === 0 ? exact(0) : count(base.joint);
      if (!total || (goals && !compatible)) {
        const q = setTapa(base.p, i, v);
        const engine = new Engine(q);
        const work = prove ? Infinity : Math.max(cap * 3, 2500);
        if (!total) total = tally(engine.boundedSearch(cap, 0, work));
        if (goals && !compatible)
          compatible =
            total?.count === 0
              ? exact(0)
              : tally(new Engine(q, [...intentionRules(q), ...engine.rules]).boundedSearch(cap, 0, work));
      }
    }
    const status = classifyEdit({ public: total, joint: compatible }, goals && request.protect);
    report.options.push({ ...change, status, total, joint: compatible });
    if (performance.now() - last > 50) {
      progress?.(report);
      last = performance.now();
    }
  }
  return report;
}
