import { orderedPairs } from "./ordered-pairs.js";
import { houseComplement } from "./house-sums.js";
import { neighborCounts } from "./neighbor-counts.js";
import { ForbiddenTuples } from "./forbidden-tuples.js";
import { threeCellMachines } from "./three-cell-machines.js";
import { occurrences } from "./occurrences.js";
import { circleTotals } from "./circle-totals.js";
import { countingCircles, countingGroups } from "./counting-circles.js";
import { deterministic } from "./deterministic.js";
import { combineMultisets } from "./multiset.js";
import { indexedMachines } from "./index-machine.js";
import type { ElementSpec } from "./model.js";
import { bit, digit, distinct, low, size, type Rule } from "./rules.js";
import { sandwich } from "./sandwich.js";

type DFA = NonNullable<ReturnType<typeof deterministic>>;

// By induction, every ordering of a distinct set must lead to the same
// state, whichever digit came last. Otherwise retain the sequential rule.
function setStates(a: DFA, n: number, length: number, start: number) {
  const state = new Uint8Array(1 << n);
  state[0] = start;
  for (let mask = 1; mask < state.length; mask++) {
    if (size[mask] > length) continue;
    let end = -1;
    for (let m = mask; m; m &= m - 1) {
      const d = low(m),
        next = a.next[state[mask ^ d] * n + digit(d) - 1];
      if (end >= 0 && end !== next) return;
      end = next;
    }
    state[mask] = end;
  }
  return state;
}

function acceptedSets(a: DFA, n: number, length: number) {
  const state = setStates(a, n, length, a.start);
  if (!state) return;
  const sets: number[] = [];
  for (let m = 1; m < state.length; m++) if (size[m] === length && a.accept[state[m]]) sets.push(m);
  return sets;
}

// Some alternatives compare two short collections of distinct digits,
// e.g. either group may total twice the other. Prove order independence
// separately within each half. The second half starts at the state reached
// by the first, so the relation between the two sets can be arbitrary.
function pairedSets(n: number, variants: ElementSpec[], units: Rule[]): Rule | undefined {
  const cells = variants[0].cells;
  const width = cells.length / 2;
  if (
    (width !== 2 && width !== 3) ||
    new Set(cells).size !== cells.length ||
    !variants.every(
      (e) =>
        e.kind === "machine" && e.cells.length === cells.length && e.cells.every((i, j) => i === cells[j]),
    )
  )
    return;
  const distinct = (part: number[]) => units.some((u) => part.every((i) => u.cells.includes(i)));
  const whole = distinct(cells);
  if (!whole && (!distinct(cells.slice(0, width)) || !distinct(cells.slice(width)))) return;
  const masks: number[] = [];
  for (let m = 1; m < 1 << n; m++) if (size[m] === width) masks.push(m);
  const pairs = new Set<number>();
  for (const e of variants) {
    const a = deterministic(e, n);
    if (!a) return;
    const left = setStates(a, n, width, a.start);
    if (!left) return;
    const tails = new Map<number, Uint8Array>();
    for (const l of masks) {
      const start = left[l];
      let right = tails.get(start);
      if (!right) {
        right = setStates(a, n, width, start);
        if (!right) return;
        tails.set(start, right);
      }
      for (const r of masks) {
        if (whole && l & r) continue;
        if (a.accept[right[r]]) pairs.add(l | (r << n));
      }
      if (pairs.size > 1024) return;
    }
  }
  const allowed = Uint32Array.from(pairs);
  const full = (1 << n) - 1;
  return {
    cells,
    filter(b) {
      let pool = 0,
        fixed = 0;
      for (let j = 0; j < cells.length; j++) {
        const m = b[cells[j]];
        const bits = j < width ? m : m << n;
        pool |= bits;
        if (size[m] === 1) fixed |= bits;
      }
      // Membership and fixed digits suffice for a bound. The distinct
      // rules enforce the actual placement, including on completed boards.
      let keep = 0;
      for (let j = 0; j < allowed.length; j++) {
        const pair = allowed[j];
        if (pair & ~pool || fixed & ~pair) continue;
        keep |= pair;
        if (keep === pool) return true;
      }
      if (!keep) return false;
      for (let j = 0; j < width; j++) {
        if (!(b[cells[j]] &= keep & full) || !(b[cells[j + width]] &= keep >>> n)) return false;
      }
      return true;
    },
  };
}

// Classify every permutation of a house by its sandwich sum. For each
// (used digits, state), memoize the totals seen so far (0..42 on a 9).
// One disagreement, including a missing transition, rejects the rewrite.
function totals(a: DFA, n: number, bread: number) {
  const full = (1 << n) - 1;
  const flags = new Uint8Array(43);
  const seen = new Uint32Array((a.accept.length + 1) << (n + 1));
  function visit(state: number, used: number, total: number): boolean {
    if (used === full) {
      const value = a.accept[state] ? 1 : 2;
      if (flags[total] && flags[total] !== value) return false;
      flags[total] = value;
      return true;
    }
    const key = (((state << n) | used) << 1) + (total >>> 5);
    const mark = 1 << total;
    if (seen[key] & mark) return true;
    seen[key] |= mark;
    const inside = size[used & bread] === 1;
    for (let m = full ^ used; m; m &= m - 1) {
      const d = low(m),
        v = digit(d);
      if (!visit(a.next[state * n + v - 1], used | d, inside && !(d & bread) ? total + v : total))
        return false;
    }
    return true;
  }
  if (visit(a.start, 0, 0)) return flags;
}

export function combineCounts(n: number, rules: Rule[], units: Rule[]) {
  for (const group of countingGroups(n, rules)) {
    rules = rules.filter((r) => !group.includes(r));
    rules.push(
      countingCircles(
        n,
        group[0].cells,
        units.filter((u) => u.house),
      ),
    );
  }
  return rules;
}

// Recognize machines whose state can change on just one digit. Trace
// that digit through the actual automaton to get every accepted count.
function singleDigitCounter(e: ElementSpec, n: number) {
  const a = deterministic(e, n);
  if (!a || a.start < 0) return;
  let active = 0;
  for (let s = 0; s < a.accept.length; s++) {
    for (let d = 1; d <= n; d++) if (a.next[s * n + d - 1] !== s) active |= bit(d);
    if (size[active] > 1) return;
  }
  if (!active) return;
  return { a, d: active };
}

export function repetition(e: ElementSpec, n: number, limit = e.cells.length) {
  const counter = singleDigitCounter(e, n);
  if (!counter) return;
  const { a, d: active } = counter;
  let mask = Number(a.accept[a.start]),
    state = a.start;
  for (let j = 1; j <= limit; j++) {
    state = a.next[state * n + digit(active) - 1];
    if (a.accept[state]) mask |= 1 << j;
  }
  return { d: active, mask };
}

// A piece occupies exactly k slots. If every alternative places its
// label on k different slots, those are all its possible footprints.
// Keep the original choice for its other tests (e.g. a moving sum).
export function placementCounts(n: number, rules: Rule[]) {
  const choices = rules.flatMap(({ source: e }) =>
    e?.kind === "group" &&
    e.group?.join === "any" &&
    e.group.children.length &&
    e.group.children.every((c) => c.kind === "group" && c.group?.join === "all")
      ? [e.group.children]
      : [],
  );
  if (!choices.length) return rules;
  const exclusions: Rule[] = [];
  const result = rules.map((r): Rule => {
    const e = r.source;
    if (r.segment || e?.kind !== "machine" || e.cells.length < 2) return r;
    const counter = singleDigitCounter(e, n);
    if (!counter) return r;
    const { a, d } = counter;
    // A long path may accept counts more than 32 apart.
    let count = -1,
      state = a.start;
    for (let k = 0; k <= e.cells.length; k++) {
      if (a.accept[state]) {
        if (count >= 0) return r;
        count = k;
      }
      state = a.next[state * n + digit(d) - 1];
    }
    if (count < 1 || count > 30) return r;
    const slots = new Set(e.cells);
    for (const branches of choices) {
      const shapes = branches.map(
        (c) =>
          new Set(
            c.group!.children.flatMap((q) =>
              q.kind === "values" && q.numbers?.length === 1 && q.numbers[0] === digit(d)
                ? q.cells.filter((i) => slots.has(i))
                : [],
            ),
          ),
      );
      if (shapes.some((shape) => shape.size !== count)) continue;
      const cells = [...new Set(shapes.flatMap((shape) => [...shape]))];
      if (cells.length > 30) continue;
      const masks = shapes.map((shape) => cells.reduce((m, i, k) => (shape.has(i) ? m | (1 << k) : m), 0));
      const outside = e.cells.filter((i) => !cells.includes(i));
      if (outside.length)
        exclusions.push({
          cells: outside,
          decisionCells: [],
          watchCells: [],
          filter(b) {
            for (let k = 0; k < outside.length; k++) if (!(b[outside[k]] &= ~d)) return false;
            return true;
          },
        });
      return {
        cells,
        filter(b) {
          let must = 0,
            may = 0;
          for (let k = 0; k < cells.length; k++) {
            const m = b[cells[k]];
            if (m & d) may |= 1 << k;
            if (m === d) must |= 1 << k;
          }
          let any = 0,
            all = -1;
          for (let k = 0; k < masks.length; k++) {
            const shape = masks[k];
            if (shape & ~may || must & ~shape) continue;
            any |= shape;
            all &= shape;
          }
          if (!any) return false;
          for (let k = 0; k < cells.length; k++) {
            if (all & (1 << k)) b[cells[k]] = d;
            else if (!(any & (1 << k))) b[cells[k]] &= ~d;
          }
          return true;
        },
      };
    }
    return r;
  });
  return exclusions.concat(result);
}

// If k different digits are each required on the same k positions,
// each occurs exactly once. Only remove predicates that accept that
// count. Other counts and restrictions still have to be satisfied.
export function countHouses(n: number, rules: Rule[]) {
  const groups = new Map<string, { cells: number[]; required: number; rules: Rule[] }>();
  for (const rule of rules) {
    const e = rule.source;
    if (rule.segment || e?.kind !== "machine" || e.cells.length < 2 || e.cells.length > n) continue;
    const count = repetition(e, n);
    if (!count || count.mask & 1 || !(count.mask & 2)) continue;
    const cells = e.cells.slice().sort((a, b) => a - b);
    const key = cells.join();
    if (!groups.has(key)) groups.set(key, { cells, required: 0, rules: [] });
    const group = groups.get(key)!;
    group.required |= count.d;
    group.rules.push(rule);
  }
  const replaced = new Set<Rule>(),
    houses: Rule[] = [];
  for (const { cells, required, rules: group } of groups.values()) {
    if (size[required] !== cells.length) continue;
    for (const rule of group) replaced.add(rule);
    const house = distinct(cells, cells.length);
    houses.push({
      ...house,
      filter(b) {
        for (let j = 0; j < cells.length; j++) if (!(b[cells[j]] &= required)) return false;
        return house.filter(b);
      },
    });
  }
  return houses.length ? rules.filter((r) => !replaced.has(r)).concat(houses) : rules;
}

// Each alternative specifies the multiplicity of every digit on the same
// cells. Across k complete houses each digit occurs k times. If each is
// used k or k - 1 times, the remaining cells form a distinct set.
function missingSets(n: number, rule: Rule, houses: Rule[]) {
  const { cells, source } = rule;
  const group = source?.group;
  if (
    group?.join !== "any" ||
    cells.length <= n ||
    !group.children.every((e) => e.kind === "group" && e.group?.join === "all" && e.group.children.length === n)
  )
    return;
  // Equal overlaps can hide a box cover behind a column with the same size.
  const cover = houseComplement(n, cells, houses, n) ?? houseComplement(n, cells, houses.slice().reverse(), n);
  if (!cover?.rest.length || cover.count > n) return;
  const sets: number[] = [];
  for (const branch of group.children) {
    let seen = 0,
      missing = 0;
    for (const e of branch.group!.children) {
      if (
        e.kind !== "machine" ||
        e.cells.length !== cells.length ||
        new Set(e.cells).size !== cells.length ||
        !e.cells.every((i) => cells.includes(i))
      )
        return;
      const count = repetition(e, n, cover.count);
      if (!count || seen & count.d) return;
      seen |= count.d;
      if (count.mask === 1 << (cover.count - 1)) missing |= count.d;
      else if (count.mask !== 1 << cover.count) return;
    }
    if (size[missing] !== cover.rest.length) return;
    sets.push(missing);
  }
  return [distinct(cover.rest, n), distinctSets(cover.rest, sets)];
}

// A complement changes which cells trigger a filter. Apply it before
// the initial propagation. Otherwise its entire new footprint might be
// fixed already, and no branch would ever wake the replacement rule.
export function complementCounts(n: number, rules: Rule[]) {
  if (!rules.some((r) => r.cells.length > n && (r.source?.kind === "machine" || r.source?.group))) return rules;
  const units = rules.filter((r) => r.distinct);
  const houses = units.filter((r) => r.house && r.cells.length === n);
  const cache = new Map<string, Uint16Array>();
  const result: Rule[] = [];
  for (const r of rules) {
    if (r.source?.kind === "machine" && r.cells.length > 9)
      result.push(neighborCounts(r.source, n, units, cache) ?? r);
    else {
      const extra = r.source?.kind === "group" && missingSets(n, r, houses);
      if (extra) result.push(...extra);
      else result.push(r);
    }
  }
  for (const deduction of circleTotals(n, rules)) result.push(deduction.rule);
  return result;
}

function mergeRepetitions(n: number, rules: Rule[], units: Rule[]) {
  const groups = new Map<string, { cells: number[]; counts: Map<number, number> }>();
  const rest: Rule[] = [];
  for (const r of rules) {
    const e = r.source;
    const count =
      e?.kind === "machine" && e.cells.length <= 9 && new Set(e.cells).size === e.cells.length
        ? repetition(e, n)
        : undefined;
    if (!e || !count || count.mask & 1) {
      rest.push(r);
      continue;
    }
    const key = e.cells.join();
    if (!groups.has(key)) groups.set(key, { cells: e.cells, counts: new Map() });
    const { counts } = groups.get(key)!;
    counts.set(count.d, (counts.get(count.d) ?? count.mask) & count.mask);
  }
  for (const { cells, counts } of groups.values()) rest.push(occurrences(cells, counts, units));
  return rest;
}

export function machineSearch(n: number, rules: Rule[]) {
  if (n > 9) {
    if (!rules.some((r) => r.source?.kind === "machine" && r.cells.length === 3)) return rules;
    const triple = threeCellMachines(n, rules.filter((r) => r.distinct));
    return rules.map((r) => (!r.segment && r.source?.kind === "machine" ? triple(r.source) ?? r : r));
  }
  if (!rules.some((r) => r.source?.kind === "machine" || r.source?.kind === "group")) return rules;
  const units = rules.filter((r) => r.distinct);
  const combined = combineMultisets(n, combineCounts(n, rules, units));
  const tables = new Map<string, Uint16Array>();
  const forbidden = new ForbiddenTuples(n, rules);
  const triple = threeCellMachines(n, units);
  const indexed = indexedMachines(n, units);
  const compare = orderedPairs(n, units);
  return mergeRepetitions(n, combined, units).map((r): Rule => {
    const e = r.source;
    if (!e || !(e.kind === "machine" || (e.kind === "group" && e.group?.join === "any"))) return r;
    if (r.segment) return forbidden.rule(r) ?? r;
    const lookup = indexed(e);
    if (lookup) return lookup;
    if (e.kind === "machine" && e.cells.length <= 9) {
      const counts = neighborCounts(e, n, units, tables);
      if (counts) return counts;
    }
    if (e.kind === "machine") {
      const negative = forbidden.rule(e);
      if (negative) return negative;
    }
    const order = compare(e);
    if (order) return order;
    const short = triple(e);
    if (short) return short;
    const variants = e.kind === "machine" ? [e] : e.group!.children;
    if (variants.length > 1) {
      const relation = pairedSets(n, variants, units);
      if (relation) return relation;
    }
    const cells = variants[0].cells;
    if (
      cells.length > n ||
      new Set(cells).size !== cells.length ||
      !variants.every(
        (v) =>
          v.kind === "machine" && v.cells.length === cells.length && v.cells.every((i, j) => cells[j] === i),
      ) ||
      !units.some((u) => cells.every((i) => u.cells.includes(i)))
    )
      return r;
    const options: { bread: number; target: number }[] = [];
    for (const variant of variants) {
      const a = deterministic(variant, n);
      if (!a) return r;
      if (variants.length === 1) {
        const sets = acceptedSets(a, n, cells.length);
        if (sets) return distinctSets(cells, sets);
      }
      if (cells.length !== n) return r;
      let bread = 0;
      for (let d = 1; d <= n; d++) if (a.next[a.start * n + d - 1] !== a.start) bread |= bit(d);
      if (size[bread] !== 2) return r;
      const flags = totals(a, n, bread);
      if (!flags) return r;
      for (let t = 0; t < flags.length; t++) if (flags[t] === 1) options.push({ bread, target: t });
    }
    return options.length <= 4 ? sandwich(cells, options) : r;
  });
}

// A distinct group must use one of the listed digit sets. Keep the
// union of feasible sets and place any mandatory digit with one home.
function distinctSets(cells: number[], sets: number[]): Rule {
  return {
    cells,
    filter(b) {
      let once = 0,
        twice = 0,
        fixed = 0;
      for (let j = 0; j < cells.length; j++) {
        const m = b[cells[j]];
        twice |= once & m;
        once |= m;
        if (size[m] === 1) fixed |= m;
      }
      let any = 0,
        must = once;
      options: for (let j = 0; j < sets.length; j++) {
        const m = sets[j];
        if ((m & once) !== m || (m & fixed) !== fixed) continue;
        for (let k = 0; k < cells.length; k++) if (!(m & b[cells[k]])) continue options;
        any |= m;
        must &= m;
      }
      if (!any) return false;
      for (let j = 0; j < cells.length; j++) {
        const i = cells[j],
          only = b[i] & must & ~twice;
        if (size[only] > 1 || !(b[i] = only || b[i] & any)) return false;
      }
      return true;
    },
  };
}
