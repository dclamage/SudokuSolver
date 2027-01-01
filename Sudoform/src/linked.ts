import { declarations } from "./link-parameters.js";
import { answerReadings, checkRelations, regionInputs, type RelationInput } from "./region-inputs.js";
import { sharedHouse } from "./sum-support.js";
import { matchedSums } from "./matched-sums.js";
import { sameValues } from "./multiset.js";
import type { Puzzle, ElementSpec } from "./model.js";
import { signedSum } from "./signed-sum.js";
import { connectedValues, rectangularNeighbors } from "./connected.js";
import { sequenceCheck } from "./sequence-rules.js";
import { selectedHouse } from "./selected-house.js";
import { linkExpression, reserved, type LinkContext } from "./link-expressions.js";
import { afterExterior, hasDigits, routeOffset, stepVariables } from "./route.js";
import { type Board, type Rule, bit, digit, low, size } from "./rules.js";

export const appearances = {
  line: "Line",
  arrow: "Arrow shaft",
  start: "Circled start",
  cage: "Cage",
  dot: "Dot",
  ring: "Circles",
  none: "No mark",
};
export const readings = {
  digit: "Digits",
  field: "Layout",
  visit: "Visits",
  step: "Steps",
  region: "Same region",
  border: "Region changes",
};
export interface LinkInput {
  indices: number[];
  shape: keyof typeof appearances;
  color: string;
  read: keyof typeof readings;
}
export interface Linked {
  inputs: LinkInput[];
  unknowns: string;
  checks: string;
}
export const letter = (i: number) => String.fromCharCode(65 + i);
export const sameValueRule = "Each group contains the same values in any order. Repeats must match in number.";
export const brokenRule =
  "Add the digits along each loose arrow. The circles contain these sums in any order, with each sum appearing as often as it occurs.";
export const valueCheck = (n: number, method = "sameValues") =>
  method + "(" + Array.from({ length: n }, (_, k) => letter(k)).join(",") + ")";

export function resolveInputs(e: ElementSpec) {
  return e.linked!.inputs.map((a) => a.indices.map((j) => e.cells[j]));
}
export function bindInputs(e: ElementSpec, paths: number[][]) {
  e.cells = [...new Set(paths.flat())];
  e.linked!.inputs.forEach((a, k) => (a.indices = paths[k].map((i) => e.cells.indexOf(i))));
}

function parameters(source: string) {
  const names: string[] = [];
  let assignments: number[][] = [[]];
  for (const { name, lo, hi } of declarations(source)) {
    if (reserved.includes(name) || names.includes(name))
      throw Error("Choose a different name for " + name + ".");
    if (
      lo > hi ||
      hi > 999 ||
      hi - lo > 255 ||
      names.length >= 8 ||
      assignments.length * (hi - lo + 1) > 4096
    )
      throw Error("Use up to 8 unknowns with nonnegative ranges and at most 4,096 combinations.");
    names.push(name);
    assignments = assignments.flatMap((v) => Array.from({ length: hi - lo + 1 }, (_, k) => [...v, lo + k]));
  }
  return { names, assignments };
}

function bindings(p: Puzzle, e: ElementSpec) {
  const spec = e.linked!;
  if (
    !spec ||
    !Array.isArray(spec.inputs) ||
    !spec.inputs.length ||
    spec.inputs.length > 26 ||
    typeof spec.checks !== "string" ||
    spec.checks.length > 4096 ||
    typeof spec.unknowns !== "string" ||
    spec.unknowns.length > 500 ||
    typeof e.label !== "string" ||
    !e.label.trim() ||
    e.label.length > 80 ||
    typeof e.description !== "string" ||
    e.description.length > 2000
  )
    throw Error("Give the rule a name and choose up to 26 inputs.");
  const relations: RelationInput[] = [];
  const derived = new Map<string, number>();
  const index = new Map<number, number>(),
    addresses: number[] = [],
    seen = new Set<number>();
  const inputs = spec.inputs.map((a, k) => {
    if (
      !a ||
      !Array.isArray(a.indices) ||
      !a.indices.length ||
      a.indices.length > 256 ||
      a.indices.some((i) => !Number.isInteger(i) || i < 0 || i >= e.cells.length) ||
      typeof a.color !== "string" ||
      !/^#[0-9a-f]{6}$/i.test(a.color) ||
      !Object.hasOwn(appearances, a.shape) ||
      typeof a.shape !== "string" ||
      !Object.hasOwn(readings, a.read) ||
      typeof a.read !== "string"
    )
      throw Error("Choose cells and a visual for " + letter(k) + ".");
    if (a.shape === "dot" && a.indices.length !== 2)
      throw Error("A dot needs two cells in " + letter(k) + ".");
    if (
      (a.read === "digit" && !hasDigits(p)) ||
      (a.read === "field" && !p.field) ||
      ((a.read === "visit" || a.read === "step") && !p.route)
    )
      throw Error("Missing " + readings[a.read] + " layer for " + letter(k) + ".");
    a.indices.forEach((i) => seen.add(i));
    const ids = a.indices.map((j) => e.cells[j]);
    const border = a.read === "border";
    if ((border || a.read === "region") && ids.some((i) => i >= p.n * p.n))
      throw Error("Choose cells on the region grid for " + letter(k) + ".");
    if (border && ids.length < 2)
      throw Error("Choose at least two cells to read region changes in " + letter(k) + ".");
    const vars =
      border || a.read === "region"
        ? ids.slice(+border).map((other, j) => {
            const first = ids[border ? j : 0];
            const key = a.read + ":" + first + "," + other;
            if (!derived.has(key)) {
              derived.set(key, afterExterior(p) + relations.length);
              relations.push({ first, other, border });
            }
            return derived.get(key)!;
          })
        : a.read === "step"
          ? stepVariables(p, ids)
          : ids.map(
              (i) =>
                i +
                (a.read === "field"
                  ? hasDigits(p)
                    ? p.n * p.n
                    : 0
                  : a.read === "visit"
                    ? routeOffset(p)
                    : 0),
            );
    if (!vars.length || vars.includes(-1)) throw Error("Select neighboring steps for " + letter(k) + ".");
    return vars.map((i, j) => {
      if (!index.has(i)) {
        index.set(i, index.size);
        addresses.push(ids[j]);
      }
      return index.get(i)!;
    });
  });
  if (seen.size !== e.cells.length) throw Error("Unused cells in linked rule.");
  return { inputs, addresses, cells: [...index.keys()], relations };
}
// Graph checks bind once to the addressed variables. Never enumerate a
// table of every possible coloring of a large input.
export function connectionCheck(line: string) {
  const match = /^connected\s*\(\s*([A-Z])\s*,\s*(\d+(?:\s*,\s*\d+)*)\s*\)(?:\s*==\s*(\d+))?$/.exec(
    line.trim(),
  );
  if (!match) return;
  return {
    input: match[1].charCodeAt(0) - 65,
    values: match[2].split(",").map(Number),
    target: match[3] ? Number(match[3]) : undefined,
  };
}
export function digitSelection(line: string) {
  const match =
    /^everyDigit\s*\(\s*([A-Z])\s*,\s*([A-Z])\s*,\s*(\d+(?:\s*,\s*\d+)*)\s*\)(?:\s*==\s*(\d+))?$/.exec(
      line.trim(),
    );
  if (!match) return;
  return {
    digits: match[1].charCodeAt(0) - 65,
    labels: match[2].charCodeAt(0) - 65,
    tags: match[3].split(",").map(Number),
    copies: Number(match[4] ?? "1"),
  };
}
function parse(p: Puzzle, e: ElementSpec, withHouses = false) {
  const bound = bindings(p, e);
  const { names, assignments } = parameters(e.linked!.unknowns);
  const lines = e
    .linked!.checks.split(/[;\n]/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (!lines.length || lines.length > 32) throw Error("Write 1 to 32 checks. Each line must be true.");
  const flags = e.linked!.inputs.map((a) => a.read !== "digit");
  const clauses = lines.map((line, k) => {
    try {
      if (/^(sameValues|matchSums)\s*\(/.test(line)) {
        const match = /^(sameValues|matchSums)\s*\(\s*([A-Z](?:\s*,\s*[A-Z])+)\s*\)$/.exec(line);
        if (!match) throw Error("Write sameValues(A,B) or matchSums(A,B,C) on its own line.");
        const names = match[2].split(/\s*,\s*/);
        if (new Set(names).size !== names.length) throw Error("Choose different input letters.");
        const paths = names.map((id) => {
          const indices = bound.inputs[id.charCodeAt(0) - 65];
          if (!indices) throw Error("Draw input " + id + " first.");
          return indices.map((j) => bound.cells[j]);
        });
        const digitInputs = names.every((id) => !flags[id.charCodeAt(0) - 65]);
        if (match[1] === "matchSums") {
          if (!digitInputs) throw Error("Use digit inputs for matching sums.");
          const count = paths.length - 1;
          if (paths[0].length !== count)
            throw Error(`Choose ${count} circle${count === 1 ? "" : "s"} in ${names[0]}, one per arrow.`);
          for (let j = 1; j < paths.length; j++)
            if (paths[j].length > p.n)
              throw Error(`Use at most ${p.n} cells in ${names[j]}. Its total must fit one digit.`);
          return matchedSums(p, paths, withHouses);
        }
        const i = paths.findIndex((path) => path.length !== paths[0].length);
        if (i >= 0)
          throw Error(`${names[i]} has ${paths[i].length} values. Match ${names[0]} with ${paths[0].length}.`);
        return sameValues(paths, withHouses && digitInputs ? (a, b) => sharedHouse(p, [a, b]) : undefined);
      }
      if (/^everyDigit\s*\(/.test(line)) {
        const spec = digitSelection(line);
        if (!spec) throw Error("Use everyDigit(B,A,1) on its own line.");
        const { digits, labels, tags, copies } = spec;
        if (e.linked!.inputs[digits]?.read !== "digit")
          throw Error("Use a digit input for " + letter(digits) + ".");
        const other = e.linked!.inputs[labels];
        if (!other) throw Error("Draw input " + letter(labels) + " first.");
        const x = bound.inputs[digits],
          y = bound.inputs[labels];
        if (x.length !== y.length) throw Error("Choose the same number of readings in both inputs.");
        if (!Number.isInteger(copies) || copies < 1 || copies > Math.floor(256 / p.n))
          throw Error("Choose a positive count that fits on the grid.");
        if (x.length < p.n * copies)
          throw Error("Choose at least " + p.n * copies + " positions for this count.");
        const max = other.read === "digit" ? p.n : 2;
        if (new Set(tags).size !== tags.length || tags.some((d) => d < 1 || d > max))
          throw Error("Choose distinct values from 1 to " + max + " for " + letter(labels) + ".");
        return selectedHouse(
          p.n,
          y.map((i) => bound.cells[i]),
          x.map((i) => bound.cells[i]),
          tags.reduce((mask, d) => mask | bit(d), 0),
          copies,
        );
      }
      if (/^connected\s*\(/.test(line)) {
        const spec = connectionCheck(line);
        if (!spec) throw Error("Use connected(A,1,3) on its own line. Append == 5 for exactly five cells.");
        const { input, values, target } = spec;
        const a = e.linked!.inputs[input];
        if (!a || a.read === "step" || a.read === "border")
          throw Error("Choose a cell input for " + letter(input) + ".");
        const max = a.read === "digit" ? p.n : 2;
        if (values.some((d) => d < 1 || d > max) || new Set(values).size !== values.length)
          throw Error("Choose distinct values from 1 to " + max + " for " + letter(input) + ".");
        return connectedValues(
          bound.inputs[input].map((i) => bound.cells[i]),
          a.indices.map((i) => e.cells[i]),
          rectangularNeighbors(p.n),
          values.reduce((m, d) => m | bit(d), 0),
          target,
        );
      }
      const expr = linkExpression(line, bound.inputs, names, p.n, flags);
      const sequence = sequenceCheck(line, bound.inputs, bound.cells);
      if (sequence) return sequence;
      if (expr.comparison) {
        const { form, op } = expr.comparison;
        return signedSum(
          form.terms.map(([i]) => bound.cells[i]),
          form.terms.map(([, w]) => w),
          -form.offset,
          op,
        );
      }
      return expr;
    } catch (error) {
      throw Error("Check " + (k + 1) + " · " + (error as Error).message);
    }
  });
  return { ...bound, names, assignments, clauses };
}
export function checkLinked(p: Puzzle, e: ElementSpec) {
  parse(p, e);
}

export function linkProgram(p: Puzzle, e: ElementSpec, withHouses = false) {
  const { inputs, cells, addresses, names, assignments, clauses, relations } = parse(p, e, withHouses);
  const context: LinkContext = {
    values: new Uint8Array(cells.length),
    key: [],
    n: p.n,
    addresses,
    regions: p.regions,
    i: 0,
    d: 0,
    cell: 0,
  };
  // Eliminate impossible parameter combinations first. Only variables that
  // a clause reads contribute to its support table. For example, each Candy
  // Dot consults one color, even when all four form a permutation.
  let keys = assignments;
  let staticFailure = 0;
  for (const [index, c] of clauses.entries()) {
    if ("filter" in c || c.cells.length) continue;
    keys = keys.filter((key) => {
      context.key = key;
      return c.test(context);
    });
    if (!keys.length) {
      staticFailure = index + 1;
      break;
    }
  }
  const alive = new Uint8Array(keys.length);
  const tasks = clauses.flatMap((check, clause) => {
    if ("filter" in check)
      return [{ collect: check.filter, prune: () => true, clause, pending: () => false }];
    const c = check;
    if (!c.cells.length || !keys.length) return [];
    const groups = new Map<string, number>();
    const reps: number[][] = [];
    const slot = Uint16Array.from(keys, (key) => {
      const signature = c.unknowns.map((j) => key[j]).join(",");
      if (!groups.has(signature)) {
        groups.set(signature, groups.size);
        reps.push(key);
      }
      return groups.get(signature)!;
    });
    const vars = c.cells.map((i) => cells[i]),
      k = vars.length;
    const ok = new Uint8Array(reps.length);
    // Allocate compact support vectors lazily, and use exact evaluation
    // without a table for wide checks once their cells are determined.
    const tables: Uint16Array[] = [],
      union = new Uint16Array(k);
    // Small parameterized relations are repeatedly evaluated against the
    // same digit tuples. Keep only successful rows and intersect their bit
    // masks on subsequent visits. A fixed board still takes the direct path.
    const volume = p.n ** k;
    const compact = reps.length > 1 && volume * reps.length <= 4096;
    const differentPair =
      compact &&
      k === 2 &&
      withHouses &&
      inputs.every((_, i) => e.linked!.inputs[i].read === "digit") &&
      sharedHouse(p, vars);
    let rows: Uint16Array | undefined;
    function prepare() {
      const data: number[] = [];
      for (let j = 0; j < reps.length; j++) {
        context.key = reps[j];
        tables[j] ??= new Uint16Array(k);
        for (let t = 0; t < volume; t++) {
          let word = t;
          for (let i = 0; i < k; i++) {
            context.values[c.cells[i]] = (word % p.n) + 1;
            word = Math.floor(word / p.n);
          }
          if (differentPair && context.values[c.cells[0]] === context.values[c.cells[1]]) continue;
          if (!c.test(context)) continue;
          data.push(j);
          for (let i = 0; i < k; i++) data.push(bit(context.values[c.cells[i]]));
        }
      }
      return Uint16Array.from(data);
    }
    function lookup(b: Board, data: Uint16Array) {
      for (let j = 0; j < reps.length; j++) tables[j].fill(0);
      next: for (let t = 0; t < data.length; t += k + 1) {
        for (let i = 0; i < k; i++) if (!(b[vars[i]] & data[t + i + 1])) continue next;
        const key = data[t];
        ok[key] = 1;
        for (let i = 0; i < k; i++) tables[key][i] |= data[t + i + 1];
      }
    }
    let exact = false,
      wide = false;
    function collect(b: Board) {
      let combinations = 1;
      for (let i = 0; i < k; i++) {
        const mask = b[vars[i]];
        if (!mask) return false;
        combinations *= size[mask];
        if (combinations === 1) context.values[c.cells[i]] = digit(mask);
      }
      exact = combinations === 1;
      wide = !exact && combinations * reps.length > 4096;
      if (wide) return true;
      ok.fill(0);
      if (compact && !rows && !exact && combinations * 4 >= volume) rows = prepare();
      if (rows) lookup(b, rows);
      else
        for (let j = 0; j < reps.length; j++) {
          context.key = reps[j];
          if (exact) {
            ok[j] = +c.test(context);
            continue;
          }
          const support = (tables[j] ??= new Uint16Array(k));
          support.fill(0);
          function visit(i: number) {
            if (i === k) {
              if (c.test(context)) {
                ok[j] = 1;
                for (let t = 0; t < k; t++) support[t] |= bit(context.values[c.cells[t]]);
              }
              return;
            }
            for (let m = b[vars[i]]; m; m &= m - 1) {
              context.values[c.cells[i]] = digit(low(m));
              visit(i + 1);
            }
          }
          visit(0);
        }
      let any = false;
      for (let j = 0; j < keys.length; j++)
        if (alive[j]) {
          if (!ok[slot[j]]) alive[j] = 0;
          else any = true;
        }
      return any;
    }
    function prune(b: Board) {
      if (exact || wide) return true;
      union.fill(0);
      // A setup probe may project several choices from the same collected supports.
      ok.fill(0);
      for (let k = 0; k < keys.length; k++)
        if (alive[k] && !ok[slot[k]]) {
          const t = tables[slot[k]];
          for (let j = 0; j < union.length; j++) union[j] |= t[j];
          ok[slot[k]] = 1;
        }
      for (let j = 0; j < vars.length; j++) if (!(b[vars[j]] &= union[j])) return false;
      return true;
    }
    return [{ collect, prune, clause, pending: () => wide }];
  });
  let failure = 0;
  function collect(b: Board) {
    alive.fill(1);
    failure = staticFailure;
    if (!keys.length) return false;
    for (const t of tasks)
      if (!t.collect(b)) {
        failure = t.clause + 1;
        return false;
      }
    return true;
  }
  function prune(b: Board) {
    for (const t of tasks)
      if (!t.prune(b)) {
        failure = t.clause + 1;
        return false;
      }
    return true;
  }
  const rule: Rule = { cells, filter: (b) => collect(b) && prune(b) };
  function inspect(b: Board) {
    const valid = rule.filter(b);
    const possible = valid ? keys.filter((_, i) => alive[i]) : [];
    const values = names.map((name, j) => ({ name, values: [...new Set(possible.map((key) => key[j]))] }));
    return { valid, failure, values, combinations: possible.length, pending: tasks.some((t) => t.pending()) };
  }
  // Give a standalone compiled check directly to the solver's rule queue.
  const native = clauses.length === 1 && "filter" in clauses[0] ? clauses[0] : rule;
  const vars = inputs.map((group) => group.map((i) => cells[i]));
  const wrap = (r: Rule) => (relations.length ? regionInputs(p, r, relations, cells) : r);
  return {
    rule: wrap(native),
    // A joint rule intersects projected keys between these two passes.
    phases: () => ({
      keys,
      names,
      alive,
      collect: wrap({ cells, filter: collect }).filter,
      prune: wrap({ cells, filter: prune }).filter,
    }),
    inspect,
    inputs: vars,
    relations,
    read: (answer: number[]) => answerReadings(p, vars, relations, answer),
  };
}

// The scratch board deliberately omits givens, houses and other clues.
// Intersect shared variable domains so a repeated cell can't take two values.
export function testLinked(p: Puzzle, e: ElementSpec, sample: string) {
  const { inputs, inspect, relations } = linkProgram(p, e);
  const groups = sample.trim().split(/[\s|,]+/);
  const b = new Uint16Array(afterExterior(p) + relations.length).fill(3);
  if (hasDigits(p)) b.fill((1 << p.n) - 1, 0, p.n * p.n);
  if (groups.length !== inputs.length)
    throw Error("Enter one sample per input in order, separated by spaces.");
  inputs.forEach((vars, k) => {
    const raw = groups[k].toUpperCase();
    if (raw.length !== vars.length)
      throw Error(
        `${letter(k)} needs ${vars.length} value${vars.length === 1 ? "" : "s"}. Use . for a blank.`,
      );
    const max = e.linked!.inputs[k].read === "digit" ? p.n : 2;
    vars.forEach((id, i) => {
      if (raw[i] === ".") return;
      const d = parseInt(raw[i], 17);
      if (!d || d > max) throw Error(`Use 1–${max.toString(17).toUpperCase()} in ${letter(k)}.`);
      if (!(b[id] &= bit(d)))
        throw Error(`${letter(k)}${i + 1} conflicts with another value for the same input cell.`);
    });
  });
  checkRelations(p, b, relations);
  const complete = inputs.every((input) => input.every((id) => size[b[id]] === 1));
  return { complete, ...inspect(b) };
}
