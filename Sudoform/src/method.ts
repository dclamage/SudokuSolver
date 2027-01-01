import { type ElementSpec, type Kind, type Puzzle, groups, range, rc } from "./model.js";
import type { Move, Position } from "./logic.js";
import {
  canCite,
  canTest,
  localProof,
  proofScope,
  clueCaption,
  conclusion,
  proofHouseNames,
  type TestDeduction,
  type Assessment,
} from "./deduction.js";
import { credit, itemKey, type Credit } from "./library-item.js";
import { readMethod, type Method } from "./method-model.js";
import { digitList } from "./color-facts.js";

const reversible = new Set<Kind>([
  "dot",
  "difference",
  "ratio",
  "xv",
  "clone",
  "unique",
  "renban",
  "killer",
  "sum",
  "whispers",
  "palindrome",
  "nabner",
  "entropy",
  "modular",
  "lockout",
  "between",
  "zipper",
  "double",
]);

// Equality here is a fast candidate filter. In particular, two placements
// can cross different region boundaries. Each match still needs a local proof.
export function clueKey(e: ElementSpec) {
  const m = e.machine;
  const r = e.recipe?.type === "groups" ? e.recipe : undefined;
  return JSON.stringify([
    e.kind,
    e.value,
    e.numbers,
    e.table,
    e.pattern,
    e.cuts,
    e.crossRegions,
    r && [r.split, r.calc, r.compare, r.span, r.shape, r.distinct],
    m && [
      m.boundary,
      m.states.map((x) => [x.start, x.accept]),
      m.transitions.map((x) => [x.from, x.on, x.to]),
    ],
  ]);
}

export function captureMethod(p: Puzzle, s: Position, q: TestDeduction, info: Credit, note = ""): Method {
  if (s.visible) throw Error("Techniques need a visible grid.");
  proofScope(p, q);
  if (q.claim.kind !== "digits") throw Error("Choose allowed digits to save this as a technique.");
  const rest = q.clues.slice().sort((a, b) => p.elements[b].cells.length - p.elements[a].cells.length);
  const slots = new Map<number, number>();
  const clues: Method["clues"] = [];
  if (!rest.length) throw Error("Cite a clue to use as a starting point.");
  while (rest.length) {
    const i = slots.size ? rest.findIndex((j) => p.elements[j].cells.some((c) => slots.has(c))) : 0;
    if (i < 0) throw Error("The clues must connect through shared cells. Try Trim premises.");
    const e = p.elements[rest.splice(i, 1)[0]];
    const indices = e.cells.map((c) => {
      if (!slots.has(c)) slots.set(c, slots.size);
      return slots.get(c)!;
    });
    clues.push({ key: clueKey(e), slots: indices });
  }
  const index = (i: number) => {
    if (!slots.has(i)) throw Error("Include the target and every cited candidate on the connected clues.");
    return slots.get(i)!;
  };
  const hs = groups(p);
  return readMethod({
    ...credit(info),
    format: "pencilshire-method-1",
    n: p.n,
    clues,
    houses: q.houses.map((i) => hs[i].filter((c) => slots.has(c)).map(index)),
    facts: q.facts.map((i) => [index(i), q.conditions?.find(([cell]) => cell === i)?.[1] ?? s.masks[i]]),
    target: index(q.claim.cell),
    keep: q.claim.keep,
    note,
  });
}

export interface Citation {
  key: string;
  pattern: string;
  request: TestDeduction;
  facts: [number, number][];
}
interface Verified {
  method: Method;
  citation: Citation;
  focus: number[];
  reason: string;
}
export interface MethodReview {
  matches: number;
  proved: number;
  ready: number;
  refuted: number;
  inconsistent: number;
  unknown: number;
  limited: boolean;
  example?: Citation;
  problem?: Citation;
}
const summary = (): MethodReview => ({
  matches: 0,
  proved: 0,
  ready: 0,
  refuted: 0,
  inconsistent: 0,
  unknown: 0,
  limited: false,
});

function explain(p: Puzzle, c: Citation, titles: string[], cases?: number[][]) {
  const q = c.request;
  const names = q.clues.map((i) => {
    const e = p.elements[i];
    return clueCaption(e).slice(0, 80) + " (" + e.cells.map((t) => rc(t, p.n)).join(", ") + ")";
  });
  for (const j of q.houses) names.push(titles[j]);
  for (const [i, m] of c.facts) names.push(rc(i, p.n) + " in " + digitList(m));
  const why = conclusion(p.n, q.claim);
  let text = "Checked locally using " + names.join(" · ") + ". ";
  if (cases) {
    const target = q.claim.cell;
    const arrow = q.clues
      .map((i) => p.elements[i])
      .find((e) => e.kind === "arrow" && e.cells[0] === target && e.cells.length === 3);
    if (arrow) {
      const [, a, b] = arrow.cells;
      const sums = [
        ...new Set(
          cases.map(
            (row) => Math.min(row[a], row[b]) + " + " + Math.max(row[a], row[b]) + " = " + row[target],
          ),
        ),
      ];
      if (sums.length <= 6) return text + "The possible sums are " + sums.join(", ") + ". So " + why + ".";
    }
    const digits = [...new Set(cases.map((row) => row[target]))];
    text += cases.length === 1 ? "The only assignment gives " : "The " + cases.length + " assignments give ";
    text += digits.join(", ") + " at " + rc(target, p.n) + ". So ";
  }
  return text + why + ".";
}

export function methodMove(v: Verified, s: Position): Move | undefined {
  const { citation, method, focus, reason } = v;
  const cell = citation.request.claim.cell;
  if (s.values[cell] || s.visible) return;
  const remove = s.masks[cell] & ~method.keep;
  if (!remove || !(s.masks[cell] & method.keep)) return;
  for (const [i, mask] of citation.facts) if (!s.masks[i] || s.masks[i] & ~mask) return;
  return { title: method.name, reason, focus, remove: [[cell, remove]], citation };
}

// Match shared roles before doing any search. Bind each new slot once,
// respecting loops and directed clues. Stop both combinatorial matching
// and proof work at explicit limits. Omitted matches never become moves.
export function prepareMethods(p: Puzzle, s: Position, budget = 24000) {
  const proofs: Verified[] = [];
  const reports = p.methods?.map(summary) ?? [];
  if (!reports.length || !canTest(p) || s.visible) return { proofs, reports };
  const index = new Map<string, number[]>();
  const methods = p.methods!;
  const keys = new Set(methods.filter((m) => m.n === p.n).flatMap((m) => m.clues.map((c) => c.key)));
  for (const [i, e] of p.elements.entries()) {
    if (!canCite(e) || e.cells.length > 64) continue;
    const key = clueKey(e);
    if (!keys.has(key)) continue;
    if (!index.has(key)) index.set(key, []);
    index.get(key)!.push(i);
  }
  const houses = groups(p),
    titles = proofHouseNames(p);
  let trials = 50000,
    remaining = 256;
  for (const [j, m] of methods.entries()) {
    const r = reports[j];
    if (m.n !== p.n || m.clues.some((c) => !index.has(c.key))) continue;
    const pattern = JSON.stringify([m.clues, m.houses, m.facts, m.target, m.keep]);
    const bound: number[] = [],
      clues: number[] = [];
    const seen = new Set<string>();
    const masks = range(p.n * p.n).map(() => (1 << p.n) - 1);
    const blocked = () => trials <= 0 || remaining <= 0 || budget <= 0;
    function match() {
      const units: number[] = [];
      for (const h of m.houses) {
        const i = houses.findIndex(
          (g, k) => !units.includes(k) && h.every((slot) => g.includes(bound[slot])),
        );
        if (i < 0) return;
        units.push(i);
      }
      const cell = bound[m.target];
      const facts = m.facts.map(([role, mask]): [number, number] => [bound[role], mask]);
      const key = JSON.stringify([cell, clues, units, facts]);
      if (seen.has(key)) return;
      seen.add(key);
      remaining--;
      r.matches++;
      const q: TestDeduction = {
        clues: clues.slice(),
        houses: units,
        facts: facts.map((a) => a[0]),
        claim: { kind: "digits", cell, keep: m.keep },
      };
      const citation: Citation = { key: itemKey(m), pattern, request: q, facts };
      for (const [i, mask] of facts) masks[i] = mask;
      const result: Assessment = localProof(
        p,
        { masks },
        q,
        Math.min(budget, 4096),
        bound.length <= 4 && !units.length,
      );
      budget -= result.visits;
      r[result.status]++;
      if (result.status !== "proved") {
        r.problem ??= citation;
        return;
      }
      const v: Verified = {
        method: m,
        citation,
        focus: proofScope(p, q),
        reason: explain(p, citation, titles, result.cases),
      };
      proofs.push(v);
      if (methodMove(v, s)) {
        if (!r.ready) r.example = citation;
        r.ready++;
      }
      r.example ??= citation;
    }
    function explore(depth: number) {
      if (depth === m.clues.length) {
        match();
        return;
      }
      const clause = m.clues[depth];
      const before = bound.length;
      for (const i of index.get(clause.key)!) {
        if (blocked()) {
          r.limited = true;
          return;
        }
        trials--;
        if (clues.includes(i)) continue;
        const e = p.elements[i],
          path = e.cells;
        if (path.length !== clause.slots.length) continue;
        const ways = path.length > 1 && reversible.has(e.kind) ? 2 : 1;
        for (let way = 0; way < ways; way++) {
          if (blocked()) {
            r.limited = true;
            return;
          }
          let ok = true;
          for (let k = 0; k < path.length; k++) {
            const slot = clause.slots[k],
              c = path[way ? path.length - 1 - k : k];
            if (slot < bound.length ? bound[slot] !== c : bound.includes(c)) {
              ok = false;
              break;
            }
            if (slot === bound.length) bound.push(c);
          }
          if (ok) {
            clues.push(i);
            explore(depth + 1);
            clues.pop();
          }
          bound.length = before;
        }
      }
    }
    explore(0);
  }
  return { proofs, reports };
}
