import { compileMachine } from "./machine.js";
import type { ElementSpec } from "./model.js";
import { digit, low } from "./rules.js";

// Only optimize deterministic, unsegmented machines. The extra state is
// a rejecting sink, so missing transitions participate in every proof.
export function deterministic(e: ElementSpec, n: number) {
  if (e.kind !== "machine" || e.cuts?.length) return;
  const a = compileMachine(e.machine!, n);
  const start = a.start.indexOf(1);
  if (a.start.lastIndexOf(1) !== start) return;
  const next = new Uint8Array((a.count + 1) * n).fill(a.count);
  for (let k = 0; k < a.on.length; k++) {
    for (let m = a.on[k] & 65535; m; m &= m - 1) {
      const i = a.from[k] * n + digit(low(m)) - 1;
      if (next[i] !== a.count && next[i] !== a.to[k]) return;
      next[i] = a.to[k];
    }
  }
  return { start, next, accept: a.accept };
}
