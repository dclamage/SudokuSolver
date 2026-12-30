import { symbol } from "../../dist/model.js";
export class Unsupported extends Error {}

// Each layer reads one coefficient. Drop residual sums that cannot be reached
// even with the best remaining digits, before allocating another state.
export function weighted(weights, target, n) {
  const lo = [0],
    hi = [0];
  for (const weight of weights.toReversed()) {
    lo.unshift(lo[0] + Math.min(weight, weight * n));
    hi.unshift(hi[0] + Math.max(weight, weight * n));
  }
  let layer = new Map([[target, 0]]);
  const states = [{ name: "Start", start: true, accept: false }],
    transitions = [];
  for (const [i, w] of weights.entries()) {
    const next = new Map();
    for (const [remaining, from] of layer) {
      for (let d = 1; d <= n; d++) {
        const rest = remaining - w * d;
        if (rest < lo[i + 1] || rest > hi[i + 1]) continue;
        if (!next.has(rest)) {
          if (states.length === 128) throw new Unsupported("Weighted sum state limit");
          next.set(rest, states.length);
          states.push({ name: `${i + 1} / ${rest}`, start: false, accept: i + 1 === weights.length });
        }
        transitions.push({ from, to: next.get(rest), on: symbol(d) });
      }
    }
    layer = next;
  }
  return { states, transitions, examples: [] };
}
