import type { Machine } from "./machine.js";
import { deterministic } from "./deterministic.js";
import type { ElementSpec } from "./model.js";
import { digit, low, type Rule } from "./rules.js";
import { indexedValue } from "./sequence-rules.js";

// Check every reachable pair of machine state and selected value. For a
// fixed first digit, the target remains zero until its position is read.
// The final digit must be accepted exactly when it equals that target,
// including rejected words that reach the implicit sink.
function isLookup(e: ElementSpec, n: number) {
  const a = deterministic(e, n);
  if (!a) return false;
  const stride = n + 1;
  const size = (a.accept.length + 1) * stride;
  const seen = new Uint8Array(size);
  let current = new Uint16Array(size),
    next = new Uint16Array(size);
  for (let d = 1; d <= n; d++) {
    current[0] = a.next[a.start * n + d - 1] * stride + Number(d === 1);
    let count = 1;
    for (let j = 2; j <= n; j++) {
      let length = 0;
      const token = d * n + j;
      for (let k = 0; k < count; k++) {
        const code = current[k],
          selected = code % stride;
        const from = ((code - selected) / stride) * n;
        for (let x = 0; x < n; x++) {
          const to = a.next[from + x] * stride + (j === d ? x + 1 : selected);
          if (seen[to] === token) continue;
          seen[to] = token;
          next[length++] = to;
        }
      }
      const swap = current;
      current = next;
      next = swap;
      count = length;
    }
    for (let k = 0; k < count; k++) {
      const code = current[k],
        selected = code % stride;
      const from = ((code - selected) / stride) * n;
      for (let x = 0; x < n; x++) if (!!a.accept[a.next[from + x]] !== (selected === x + 1)) return false;
    }
  }
  return true;
}

export function indexedMachines(n: number, units: Rule[]) {
  const proofs = new Map<Machine, boolean>();
  return (e: ElementSpec) => {
    if (
      n > 9 ||
      e.kind !== "machine" ||
      !e.machine ||
      e.cells.length !== n + 1 ||
      e.cuts?.length ||
      e.machine.wide
    )
      return;
    let lookup = proofs.get(e.machine);
    if (lookup === undefined) {
      if (proofs.size >= 64) return;
      lookup = isLookup(e, n);
      proofs.set(e.machine, lookup);
    }
    if (!lookup) return;
    const ray = e.cells.slice(0, n);
    const unique = new Set(ray).size === n && units.some((u) => ray.every((i) => u.cells.includes(i)));
    return indexedValue(e.cells[n], ray[0], ray, unique);
  };
}

// A common way to choose a clue type is to look up the value at the
// position given by the leading digit. Prove the machine ignores every
// other position, including paths that reach the implicit sink.
export function indexTest(n: number, e: ElementSpec): Rule | undefined {
  if (n > 9 || e.cells.length !== n + 1) return;
  const a = deterministic(e, n);
  if (!a || a.start < 0) return;
  const count = a.accept.length + 1;
  // Before the selected position mark the state with 1. After it, carry
  // a bit for each possible selected digit, merging paths by state.
  let current = new Uint16Array(count),
    next = new Uint16Array(count);
  const masks = new Uint16Array(n);
  for (let j = 0; j < n; j++) {
    current.fill(0);
    current[a.next[a.start * n + j]] = 1;
    for (let k = 0; k < n; k++) {
      next.fill(0);
      for (let s = 0; s < count; s++) {
        const bits = current[s];
        if (!bits) continue;
        for (let x = 0; x < n; x++) next[a.next[s * n + x]] |= k === j ? 1 << x : bits;
      }
      const swap = current;
      current = next;
      next = swap;
    }
    let yes = 0,
      no = 0;
    for (let s = 0; s < count; s++) {
      if (a.accept[s]) yes |= current[s];
      else no |= current[s];
    }
    if (yes & no) return;
    masks[j] = yes;
  }
  const cells = e.cells,
    first = cells[0];
  return {
    cells,
    decisionCells: [first],
    filter(b) {
      let valid = 0;
      for (let m = b[first]; m; m &= m - 1) {
        const d = low(m),
          j = digit(d) - 1;
        if (b[cells[j + 1]] & masks[j]) valid |= d;
      }
      if (!valid) return false;
      b[first] = valid;
      if (!(valid & (valid - 1))) {
        const j = digit(valid) - 1;
        b[cells[j + 1]] &= masks[j];
      }
      return true;
    },
  };
}
