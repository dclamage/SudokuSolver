import { indexTest } from "./index-machine.js";
import { equalitySelector } from "./equality-selector.js";
import { countHouses } from "./machine-search.js";
import { distinctSubtotals } from "./house-sums.js";
import { houseBundle } from "./house-bundles.js";
import { segmentCounts } from "./segment-counts.js";
import { combineMultisets } from "./multiset.js";
import { equalTotals, sharedHouse } from "./sum-support.js";
import { acceptsCount } from "./blocks.js";
import { reduceGroup } from "./branch-truth.js";
import { ruleGroup, type Puzzle, type ElementSpec } from "./model.js";
import { type Rule, type Board, bit, low, size, digit, binary, compileElement } from "./rules.js";

// Flatten small AND/OR trees of digit tests at compile time. Each term
// restricts only its named cells. After two viable terms, only cells
// restricted by both can still lose a digit. Bound the expansion before
// distributing any product so large expressions use the general filter.
function valueAlternatives(group: NonNullable<ElementSpec["group"]>, cells: number[]): Rule | undefined {
  type Term = Map<number, number>;
  function expand(e: ElementSpec): Term[] | undefined {
    if (e.kind === "values")
      return [new Map(e.cells.map((i) => [i, e.numbers!.reduce((m, d) => m | bit(d), 0)]))];
    if (e.kind !== "group" || !e.group || !["any", "all"].includes(e.group.join)) return;
    const all = e.group.join === "all";
    let terms: Term[] = all ? [new Map()] : [];
    for (const child of e.group.children) {
      const choices = expand(child);
      if (!choices || (all ? terms.length * choices.length : terms.length + choices.length) > 64) return;
      if (!all) terms.push(...choices);
      else {
        const product: Term[] = [];
        for (const a of terms)
          for (const b of choices) {
            const term = new Map(a);
            for (const [i, m] of b) term.set(i, (term.get(i) ?? 65535) & m);
            product.push(term);
          }
        terms = product;
      }
    }
    return terms;
  }
  const terms = expand({ kind: "group", cells, group });
  if (!terms) return;
  const width = Math.max(...cells) + 1;
  const masks = terms.map((term) => {
    const row = new Uint16Array(width).fill(65535);
    for (const [i, mask] of term) row[i] = mask;
    return row;
  });
  const indices = terms.map((term) => [...term.keys()]);
  const common = new Uint16Array(cells.length),
    keep = new Uint16Array(width);
  return {
    cells,
    filter(b) {
      let length = -1;
      options: for (let t = 0; t < masks.length; t++) {
        const row = masks[t],
          ids = indices[t];
        for (let j = 0; j < ids.length; j++) if (!(b[ids[j]] & row[ids[j]])) continue options;
        const first = length < 0;
        let end = 0;
        for (let j = 0; j < (first ? ids.length : length); j++) {
          const i = first ? ids[j] : common[j];
          const union = first ? row[i] : keep[i] | row[i];
          if (b[i] & ~union) {
            keep[i] = union;
            common[end++] = i;
          }
        }
        if (!end) return true;
        length = end;
      }
      for (let j = 0; j < length; j++) b[common[j]] &= keep[common[j]];
      return length >= 0;
    },
  };
}

// A placement can bind several labels as well as testing an expensive
// clue. Test those labels together before touching the clue. Keep the
// original branches for independent search and logical explanations.
function guardedBranch(n: number, rules: Rule[]) {
  if (rules.length < 3) return rules;
  const guards = rules.filter((r) => r.source?.kind === "values");
  if (guards.length < 2 || guards.length === rules.length) return rules;
  const masks = new Map<number, number>();
  for (const { source, cells } of guards) {
    const allowed = source!.numbers!.reduce((m, d) => m | bit(d), 0);
    for (const i of cells) masks.set(i, (masks.get(i) ?? 65535) & allowed);
  }
  const cells = [...masks.keys()], allowed = [...masks.values()];
  const guard: Rule = {
    cells,
    filter(b) {
      for (let j = 0; j < cells.length; j++) if (!(b[cells[j]] &= allowed[j])) return false;
      return true;
    },
  };
  const rest = rules.filter((r) => r.source?.kind !== "values");
  // A complete list of required digits implies a distinct set only
  // inside this branch. Use its reduced domains in the other checks.
  if (!rest.some((r) => r.source?.kind === "machine")) return [guard, ...rest];
  const combined = countHouses(n, rest);
  if (combined === rest) return [guard, ...rest];
  const units = combined.filter((r) => r.distinct);
  for (const { runs } of combined) {
    if (runs?.length !== 2 || runs[0].length !== 1 || runs[1].length !== 1) continue;
    const a = runs[0][0], b = runs[1][0];
    if (a !== b && units.some((u) => u.cells.includes(a) && u.cells.includes(b)))
      return [{ cells: [], filter: () => false }];
  }
  return [guard, ...units, ...combined.filter((r) => !r.distinct)];
}

// For an inclusive OR, only eliminations shared by every surviving
// branch are justified. Stop as soon as their intersection is empty.
export function anyBranch(cells: number[], branches: Rule[][], scratch: Board): Rule {
  const lost = new Uint16Array(scratch.length);
  const common = new Uint16Array(cells.length);
  return {
    cells,
    pivots: branches.flatMap((branch) => branch.flatMap((rule) => rule.pivots ?? [])),
    decisionCells: branches.some((branch) => branch.some((r) => r.decisionCells))
      ? [...new Set(branches.flatMap((branch) => branch.flatMap((r) => r.decisionCells ?? r.cells)))]
      : undefined,
    filter(b) {
      let count = -1;
      next: for (let j = 0; j < branches.length; j++) {
        // Include untouched cells. An alternative mentioning only part of
        // the grid allows all candidates in every other cell.
        if (b.length <= scratch.length) scratch.set(b);
        else for (let k = 0; k < cells.length; k++) scratch[cells[k]] = b[cells[k]];
        const branch = branches[j];
        for (let k = 0; k < branch.length; k++) if (!branch[k].filter(scratch)) continue next;
        const first = count < 0;
        let end = 0;
        for (let k = 0; k < (first ? cells.length : count); k++) {
          const i = first ? cells[k] : common[k];
          const mask = (first ? b[i] : lost[i]) & ~scratch[i];
          if (mask) {
            lost[i] = mask;
            common[end++] = i;
          }
        }
        if (!end) return true;
        count = end;
      }
      for (let j = 0; j < count; j++) b[common[j]] &= ~lost[common[j]];
      return count >= 0;
    },
  };
}

// All k-way combinations of n requirements mean "at least k of n".
// A requirement may itself be a conjunction. Group identical clues by
// the alternatives they occur in, then verify the full combination set.
function thresholdChoice(group: NonNullable<ElementSpec["group"]>) {
  const branches = group.children;
  if (group.join !== "any" || branches.length < 3) return;
  const width = branches[0].group?.children.length;
  if (
    !width ||
    width < 2 ||
    !branches.every((e) => e.kind === "group" && e.group?.join === "all" && e.group.children.length === width)
  )
    return;
  const clues = new Map<string, { clue: ElementSpec; terms: number[] }>();
  for (let i = 0; i < branches.length; i++) {
    for (const clue of branches[i].group!.children) {
      const key = JSON.stringify(clue);
      if (!clues.has(key)) clues.set(key, { clue, terms: [] });
      const terms = clues.get(key)!.terms;
      if (terms.at(-1) !== i) terms.push(i);
    }
  }
  const bundles = new Map<string, ElementSpec[]>();
  const choices = branches.map(() => [] as number[]);
  for (const { clue, terms } of clues.values()) {
    const key = terms.join();
    if (!bundles.has(key)) {
      for (const i of terms) choices[i].push(bundles.size);
      bundles.set(key, []);
    }
    bundles.get(key)!.push(clue);
  }
  const k = choices[0].length;
  const n = bundles.size;
  if (k < 2 || k >= n || !choices.every((ids) => ids.length === k)) return;
  let combinations = 1;
  for (let i = 1; i <= Math.min(k, n - k); i++) {
    combinations = (combinations * (n - i + 1)) / i;
    if (combinations > choices.length) return;
  }
  if (new Set(choices.map((ids) => ids.join())).size !== combinations) return;
  return {
    join: "count" as const,
    operator: "ge" as const,
    threshold: k,
    children: Array.from(bundles.values(), (parts) => parts.length === 1 ? parts[0] : ruleGroup("all", parts)),
  };
}

// X = Y + D or Y = X + D. A single shift finds every supporting
// pair for a given D. Only the smaller endpoint can equal D.
function difference(p: Puzzle, cells: number[], options: Rule[][], withHouses: boolean): Rule | undefined {
  if (cells.length !== 3 || options.length !== 2) return;
  const targets = [];
  for (const branch of options) {
    if (branch.length !== 1) return;
    const { runs, cells } = branch[0];
    if (runs?.length !== 2 || cells.length !== 3 || new Set(cells).size !== 3) return;
    const single = runs.find((run) => run.length === 1);
    if (!single) return;
    targets.push(single[0]);
  }
  const [x, y] = targets;
  if (x === y) return;
  const z = cells.find((i) => i !== x && i !== y)!;
  const distinctX = withHouses && sharedHouse(p, [x, z]);
  const distinctY = withHouses && sharedHouse(p, [y, z]);
  return {
    cells,
    filter(b) {
      let xs = 0,
        ys = 0,
        zs = 0;
      for (let m = b[z]; m; m &= m - 1) {
        const at = low(m),
          d = digit(at);
        const smallX = b[x] & (b[y] >>> d) & (distinctX ? ~at : -1);
        const smallY = b[y] & (b[x] >>> d) & (distinctY ? ~at : -1);
        if (!(smallX | smallY)) continue;
        xs |= smallX | (smallY << d);
        ys |= smallY | (smallX << d);
        zs |= at;
      }
      if (!zs) return false;
      b[x] = xs;
      b[y] = ys;
      b[z] = zs;
      return true;
    },
  };
}

// A branch can expand to several propagators. They must succeed together,
// and no tentative eliminations may escape into another branch.
export function choiceRules(p: Puzzle, group: NonNullable<ElementSpec["group"]>, withHouses = false): Rule[] {
  const reduced = reduceGroup(p, group, withHouses);
  if (typeof reduced === "boolean") return reduced ? [] : [{ cells: [], filter: () => false }];
  group = thresholdChoice(reduced) ?? reduced;
  const selector = equalitySelector(group);
  if (selector) return [selector];
  if (withHouses && group.join === "any") {
    const counts = segmentCounts(p, group.children);
    if (counts) return [counts];
  }
  if (withHouses && group.join === "all" && group.children.length >= 3) {
    const sums = group.children.filter((e) => e.kind === "segmentSum");
    const table = houseBundle(p, sums);
    if (table) {
      // Other requirements still have to hold in this same branch.
      const rest = group.children.filter((e) => e.kind !== "segmentSum");
      return rest.length ? [table, ...choiceRules(p, { join: "all", children: rest }, withHouses)] : [table];
    }
  }
  // A digit can select which cage receives a total. Reject that digit
  // when the sum requires a repeat. Only unconditional uniqueness applies
  // across branches. The stronger sum filter costs more on ordinary ORs.
  const selected =
    withHouses && p.n <= 9 && group.join === "all" && group.children.some((e) => e.kind === "values");
  const branches = group.children.map((child) => {
    const cells = child.cells;
    if (withHouses && group.join === "all" && child.kind === "machine") {
      const guard = indexTest(p.n, child);
      if (guard) return { rules: [guard], cells, guard };
    }
    if (
      selected &&
      child.kind === "sum" &&
      cells.length >= 3 &&
      cells.length <= p.n &&
      p.elements.some(
        (e) => e.kind === "unique" && e.cells.length === cells.length && cells.every((i) => e.cells.includes(i)),
      ) &&
      new Set(cells).size === cells.length
    )
      return { rules: [equalTotals(p, [cells], child.value!, true)], cells };
    // Preserve the source of each requirement inside a layout. An
    // isolated branch can then use the ordinary cage and line optimizers.
    const rules =
      group.join === "any" && child.group?.join === "all"
        ? choiceRules(p, child.group, withHouses)
        : compileElement(p, child, withHouses);
    return { rules, cells: [...new Set(rules.flatMap((r) => r.cells))] };
  });
  if (group.join === "all") {
    const rules = distinctSubtotals(
      combineMultisets(
        p.n,
        branches.flatMap((b) => b.rules),
      ),
    );
    // A selector can reject the branch before the expensive clue runs.
    // Check it again if that clue narrows the controlling digit.
    const guard = branches.find((b) => b.guard)?.guard;
    return guard && rules[0] !== guard ? [guard, ...rules] : rules;
  }
  const cells = [...new Set(branches.flatMap((b) => b.cells))];
  const scratch = new Uint16Array(Math.max(p.n * p.n, ...cells.map((i) => i + 1)));
  const allowed = Array.from({ length: branches.length + 1 }, (_, i) =>
    acceptsCount(group, i, branches.length),
  );
  // Compile small relations once. This also provides exact negative support
  // and ordinary weak links for one- and two-cell choices.
  if (cells.length <= 2) {
    const [i, j] = cells;
    const test = (a: number, b: number) => {
      let count = 0;
      for (const branch of branches) {
        if (i !== undefined) scratch[i] = bit(a);
        if (j !== undefined) scratch[j] = bit(b);
        if (branch.rules.every((r) => r.filter(scratch))) count++;
      }
      return allowed[count];
    };
    if (cells.length === 2) return [binary(p.n, test)(i, j)];
    if (!cells.length) return [{ cells, filter: () => test(0, 0) }];
    let mask = 0;
    for (let a = 1; a <= p.n; a++) if (test(a, 0)) mask |= bit(a);
    return [{ cells, filter: (b) => !!(b[i] &= mask) }];
  }
  // An OR of individual candidate tests is a clause. Repeated tests
  // on the same cell share a mask. Only the last live cell can be forced.
  if (group.join === "any" && group.children.every((e) => e.kind === "values" && e.cells.length === 1)) {
    const masks = new Uint16Array(scratch.length);
    for (const e of group.children) for (const d of e.numbers!) masks[e.cells[0]] |= bit(d);
    return [
      {
        cells,
        filter(b) {
          let last = -1;
          for (const i of cells)
            if (b[i] & masks[i]) {
              if (last !== -1) return true;
              last = i;
            }
          if (last < 0) return false;
          b[last] &= masks[last];
          return true;
        },
      },
    ];
  }
  if (group.join === "any") {
    const flat = valueAlternatives(group, cells);
    if (flat) return [flat];
    const options = branches.map((b) => b.rules);
    const gap = difference(p, cells, options, withHouses);
    if (gap) return [gap];
    const rule = anyBranch(cells, options.map((branch) => guardedBranch(p.n, branch)), scratch);
    if (p.n <= 10 && options.some((br) => br.some((r) => r.signed || r.source?.kind === "sum")))
      rule.sumChoices = options;
    if (
      options.length &&
      options.every((br) => br.length === 1 && br[0].runs?.length === 2 && br[0].cells.length >= 4)
    )
      rule.runChoices = options.map(([r]) => r.runs!);
    // In a single wide choice, independent checks can eliminate whole
    // layouts. For small nested choices keep only the contradiction probe.
    if (
      cells.length >= 2 * p.n &&
      options.length >= 3 &&
      options.length <= 64 &&
      group.children.every((e) => e.group?.join === "all")
    ) {
      const layouts = options.length >= 8;
      const nested =
        options.length <= 6 && group.children.some((e) => e.group!.children.some((c) => c.group?.join === "any"));
      if (layouts || nested) rule.alternatives = { branches: options, layouts };
    }
    return [rule];
  }
  if (
    group.join === "count" &&
    group.operator === "ge" &&
    cells.length === branches.reduce((n, child) => n + child.cells.length, 0)
  ) {
    // With disjoint branches a candidate can affect at most one vote.
    // At the threshold every remaining vote is required. Above it no
    // individual vote is needed, so stop as soon as we find one spare.
    const minimum = group.threshold ?? 1;
    const viable = new Uint32Array(branches.length);
    const pivots = branches.flatMap((br) => br.rules.flatMap((r) => r.pivots ?? []));
    return [{
      cells,
      pivots,
      filter(b) {
        let count = 0;
        next: for (let h = 0; h < branches.length; h++) {
          const { cells, rules } = branches[h];
          for (let j = 0; j < cells.length; j++) scratch[cells[j]] = b[cells[j]];
          for (let j = 0; j < rules.length; j++) if (!rules[j].filter(scratch)) continue next;
          viable[count++] = h;
          if (count > minimum) return true;
        }
        if (count < minimum) return false;
        for (let h = 0; h < count; h++) {
          const cells = branches[viable[h]].cells;
          for (let j = 0; j < cells.length; j++) b[cells[j]] = scratch[cells[j]];
        }
        return true;
      },
    }];
  }
  const lost = new Uint16Array(cells.length * 16);
  const base = new Uint16Array(scratch.length);
  cells.forEach((i, j) => (base[i] = j * 16));
  return [
    {
      cells,
      filter(b: Board) {
        lost.fill(0);
        let required = 0,
          possible = 0;
        for (const child of branches) {
          let fixed = true;
          for (const i of child.cells) {
            scratch[i] = b[i];
            if (size[b[i]] > 1) fixed = false;
          }
          let ok = true;
          for (const r of child.rules)
            if (!r.filter(scratch)) {
              ok = false;
              break;
            }
          if (!ok) continue;
          possible++;
          if (fixed) required++;
          else
            for (const i of child.cells)
              for (let m = b[i] & ~scratch[i]; m; m &= m - 1) lost[base[i] + digit(low(m)) - 1]++;
        }
        // The interval can overestimate what overlapping branches can do.
        // It collapses to the exact truth count on every complete assignment.
        let minimum = required;
        while (minimum <= possible && !allowed[minimum]) minimum++;
        if (minimum > possible) return false;
        if (minimum === required) return true;
        for (const i of cells) {
          for (let m = b[i]; m; m &= m - 1)
            if (possible - lost[base[i] + digit(low(m)) - 1] < minimum) b[i] &= ~low(m);
          if (!b[i]) return false;
        }
        return true;
      },
    },
  ];
}
