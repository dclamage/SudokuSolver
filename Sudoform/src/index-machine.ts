import type { Machine } from "./machine.js";
import { deterministic } from "./deterministic.js";
import type { ElementSpec } from "./model.js";
import type { Rule } from "./rules.js";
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
