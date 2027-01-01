import { Engine } from "./engine.js";
import { binary, bit, compileElement, distinct, type Rule } from "./rules.js";
import {
  type Puzzle,
  type Kind,
  type ElementSpec,
  blank,
  enabled,
  groups,
  nameOf,
  rc,
  range,
} from "./model.js";
import type { Position } from "./logic.js";
import { hasDigits } from "./route.js";
import { digitList } from "./color-facts.js";
import { isGlobal, isStamp } from "./recipe.js";
import { relationGoal } from "./relation-survey.js";

export type Claim =
  | { kind: "digits"; cell: number; keep: number }
  | { kind: "relation"; cell: number; other: number; groups?: number[]; same: boolean };

export interface Premises {
  clues: number[];
  houses: number[];
  facts: number[];
}
export interface TestDeduction extends Premises {
  claim: Claim;
  // A saved proof may need only a weaker assumption than today's list.
  conditions?: [number, number][];
  budget?: number;
  reduce?: boolean;
}
export type Assessment = {
  status: "proved" | "refuted" | "inconsistent" | "unknown";
  example?: number[];
  cases?: number[][];
  visits: number;
};
export interface ProofReport {
  local: Assessment;
  public: Assessment;
  scope: number[];
  used: Premises;
  reduced: boolean;
  incomplete: boolean;
}

// Only select unconditional clues whose meaning can be isolated. A
// negative rule, for instance, depends on the full set of drawn marks.
const selfContained = new Set<Kind>([
  "values",
  "odd",
  "even",
  "thermo",
  "slow",
  "less",
  "whispers",
  "dot",
  "xv",
  "clone",
  "difference",
  "ratio",
  "unique",
  "killer",
  "sum",
  "arrow",
  "double",
  "segmentSum",
  "regionSum",
  "zipper",
  "renban",
  "lockout",
  "between",
  "machine",
  "custom",
  "pattern",
  "nabner",
  "entropy",
  "modular",
  "palindrome",
  "little",
  "rellik",
  "lunchbox",
  "multi",
  "quad",
]);
export function canCite(e: ElementSpec) {
  return (
    selfContained.has(e.kind) ||
    (e.kind === "recipe" && e.recipe?.type === "groups" && !isGlobal(e.recipe) && !isStamp(e.recipe))
  );
}
export function canTest(p: Puzzle) {
  return (
    hasDigits(p) &&
    !p.exterior &&
    !p.chaos &&
    !p.oneUp &&
    !p.field &&
    !p.route &&
    !p.fill &&
    !p.elements.some((e) => e.kind === "light" || e.kind === "reveal")
  );
}
export function proofHouseNames(p: Puzzle) {
  const h = enabled(p);
  return [h.rows && "Row", h.columns && "Column", h.regions && "Region"]
    .filter(Boolean)
    .flatMap((title) => range(p.n).map((i) => title + " " + (i + 1)));
}
export function clueCaption(e: ElementSpec) {
  if (e.kind === "dot") return e.value === 2 ? "Black dot" : "White dot";
  if (e.kind === "clone") return "Clone " + e.label;
  return nameOf(e) + (e.value === undefined ? "" : " " + e.value);
}
export function conclusion(n: number, claim: Claim) {
  if (claim.kind === "digits") {
    const odd = ((1 << n) - 1) & 0x5555;
    const name = claim.keep === odd ? "odd" : claim.keep === (((1 << n) - 1) & 0xaaaa) ? "even" : "";
    return (
      rc(claim.cell, n) +
      (name ? " must be " + name : " is one of " + digitList(claim.keep).split("").join(", "))
    );
  }
  return relationGoal(n, { reference: claim.cell, groups: claim.groups }, claim.other, claim.same).constraint!
    .label!;
}

export function proofScope(p: Puzzle, request: TestDeduction) {
  const { claim, clues, houses: units, facts } = request;
  const all = groups(p);
  const valid = (i: number, m: number) => Number.isInteger(i) && i >= 0 && i < m;
  const ids = (a: number[], m: number) =>
    Array.isArray(a) && a.length <= m && new Set(a).size === a.length && a.every((i) => valid(i, m));
  if (
    !canTest(p) ||
    !ids(clues, p.elements.length) ||
    !clues.every((i) => canCite(p.elements[i])) ||
    !ids(units, all.length) ||
    !ids(facts, p.n * p.n) ||
    !valid(claim.cell, p.n * p.n)
  )
    throw Error("Select public clues and cells on a fixed digit grid.");
  const cells = new Set([claim.cell, ...facts]);
  if (claim.kind === "relation") {
    if (typeof claim.same !== "boolean") throw Error("Choose a comparison.");
    relationGoal(p.n, { reference: claim.cell, groups: claim.groups }, claim.other, claim.same);
    cells.add(claim.other);
  } else if (claim.kind !== "digits" || !valid(claim.keep, (1 << p.n) - 1) || !claim.keep)
    throw Error("Choose at least one allowed digit and at least one excluded digit.");
  for (const i of clues) for (const cell of p.elements[i].cells) cells.add(cell);
  for (const i of units) for (const cell of all[i]) cells.add(cell);
  return [...cells].sort((a, b) => a - b);
}

function opposite(n: number, claim: Claim): Rule {
  if (claim.kind === "digits") {
    const { cell, keep } = claim;
    return { cells: [cell], filter: (b) => !!(b[cell] &= ~keep) };
  }
  const table = relationGoal(n, { reference: claim.cell, groups: claim.groups }, claim.other, !claim.same)
    .constraint!.table!;
  return binary(n, (a, b) => !!(table[a - 1] & bit(b)))(claim.cell, claim.other);
}

// Search for a counterexample first. Exhausting the negation is meaningful
// only if the cited premises themselves have a witness.
function assess(build: (deny: boolean) => Engine, scope: number[] | undefined, budget: number): Assessment {
  let visits = 0;
  for (const deny of [true, false]) {
    if (visits >= budget) return { status: "unknown", visits };
    const engine = build(deny);
    const found = engine.boundedSearch(0, 1, budget - visits);
    visits += Math.max(engine.visits, 1);
    if (!found) return { status: "unknown", visits };
    if (found.capped) {
      const example = found.solution;
      if (scope) {
        const keep = new Set(scope);
        for (let i = 0; i < example.length; i++) if (!keep.has(i)) example[i] = 0;
      }
      return { status: deny ? "refuted" : "proved", example, visits };
    }
  }
  return { status: "inconsistent", visits };
}

function isolated(p: Puzzle, s: Pick<Position, "masks">, request: TestDeduction, scope: number[]) {
  const { n } = p,
    full = (1 << n) - 1;
  const { clues, houses: units, facts } = request;
  const local = blank(n);
  local.regions = p.regions;
  local.houses = { rows: false, columns: false, regions: false };
  local.elements = clues.map((i) => p.elements[i]);
  const rules = local.elements.flatMap((e) => compileElement(local, e, false));
  const all = groups(p);
  for (const j of units) rules.push(distinct(all[j], n));
  if (rules.some((r) => r.cells.some((c) => !scope.includes(c))))
    throw Error("This clue depends on other cells.");
  const domains = new Uint16Array(n * n).fill(1);
  for (const i of scope) domains[i] = full;
  for (const i of facts) {
    const mask = request.conditions?.find(([cell]) => cell === i)?.[1] ?? s.masks[i];
    if (!Number.isInteger(mask) || mask < 1 || mask > full || s.masks[i] & ~mask)
      throw Error("Check the selected candidates.");
    domains[i] = mask;
  }
  return { rules, domains };
}

export function localProof(
  p: Puzzle,
  s: Pick<Position, "masks">,
  request: TestDeduction,
  budget = 12000,
  showCases = false,
) {
  const scope = proofScope(p, request);
  const { domains, rules } = isolated(p, s, request, scope);
  const no = opposite(p.n, request.claim);
  const build = (deny: boolean) =>
    new Engine({
      symbols: p.n,
      domains,
      filters: deny ? [no, ...rules] : rules,
    });
  const answer = assess(build, scope, budget);
  // A small complete table is useful evidence. Never label a sample as
  // the full set or strengthen a claim from an unfinished table.
  const left = budget - answer.visits;
  if (showCases && answer.example && scope.length <= 6 && left > 0) {
    const engine = build(false);
    const table = engine.boundedSearch(48, 48, Math.min(256, left));
    answer.visits += Math.max(1, engine.visits);
    if (table && !table.capped && table.count) {
      const keep = new Set(scope);
      for (const row of table.samples) for (let i = 0; i < row.length; i++) if (!keep.has(i)) row[i] = 0;
      const cell = request.claim.cell;
      answer.cases = table.samples.sort((a, b) => a[cell] - b[cell]);
    }
  }
  return answer;
}

function publicProof(p: Puzzle, s: Position, claim: Claim, budget: number) {
  const no = opposite(p.n, claim);
  return assess(
    (deny) => {
      const base = new Engine(p);
      const engine = deny ? new Engine(p, [no, ...base.rules]) : base;
      for (let i = 0; i < engine.root.length; i++) engine.root[i] &= s.masks[i];
      return engine;
    },
    undefined,
    budget,
  );
}

export function testDeduction(p: Puzzle, s: Position, request: TestDeduction): ProofReport {
  if (s.visible) throw Error("Do not use hidden clues as premises.");
  const budget = request.budget ?? 12000;
  if (!Number.isSafeInteger(budget) || budget < 0 || budget > 500000) throw Error("Invalid search budget.");
  let scope = proofScope(p, request);
  let local = localProof(p, s, request, budget, true);
  const whole = publicProof(p, s, request.claim, budget);
  let used: Premises = { clues: request.clues, houses: request.houses, facts: request.facts };
  let reduced = false,
    incomplete = false;
  if (request.reduce && local.status === "proved" && whole.status === "proved") {
    // Greedy deletion gives a sufficient subset. It does not establish
    // shortest proof length or exclude a different line of reasoning.
    let left = budget,
      remaining = 64;
    outer: for (const key of ["facts", "houses", "clues"] as const) {
      for (const item of used[key].slice().reverse()) {
        if (left <= 0 || !remaining--) {
          incomplete = true;
          break outer;
        }
        const trial = {
          ...used,
          [key]: used[key].filter((x) => x !== item),
          claim: request.claim,
          conditions: request.conditions,
        };
        const check = localProof(p, s, trial, Math.min(2048, left), true);
        left -= check.visits;
        if (check.status === "unknown") incomplete = true;
        if (check.status !== "proved") continue;
        used = { clues: trial.clues, houses: trial.houses, facts: trial.facts };
        scope = proofScope(p, trial);
        local = check;
        reduced = true;
      }
    }
  }
  return { scope, local, public: whole, used, reduced, incomplete };
}
