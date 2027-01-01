import { deterministicTable } from "./deterministic.js";
import { compileMachine, type Machine } from "./machine.js";
import type { ElementSpec } from "./model.js";
import { digit, low, type Rule } from "./rules.js";

// Interleaved readings A1,B1,A2,B2,... may compare two numbers.
// Prove the only relevant state is the order at the first difference.
// An odd final position can encode the result in any set of digits.
function orders(machine: Machine, n: number, length: number) {
  const a = deterministicTable(compileMachine(machine, n), n);
  if (!a || a.start < 0) return;
  // A nonconstant order test must distinguish all first digits.
  if (new Set(a.next.subarray(a.start * n, a.start * n + n)).size !== n) return;
  let states = [new Set<number>(), new Set([a.start]), new Set<number>()];
  for (let k = 0; k + 1 < length; k += 2) {
    const next = [new Set<number>(), new Set<number>(), new Set<number>()];
    for (let order = 0; order < 3; order++) {
      for (const s of states[order]) {
        for (let x = 0; x < n; x++) {
          const row = a.next[s * n + x] * n;
          for (let y = 0; y < n; y++) next[order === 1 ? 1 + Math.sign(x - y) : order].add(a.next[row + y]);
        }
      }
    }
    states = next;
  }
  const masks: number[] = [];
  for (const group of states) {
    let common = -1;
    for (const state of group) {
      let allowed = 0;
      if (length % 2) {
        for (let v = 0; v < n; v++) if (a.accept[a.next[state * n + v]]) allowed |= 1 << v;
      } else allowed = a.accept[state] ? 1 : 0;
      if (common >= 0 && common !== allowed) return;
      common = allowed;
    }
    if (common < 0) return;
    masks.push(common);
  }
  return masks;
}

export function orderedPairs(n: number, units: Rule[]) {
  const cache = new Map<Machine, Map<number, number[] | undefined>>();
  return (e: ElementSpec): Rule | undefined => {
    const c = e.cells,
      length = c.length;
    if (
      e.kind !== "machine" ||
      !e.machine ||
      e.machine.wide ||
      e.cuts?.length ||
      length < 6 ||
      length > 32 ||
      e.machine.states.length < n + 1
    )
      return;
    let proofs = cache.get(e.machine);
    if (!proofs) {
      if (cache.size >= 64) return;
      proofs = new Map();
      cache.set(e.machine, proofs);
    }
    if (!proofs.has(length)) proofs.set(length, orders(e.machine, n, length));
    const masks = proofs.get(length);
    if (!masks) return;
    const [less, equal, greater] = masks;
    const out = length % 2 ? c[length - 1] : -1;
    // Same-address pairs tie. A pair of peers ends the comparison,
    // regardless of any later digits.
    const pairs: number[] = [];
    let end = equal;
    for (let k = 0; k + 1 < length; k += 2) {
      if (c[k] === c[k + 1]) continue;
      pairs.push(c[k], c[k + 1]);
      if (units.some((u) => u.cells.includes(c[k]) && u.cells.includes(c[k + 1]))) {
        if (out < 0 && less && greater) return { cells: [], filter: () => true };
        end = 0;
        break;
      }
    }
    const suffix = new Uint16Array(pairs.length);
    return {
      cells: [...new Set(out < 0 ? pairs : [...pairs, out])],
      filter(b) {
        let support = end;
        for (let k = pairs.length - 2; k >= 0; k -= 2) {
          suffix[k] = support;
          const x = b[pairs[k]],
            y = b[pairs[k + 1]];
          if (!(x & y)) support = 0;
          if (low(x) < 1 << (digit(y) - 1)) support |= less;
          if (low(y) < 1 << (digit(x) - 1)) support |= greater;
        }
        const want = out < 0 ? support : (b[out] &= support);
        if (!want) return false;
        // Only a forced tie can constrain subsequent positions.
        for (let k = 0; k < pairs.length; k += 2) {
          const i = pairs[k],
            j = pairs[k + 1],
            x = b[i],
            y = b[j];
          let a = suffix[k] & want ? x & y : 0,
            z = a;
          let strict = false;
          if (less & want && low(x) < 1 << (digit(y) - 1)) {
            a |= x & ((1 << (digit(y) - 1)) - 1);
            z |= y & ~(2 * low(x) - 1);
            strict = true;
          }
          if (greater & want && low(y) < 1 << (digit(x) - 1)) {
            z |= y & ((1 << (digit(x) - 1)) - 1);
            a |= x & ~(2 * low(y) - 1);
            strict = true;
          }
          if (!(b[i] = a) || !(b[j] = z)) return false;
          if (strict) return true;
        }
        return true;
      },
    };
  };
}
