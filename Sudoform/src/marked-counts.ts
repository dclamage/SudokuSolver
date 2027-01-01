import { deterministic } from "./deterministic.js";
import { bit, size, type Rule } from "./rules.js";

// Prove that each (digit, mark) pair advances a two-state counter.
// All legal marks either preserve the count or count exactly one
// specified digit. A second match and any invalid mark must reject.
function markedDigit(n: number, r: Rule) {
  const e = r.source;
  if (r.segment || e?.kind !== "machine" || e.cells.length < 4 || e.cells.length % 2) return;
  const a = deterministic(e, n);
  if (!a || a.start < 0) return;
  const zero = a.start,
    one = a.accept.indexOf(1),
    sink = a.accept.length;
  if (one < 0 || one === zero || a.accept.lastIndexOf(1) !== one) return;
  let allowed = 0,
    active = 0,
    value = 0;
  for (let x = 1; x <= n; x++) {
    const empty = a.next[zero * n + x - 1] * n,
      full = a.next[one * n + x - 1] * n;
    let legal = 0,
      hit = 0;
    for (let y = 1; y <= n; y++) {
      const first = a.next[empty + y - 1],
        repeat = a.next[full + y - 1];
      if (first === zero && repeat === one) legal |= bit(y);
      else if (first === one && repeat === sink) {
        hit |= bit(y);
        legal |= bit(y);
      } else if (first !== sink || repeat !== sink) return;
    }
    if (x === 1) allowed = legal;
    if (allowed !== legal) return;
    if (hit) {
      if (value) return;
      value = bit(x);
      active = hit;
    }
  }
  if (value) return { cells: e.cells, allowed, active, value };
}

function together(cells: number[], allowed: number, active: number, wanted: number): Rule {
  const idle = allowed & ~active;
  return {
    cells,
    markedDigits: wanted,
    filter(b) {
      let possible = 0,
        twice = 0,
        taken = 0;
      for (let k = 0; k < cells.length; k += 2) {
        const x = b[cells[k]],
          y = (b[cells[k + 1]] &= allowed);
        if (!y) return false;
        if (!(y & active)) continue;
        const mask = x & wanted;
        twice |= possible & mask;
        possible |= mask;
        if (!(y & idle) && size[x] === 1) {
          if (taken & mask) return false;
          taken |= mask;
        }
      }
      if (possible !== wanted) return false;
      const only = possible & ~twice;
      if (!only && !taken) return true;
      for (let k = 0; k < cells.length; k += 2) {
        const i = cells[k],
          j = cells[k + 1],
          x = b[i],
          y = b[j];
        if (!(y & active)) continue;
        if (x & only) {
          if (size[x & only] > 1) return false;
          b[i] = x & only;
          b[j] &= active;
        } else if (y & idle) {
          if (!(x & ~taken)) b[j] &= idle;
        } else if (size[x] > 1 && !(b[i] &= ~taken)) return false;
      }
      return true;
    },
  };
}

// A partial list of demanded digits leaves all other digits unrestricted.
export function markedCounts(n: number, rules: Rule[]) {
  const groups = new Map<
    string,
    { members: Rule[]; cells: number[]; allowed: number; active: number; value: number }
  >();
  for (const r of rules) {
    const count = markedDigit(n, r);
    if (!count) continue;
    const key = count.allowed + ":" + count.active + ":" + count.cells.join();
    const g = groups.get(key);
    if (!g) groups.set(key, { ...count, members: [r] });
    else {
      g.value |= count.value;
      g.members.push(r);
    }
  }
  const changes = new Map<Rule, Rule[]>();
  for (const g of groups.values()) {
    if (g.members.length < 2) continue;
    for (const r of g.members) changes.set(r, []);
    changes.set(g.members[0], [together(g.cells, g.allowed, g.active, g.value)]);
  }
  return changes.size ? rules.flatMap((r) => changes.get(r) ?? [r]) : rules;
}
