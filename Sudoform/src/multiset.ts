import { matching } from "./matching.js";
import { deterministic } from "./deterministic.js";
import type { ElementSpec } from "./model.js";
import { bit, low, digit, type Rule } from "./rules.js";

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

// Match positions on the left to positions on the right. A legal edge
// must belong to a full pairing, and both cells must take the same digit.
function multiset(cells: number[]): Rule {
  const k = cells.length / 2;
  const pairs = matching(Array.from({ length: k }, (_, i) => i));
  const edges = new Uint16Array(k);
  const keep = new Uint16Array(cells.length);
  return {
    cells,
    filter(b) {
      for (let i = 0; i < k; i++) {
        let m = 0;
        for (let j = 0; j < k; j++) if (b[cells[i]] & b[cells[k + j]]) m |= 1 << j;
        if (!m) return false;
        edges[i] = m;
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
      for (let i = 0; i < cells.length; i++) b[cells[i]] &= keep[i];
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
