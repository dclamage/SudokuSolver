import { Engine } from "./engine.js";
import { intentionRules } from "./intentions.js";
import { declarations } from "./link-parameters.js";
import type { Puzzle } from "./model.js";

export interface KeyOption {
  value: number;
  count?: number;
  capped?: boolean;
  intended?: boolean;
  example?: number[];
}

// Pin one declaration in a trial copy. The normal compiler enforces the
// value across nested choices and repeated clues. Counting the public
// puzzle once and collecting a single explanation per answer is unsafe:
// a grid can support several different shared values.
export function surveyKey(
  p: Puzzle,
  index: number,
  name: string,
  cap: number,
  finish = false,
  progress?: (rows: KeyOption[]) => void,
) {
  const e = p.elements[index];
  if (!e?.linked || !Number.isInteger(index)) throw Error("Choose a linked clue.");
  if (!Number.isInteger(cap) || cap < 1 || cap > 10000) throw Error("Use a cap from 1 to 10,000.");
  const fields = declarations(e.linked.unknowns);
  const field = fields.find((f) => f.shared && f.name === name);
  if (!field) throw Error("Choose a shared unknown.");
  const results: KeyOption[] = [];
  const entries = p.elements.slice();
  const q = { ...p, elements: entries };
  const budget = finish ? Infinity : Math.max(300, Math.floor(16000 / (field.hi - field.lo + 1)));
  for (let value = field.lo; value <= field.hi; value++) {
    const unknowns = fields
      .map((f) =>
        f === field
          ? `shared ${name}=${value}..${value}`
          : `${f.shared ? "shared " : ""}${f.name}=${f.lo}..${f.hi}`,
      )
      .join("\n");
    entries[index] = { ...e, linked: { ...e.linked, unknowns } };
    const solver = new Engine(q);
    const result = solver.boundedSearch(cap, 1, budget);
    const row: KeyOption = { value, count: result?.count, capped: result?.capped };
    if (result?.count) {
      row.example = result.solution;
      if (q.intentions?.length) {
        const match = new Engine(q, [...intentionRules(q), ...solver.rules]).boundedSearch(0, 1, budget);
        row.intended = match?.capped;
        if (match?.solution.length) row.example = match.solution;
      }
    }
    results.push(row);
    if (results.length % 8 === 0) progress?.(results);
  }
  return results;
}
