import { tapaRing, tapaValue } from "./tapa.js";
import { type Puzzle, type ElementSpec, leaves, edges, range, coversNegative } from "./model.js";
import { edgesOf } from "./chaos.js";
import { routeOffset, edgeOffset, routeEdges, hasEdge, hasDigits } from "./route.js";
import { regionOffset } from "./region-plan.js";
import { Engine } from "./engine.js";
import { bit } from "./rules.js";
import { placements } from "./impact.js";
import type { Intention } from "./intention-model.js";
import { FillSearch } from "./fill-search.js";
import { fillLabels } from "./fillomino.js";
import { intendedAnswer, intentionRule, fillTest, fillMatches } from "./intentions.js";
import { propose, type Family, type Proposal } from "./proposals.js";

export interface Request {
  target: number; // -1 aims for uniqueness
  types: Family[];
  avoid: boolean;
  area: number[];
  cap: number;
}
export interface Suggestion {
  clue: Proposal;
  status: "forced" | "open" | "unresolved";
  count?: number;
  capped: boolean;
  excluded: number;
  example: number[];
  removed: number[];
}
export interface Suggestions {
  answer: number[];
  witness: number[];
  count: number;
  capped: boolean;
  eliminatedFrom: number;
  found: number;
  skipped: number;
  rows: Suggestion[];
  message?: string;
}
type Trial = { clue: Proposal; test: (a: number[]) => boolean };

// Only additive clues can be scored by filtering witnesses. A new mark
// exempting an edge from an all-given rule could create new solutions.
function proposals(p: Puzzle, req: Request, answer: number[]) {
  const n = p.n,
    all = range(n * n);
  const families = new Set(req.types);
  const trials: Trial[] = [];
  const t = p.intentions?.[req.target];
  const avoid = new Set(req.avoid && t ? [...t.cells, ...(t.anchor === undefined ? [] : [t.anchor])] : []);
  const area = new Set(req.area);
  const relevant = (i: number) => !avoid.has(i) && (!area.size || area.has(i));
  function add(family: Family, cells: number[], value: number, test: Trial["test"]) {
    if (cells.every(relevant) && test(answer)) trials.push({ clue: { family, cells, value }, test });
  }
  function assign(type: Family, i: number, index: number, cells = [i]) {
    const v = answer[index];
    add(type, cells, v, (a) => a[index] === v);
  }
  if (hasDigits(p) && families.has("given")) for (const i of all) if (!p.givens[i]) assign("given", i, i);
  if (p.field?.kind === "tapa" && families.has("tapa")) {
    const offset = p.field.digits ? n * n : 0;
    for (const i of all) {
      if (p.field.clues[i] || !relevant(i)) continue;
      const ring = tapaRing(n, i);
      const value = tapaValue(answer, i, ring, offset);
      if (value) add("tapa", [i], value, (a) => tapaValue(a, i, ring, offset) === value);
    }
  }
  if (p.field && families.has("layout"))
    for (const i of all) if (!p.field.clues[i]) assign("layout", i, i + (p.field.digits ? n * n : 0));
  if (p.route) {
    const r = p.route;
    if (r.cover !== "all" && r.cover !== "open" && families.has("route"))
      for (const i of all) if (!r.cells[i] && !r.marks[i]) assign("route", i, i + routeOffset(p));
    if (families.has("steps"))
      routeEdges(n, r).forEach((pair, i) => {
        if (!hasEdge(r.links, pair) && !hasEdge(r.walls, pair) && !hasEdge(r.blocked, pair))
          assign("steps", pair[0], i + edgeOffset(p), pair);
      });
  }
  const bounds = p.chaos ?? p.fill;
  const off = p.chaos ? regionOffset(p) : 0;
  const publicClues = leaves(p.elements);
  const context = leaves([
    ...p.elements,
    ...(p.intentions ?? []).flatMap((t) => (t.constraint ? [t.constraint] : [])),
  ]);
  let skipped = 0;
  for (const pair of edgesOf(n)) {
    const [i, j] = pair;
    const same = (a: number[]) => a[off + i] === a[off + j];
    if (bounds && families.has("region") && !hasEdge(bounds.joins, pair) && !hasEdge(bounds.borders, pair)) {
      const together = same(answer);
      add("region", pair, together ? 1 : 2, (a) => same(a) === together);
    }
    if (!hasDigits(p) || p.fill || !relevant(i) || !relevant(j)) continue;
    const sum = answer[i] + answer[j];
    if (
      families.has("killer") &&
      !publicClues.some((e) => e.kind === "killer" && e.cells.some((c) => pair.includes(c)))
    )
      add("killer", pair, sum, (a) => a[i] !== a[j] && a[i] + a[j] === sum);
    if (
      publicClues.some(
        (e) =>
          (edges.includes(e.kind) && e.cells.includes(i) && e.cells.includes(j)) ||
          (e.marks && hasEdge(e.marks, pair)),
      )
    )
      continue;
    function mark(kind: "dot" | "xv", value: number, test: Trial["test"]) {
      if (!families.has(kind) || !test(answer)) return;
      const e: ElementSpec = { kind, cells: pair, value };
      if (context.some((m) => coversNegative(p, m.kind, e))) {
        skipped++;
        return;
      }
      const border = kind === "dot" && p.chaos ? (value === 1 ? p.chaos.white : p.chaos.black) : "off";
      add(kind, pair, value, (a) => test(a) && (border === "off" || same(a) === (border === "join")));
    }
    mark("dot", 1, (a) => Math.abs(a[i] - a[j]) === 1);
    mark("dot", 2, (a) => Math.max(a[i], a[j]) === 2 * Math.min(a[i], a[j]));
    if (sum === 5 || sum === 10) mark("xv", sum, (a) => a[i] + a[j] === sum);
  }
  if (hasDigits(p) && !p.fill)
    for (const kind of ["arrow", "thermo", "renban"] as const) {
      if (!families.has(kind)) continue;
      for (const cells of placements(n, kind, 3, true)) {
        const [i, j, k] = cells;
        const test: Trial["test"] =
          kind === "arrow"
            ? (a) => a[i] === a[j] + a[k]
            : kind === "thermo"
              ? (a) => a[i] < a[j] && a[j] < a[k]
              : (a) =>
                  a[i] !== a[j] &&
                  a[j] !== a[k] &&
                  a[i] !== a[k] &&
                  Math.max(a[i], a[j], a[k]) - Math.min(a[i], a[j], a[k]) === 2;
        add(kind, cells, 0, test);
      }
    }
  return { trials, skipped };
}

function violations(p: Puzzle, t: Intention, samples: number[][]) {
  if (p.fill) {
    const no = fillTest(t, true);
    return samples.filter((a) => fillMatches(no, a, fillLabels(p.n, a)));
  }
  const no = intentionRule(p, t, true);
  return samples.filter((a) => no.filter(Uint16Array.from(a, bit)));
}

export function suggest(p: Puzzle, req: Request, progress?: (r: Suggestions) => void): Suggestions {
  const base = p.fill ? new FillSearch(p) : new Engine(p);
  const answer = intendedAnswer(p, base instanceof Engine ? base : undefined);
  if (!answer.length) throw Error("There is no answer satisfying the public clues and every intention.");
  const target = p.intentions?.[req.target];
  const cap = Math.max(2, Math.min(req.cap, 5000));
  const { samples, capped, count } = base.search(cap, cap);
  function counterexample(q: Puzzle, e: Engine | FillSearch, budget: number) {
    const probe =
      e instanceof Engine
        ? new Engine(q, [...e.rules, intentionRule(q, target!, true)])
        : new FillSearch(q, [fillTest(target!, true)]);
    return probe.boundedSearch(0, 1, budget);
  }
  const wrong = target
    ? violations(p, target, samples)
    : samples.filter((a) => a.some((v, i) => v !== answer[i]));
  if (capped && target && !wrong.length) {
    const counter = counterexample(p, base, Infinity)!.solution;
    if (counter.length) wrong.push(counter);
  }
  const result: Suggestions = {
    answer,
    witness: wrong[0] ?? [],
    count,
    capped,
    eliminatedFrom: wrong.length,
    found: 0,
    skipped: 0,
    rows: [],
  };
  if (!wrong.length) {
    result.message = target
      ? "The public clues already force this intention."
      : "The public puzzle already has a unique answer.";
    return result;
  }
  const { trials, skipped } = proposals(p, req, answer);
  result.skipped = skipped;
  // Retain flexibility among intended answers when two clues rule out
  // the same counterexamples. Only proofs may earn a forced badge.
  const ranked = trials
    .map(({ clue, test }) => {
      let excluded = 0;
      for (const a of wrong) if (!test(a)) excluded++;
      let left = 0;
      if (excluded && !capped) for (const a of samples) if (test(a)) left++;
      return { clue, test, excluded, left };
    })
    .filter((x) => x.excluded)
    .sort((a, b) => b.excluded - a.excluded || b.left - a.left);
  result.found = ranked.length;
  let last = performance.now();
  for (const { clue, test, excluded, left } of ranked.slice(0, capped ? 48 : 300)) {
    const row: Suggestion = {
      clue,
      count: left,
      capped: false,
      excluded,
      removed: wrong.find((a) => !test(a))!,
      example: wrong.find((a) => test(a)) ?? [],
      status: excluded === wrong.length ? "forced" : "open",
    };
    if (capped) {
      const q = propose(p, clue);
      const engine = q.fill ? new FillSearch(q) : new Engine(q);
      const size = engine.boundedSearch(cap, 2, 5000);
      row.count = size?.count;
      row.capped = !!size?.capped;
      if (!row.example.length) {
        if (target) {
          const counter = counterexample(q, engine, 10000);
          row.example = counter?.solution ?? [];
          row.status = !counter ? "unresolved" : row.example.length ? "open" : "forced";
        } else {
          row.example = size?.samples.find((a) => a.some((v, i) => v !== answer[i])) ?? [];
          row.status = !size ? "unresolved" : size.count === 1 ? "forced" : "open";
        }
      }
    }
    result.rows.push(row);
    if (progress && performance.now() - last >= 160) {
      progress(result);
      last = performance.now();
    }
  }
  const order = { forced: 0, open: 1, unresolved: 2 };
  result.rows.sort((a, b) => order[a.status] - order[b.status] || b.excluded - a.excluded);
  if (!ranked.length)
    result.message = "No clue in this search removed a known alternative. Try another type or area.";
  return result;
}
