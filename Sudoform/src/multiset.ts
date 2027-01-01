import { matching } from "./matching.js";
import { deterministic } from "./deterministic.js";
import type { ElementSpec } from "./model.js";
import { bit, low, digit, size, type Rule } from "./rules.js";

// Prove that a machine accepts exactly when one digit appears equally
// often on the two halves. Paths with the same count difference must
// have merged at each depth, including transitions to the rejecting sink.
function balanced(e: ElementSpec, n: number) {
  const a = deterministic(e, n);
  if (!a) return 0;
  const k = e.cells.length / 2;
  const states = new Int16Array(2 * k + 1);
  const next = states.slice();
  digits: for (let d = 0; d < n; d++) {
    states.fill(-1);
    states[k] = a.start;
    for (let i = 0; i < e.cells.length; i++) {
      next.fill(-1);
      for (let j = 0; j < states.length; j++) {
        if (states[j] < 0) continue;
        for (let v = 0; v < n; v++) {
          const at = j + (v === d ? (i < k ? 1 : -1) : 0);
          const dest = a.next[states[j] * n + v];
          if (next[at] >= 0 && next[at] !== dest) continue digits;
          next[at] = dest;
        }
      }
      states.set(next);
    }
    for (let j = 0; j < states.length; j++) if (!!a.accept[states[j]] !== (j === k)) continue digits;
    return bit(d + 1);
  }
  return 0;
}

// Distinct positions on either side of a pairing set a lower bound
// on the number of different values for both sides.
// Greedily grow a mutually exclusive set from each seed. Missing a
// larger set can only weaken this bound.
function minimumDistinct(cells: number[], conflict: (a: number, b: number) => boolean) {
  const k = cells.length / 2;
  let width = 1;
  for (let start = 0; start < cells.length; start++) {
    const side = start < k ? 0 : k;
    const seen = [cells[start]];
    for (let i = side; i < side + k; i++) {
      const cell = cells[i];
      if (seen.every((id) => id !== cell && conflict(cell, id))) seen.push(cell);
    }
    width = Math.max(width, seen.length);
  }
  return width;
}

function restrictRepeats(b: Uint16Array, cells: number[], length: number, min: number) {
  let common = 65535,
    required = 0;
  for (let side = 0; side <= length; side += length) {
    let fixed = 0,
      filled = 0,
      available = 0;
    for (let j = side; j < side + length; j++) {
      const mask = b[cells[j]];
      available |= mask;
      if (size[mask] === 1) {
        fixed |= mask;
        filled++;
      }
    }
    common &= available;
    required |= fixed;
    if (size[common] < min || required & ~common) return false;
    // After using the last allowed repeat, every remaining value must be new.
    const repeats = filled - size[fixed];
    if (repeats > length - min) return false;
    if (repeats === length - min && fixed)
      for (let j = side; j < side + length; j++) {
        const i = cells[j];
        if (size[b[i]] !== 1 && !(b[i] &= ~fixed)) return false;
      }
  }
  // All remaining values must appear on each side when there are
  // exactly enough of them. Look for values with a single position.
  if (size[common] === min) required = common;
  for (let side = 0; side <= length; side += length) {
    let once = 0,
      twice = 0;
    for (let j = side; j < side + length; j++) {
      const m = (b[cells[j]] &= common);
      if (!m) return false;
      twice |= once & m;
      once |= m;
    }
    if (required & ~once) return false;
    const singles = required & ~twice;
    if (!singles) continue;
    for (let j = side; j < side + length; j++) {
      const i = cells[j],
        only = b[i] & singles;
      if (only) {
        if (size[only] > 1) return false;
        b[i] = only;
      }
    }
  }
  return true;
}

// Match positions on the left to positions on the right. A legal edge
// must belong to a full pairing, and both cells must take the same digit.
function multiset(cells: number[], conflict?: (i: number, j: number) => boolean): Rule {
  const k = cells.length / 2;
  const allowed = new Uint16Array(k).fill((1 << k) - 1);
  if (conflict)
    for (let i = 0; i < k; i++)
      for (let j = 0; j < k; j++) if (conflict(cells[i], cells[k + j])) allowed[i] &= ~(1 << j);
  // House exclusions can force a single pairing, e.g. two matched
  // dominoes in consecutive rows. Collapse those to equalities.
  const pairs = matching(Array.from({ length: k }, (_, i) => i));
  if (!pairs.filter(allowed)) return { cells, filter: () => false };
  if (allowed.every((m) => !(m & (m - 1)))) {
    const right = Array.from(allowed, (m) => cells[k + digit(m) - 1]);
    return {
      cells,
      filter(b) {
        for (let i = 0; i < k; i++) {
          const mask = b[cells[i]] & b[right[i]];
          if (!mask) return false;
          b[cells[i]] = b[right[i]] = mask;
        }
        return true;
      },
    };
  }
  const width = conflict && k >= 5 ? minimumDistinct(cells, conflict) : 1;
  const edges = new Uint16Array(k);
  const keep = new Uint16Array(cells.length);
  return {
    cells,
    filter(b) {
      if (width > 1 && !restrictRepeats(b, cells, k, width)) return false;
      for (let i = 0; i < k; i++) {
        let m = 0;
        for (let j = 0; j < k; j++) if (b[cells[i]] & b[cells[k + j]]) m |= 1 << j;
        if (!(edges[i] = m & allowed[i])) return false;
      }
      if (!pairs.filter(edges)) return false;
      keep.fill(0);
      for (let i = 0; i < k; i++) {
        for (let m = edges[i]; m; m &= m - 1) {
          const j = k + digit(low(m)) - 1;
          const mask = b[cells[i]] & b[cells[j]];
          keep[i] |= mask;
          keep[j] |= mask;
        }
      }
      for (let i = 0; i < cells.length; i++) if (!(b[cells[i]] &= keep[i])) return false;
      return true;
    },
  };
}

// Above sixteen occurrences, a position graph no longer fits a word.
// Compare forced and available counts per digit. If all possibilities
// on one side are needed, no further copy fits on the other side.
function equalCounts(cells: number[]): Rule {
  const k = cells.length / 2;
  const fixed = new Uint16Array(32);
  const possible = new Uint16Array(32);
  return {
    cells,
    filter(b) {
      fixed.fill(0);
      possible.fill(0);
      for (let i = 0; i < cells.length; i++) {
        const offset = i < k ? 0 : 16;
        const m = b[cells[i]];
        if (!(m & (m - 1))) {
          if (!m) return false;
          fixed[offset + digit(m) - 1]++;
        }
        for (let d = m; d; d &= d - 1) possible[offset + digit(low(d)) - 1]++;
      }
      for (let side = 0; side <= 16; side += 16) {
        let full = 0,
          needed = 0;
        for (let d = 0; d < 16; d++) {
          const count = fixed[side + d];
          const capacity = possible[16 - side + d];
          if (count > capacity) return false;
          if (count === capacity) {
            if (possible[side + d] > count) full |= 1 << d;
            if (fixed[16 - side + d] < capacity) needed |= 1 << d;
          }
        }
        if (!(full | needed)) continue;
        for (let i = 0; i < cells.length; i++) {
          const at = cells[i];
          const m = b[at];
          if (!(m & (m - 1))) continue;
          const onLeft = i < k;
          if (onLeft === (side === 0)) {
            if (!(b[at] &= ~full)) return false;
          } else if (m & needed) {
            const must = m & needed;
            if (must & (must - 1)) return false;
            b[at] = must;
          }
        }
      }
      return true;
    },
  };
}

export function sameValues(paths: number[][], conflict?: (i: number, j: number) => boolean): Rule {
  const [first, ...others] = paths;
  if (!first?.length || !others.length || others.some((path) => path.length !== first.length))
    throw Error("Select two or more equally long inputs.");
  const checks: Rule[] = [];
  for (const path of others) {
    // A shared cell contributes once to both totals per visit. Pair off
    // common visits before building the smaller matching problem.
    const right = path.slice(),
      left: number[] = [];
    for (const id of first) {
      const match = right.indexOf(id);
      if (match < 0) left.push(id);
      else right.splice(match, 1);
    }
    if (!left.length) continue;
    const cells = left.concat(right);
    checks.push(left.length <= 16 ? multiset(cells, conflict) : equalCounts(cells));
  }
  const cells = [...new Set(paths.flat())];
  if (checks.length === 1) return { cells, filter: checks[0].filter };
  return {
    cells,
    filter(b) {
      for (let i = 0; i < checks.length; i++) if (!checks[i].filter(b)) return false;
      return true;
    },
  };
}

export function combineMultisets(n: number, rules: Rule[]) {
  if (n < 3 || n > 9 || rules.length < n) return rules;
  const groups = new Map<string, Rule[]>();
  for (const r of rules) {
    const length = r.cells.length;
    if (r.source?.kind !== "machine" || length % 2 || length < 4 || length > 12) continue;
    const key = r.cells.join();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(r);
  }
  const remove = new Set<Rule>();
  const extra: Rule[] = [];
  for (const group of groups.values()) {
    const cells = group[0].cells;
    if (group.length !== n || new Set(cells).size !== cells.length) continue;
    let covered = 0;
    for (const rule of group) {
      const d = balanced(rule.source!, n);
      if (!d || covered & d) break;
      covered |= d;
    }
    if (covered !== (1 << n) - 1) continue;
    for (const r of group) remove.add(r);
    extra.push(multiset(cells));
  }
  return extra.length ? rules.filter((r) => !remove.has(r)).concat(extra) : rules;
}
