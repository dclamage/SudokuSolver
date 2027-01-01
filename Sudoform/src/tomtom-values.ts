import type { Engine } from "./engine.js";
import type { ElementSpec } from "./model.js";
import type { OutsideValues, ValueRow } from "./outside-values.js";
import { operators, type Operator } from "./tomtom.js";

// A hidden operation may give several different clues, but the same
// answer only counts once towards a target such as 2 + 2 = 2 × 2.
function outcomes(digits: number[], op?: Operator) {
  let sum = 0,
    product = 1,
    peak = 0;
  for (const d of digits) {
    sum += d;
    product *= d;
    peak = Math.max(peak, d);
  }
  const targets = new Map<number, Operator>();
  if (!op || op === "/") {
    const quotient = (peak * peak) / product;
    if (Number.isInteger(quotient) && quotient > 0) targets.set(quotient, "/");
  }
  if ((!op || op === "*") && Number.isSafeInteger(product)) targets.set(product, "*");
  if (!op || op === "-") targets.set(2 * peak - sum, "-");
  if (!op || op === "+") targets.set(sum, "+");
  return targets;
}

export function equation(row: ValueRow, op?: Operator) {
  const digits = row.view!;
  const operation = outcomes(digits, op).get(row.value)!;
  return `${digits.join(" " + operators[operation] + " ")} = ${row.value}`;
}

// A full house distinguishes all renamings. Two lists with the same
// multiplicities differ only by relabeling and cage order, which does
// not affect arithmetic. Count permutations of unused digits too.
function pattern(digits: number[]) {
  const runs: number[] = [];
  for (let i = 0; i < digits.length; i++) {
    if (!i || digits[i] !== digits[i - 1]) runs.push(1);
    else runs[runs.length - 1]++;
  }
  return runs.sort((a, b) => b - a);
}
function multiplicity(n: number, runs: number[]) {
  let copies = 1,
    same = 1;
  for (let i = 2; i <= n - runs.length; i++) copies *= i;
  for (let i = 1; i < runs.length; i++) {
    same = runs[i] === runs[i - 1] ? same + 1 : 1;
    copies *= same;
  }
  return copies;
}

export function arithmeticValues(
  base: Engine,
  n: number,
  e: ElementSpec,
  trial: (value: number) => Engine,
  cap: number,
  progress?: (r: OutsideValues) => void,
): OutsideValues {
  const { cells, operation } = e;
  const rows = new Map<number, ValueRow>();
  function add(table: Map<number, ValueRow>, value: number, digits: number[], copies: number) {
    const row = table.get(value);
    if (row) row.count += copies;
    else table.set(value, { value, count: copies, exact: false, view: digits.slice() });
  }
  const view = (s: number[]) => cells.map((i) => s[i]).sort((a, b) => b - a);
  const { samples, complete } = base.sampleSpace(1, 512, 4096);
  const free = base.permutableDigits === (1 << n) - 1;
  const patterns = new Set<string>();
  for (const s of samples) {
    const digits = view(s);
    for (const v of outcomes(digits, operation).keys()) add(rows, v, digits, 1);
    if (!complete && free) patterns.add(pattern(digits).join());
  }
  function output(done: boolean) {
    return {
      complete: done,
      rows: Array.from(rows.values(), (r) => ({
        ...r,
        exact: (complete || r.exact) && r.count <= cap,
        count: Math.min(r.count, cap + 1),
      })).sort((a, b) => Number(a.value < 0) - Number(b.value < 0) || a.value - b.value),
    };
  }
  if (complete) return output(true);

  // Enumerate multisets, never the entire interval up to n^length.
  // Keep any partial evidence when a large cage outgrows the preview.
  const possible = new Set<number>();
  const extra = new Map<number, ValueRow>();
  const digits: number[] = [];
  let work = 32000;
  const distinct = base.rules.filter((r) => r.distinct);
  const inside = new Set(cells);
  let minDifferent = 1;
  for (const r of distinct)
    minDifferent = Math.max(minDifferent, r.cells.filter((i) => inside.has(i)).length);
  function visit(high: number, different: number): boolean {
    if (--work < 0 || possible.size > 2048) return false;
    if (different + cells.length - digits.length < minDifferent) return true;
    if (digits.length === cells.length) {
      const runs = free ? pattern(digits) : [];
      const copies = free && patterns.has(runs.join()) ? multiplicity(n, runs) : 0;
      for (const v of outcomes(digits, operation).keys()) {
        possible.add(v);
        if (copies) add(extra, v, digits, copies);
      }
      return true;
    }
    for (let d = high; d >= 1; d--) {
      const fresh = !digits.length || digits[digits.length - 1] !== d;
      digits.push(d);
      if (!visit(d, different + Number(fresh))) return false;
      digits.pop();
    }
    return true;
  }
  let done = visit(n, 0);
  // Relabelings can overlap sampled answers, so never add the counts.
  for (const [v, row] of extra) if (row.count > (rows.get(v)?.count ?? 0)) rows.set(v, row);
  if (rows.size) progress?.(output(false));
  work = 12000;
  // Prove availability before spending more visits on exact counts.
  const ordered = [...possible].sort((a, b) => Number(rows.has(a)) - Number(rows.has(b)));
  for (const value of ordered) {
    const row = rows.get(value);
    if (row && row.count > cap) continue;
    if (work <= 0) {
      if (!row) done = false;
      continue;
    }
    const engine = trial(value);
    const result = engine.boundedSearch(cap, 1, Math.min(work, 1024));
    work -= Math.max(160, engine.visits);
    if (!result) {
      if (!row) done = false;
      continue;
    }
    if (result.count)
      rows.set(value, {
        value,
        count: result.count + Number(result.capped),
        exact: !result.capped,
        view: view(result.solution),
      });
  }
  return output(done);
}
