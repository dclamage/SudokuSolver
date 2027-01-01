import { sharedReadings } from "./shared-choices.js";
import { sharesParameters } from "./link-parameters.js";
import { type Puzzle, range, ruleGroup } from "./model.js";
import { Engine } from "./engine.js";
import { bit, size } from "./rules.js";
import { acceptsCount } from "./blocks.js";
import { constraintTest } from "./intentions.js";

export interface Combination {
  mask: number;
  count: number;
  capped: boolean;
  incomplete: boolean;
  example: number[];
  readings?: string;
}
export interface CombinationReport {
  total: number;
  capped: boolean;
  combinations: Combination[];
  shared?: boolean;
}

// Partition by the truth of immediate children, not by which branch
// happened to make a deduction first. A nested subtree gets one vote.
export function combinations(p: Puzzle, index: number, cap = 100): CombinationReport {
  const g = p.elements[index]?.group;
  if (!g || g.children.length > 5) throw Error("Choose a group of up to five branches.");
  const n = g.children.length,
    base = new Engine(p);
  const result = base.search(cap, cap);
  const rows = range(1 << n)
    .filter((mask) => acceptsCount(g, size[mask], n))
    .map((mask): Combination => ({
      mask,
      count: 0,
      capped: false,
      incomplete: false,
      example: [],
    }));
  if (sharesParameters(p.elements[index])) {
    // Keep each vote under the same shared assignment. One public grid
    // can realize several masks, but counts at most once in each mask.
    for (const row of rows) {
      const votes = g.children.map((e, i) => (row.mask & (1 << i) ? e : ruleGroup("none", [e])));
      const elements = p.elements.slice();
      elements[index] = ruleGroup("all", votes);
      const r = new Engine({ ...p, elements }).boundedSearch(cap, 1, 12000);
      if (!r) row.incomplete = true;
      else {
        row.count = r.count;
        row.capped = r.capped;
        row.example = r.solution;
        row.readings = sharedReadings({ ...p, elements }, r.solution, [], elements[index]);
      }
    }
    return { total: result.count, capped: result.capped, combinations: rows, shared: true };
  }
  const tests = g.children.map((c) => [constraintTest(p, c, false), constraintTest(p, c, true)]);
  for (const answer of result.samples) {
    const b = Uint16Array.from(answer, bit);
    const mask = tests.reduce((m, [, yes], i) => (yes.filter(b.slice()) ? m | (1 << i) : m), 0);
    const row = rows.find((r) => r.mask === mask);
    if (!row) throw Error("The branch results disagree with the group.");
    if (!row.count) row.example = answer;
    row.count++;
  }
  if (result.capped)
    for (const row of rows) {
      const rules = tests.map((pair, i) => pair[(row.mask >> i) & 1]);
      const r = new Engine(p, [...rules, ...base.rules]).boundedSearch(cap, 1, 12000);
      if (!r) {
        row.incomplete = true;
        continue;
      }
      row.count = r.count;
      row.capped = r.capped;
      row.example = r.solution;
    }
  return { total: result.count, capped: result.capped, combinations: rows };
}
