import { Engine } from "./engine.js";
import { loopCounts } from "./simple-loop.js";
import type { Puzzle } from "./model.js";
import { routeOffset, afterRoute } from "./route.js";

// A complete traversal gives exact usage of every cell and step. With an
// incomplete sample, only confirm what was witnessed. Opt in to independent
// capped searches for every unconfirmed choice.
export function analyzeRoute(p: Puzzle, cap: number, prove: boolean) {
  if (!p.route || !Number.isInteger(cap) || cap < 1 || cap > 10000)
    throw Error("Choose a cap from 1 to 10,000.");
  const loop = loopCounts(p, cap, "edges", 10);
  if (loop) {
    const { count, capped, masks, frequency, samples } = loop;
    return { count, capped, masks, frequency, examples: samples, exact: true };
  }
  const engine = new Engine(p),
    offset = routeOffset(p);
  const s = engine.search(cap, cap);
  const result = { exact: !s.capped || prove, count: s.count, capped: s.capped, examples: s.samples.slice(0, 10) };
  if (s.capped && prove) return { ...result, ...engine.trueCandidates(cap, offset) };
  const masks = Array(afterRoute(p)).fill(0) as number[];
  const frequency = Array(masks.length * 16).fill(0) as number[];
  for (const sample of s.samples) {
    for (let i = offset; i < masks.length; i++) {
      const v = sample[i];
      masks[i] |= v;
      frequency[i * 16 + v - 1]++;
    }
  }
  if (s.capped) for (let i = offset; i < masks.length; i++) if (masks[i] !== 3) masks[i] = 0;
  return { ...result, masks, frequency };
}
export type RouteResult = ReturnType<typeof analyzeRoute>;
