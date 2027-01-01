import { Engine } from "./engine.js";
import { loopProblem, type LoopGeometry, type Loops } from "./grid-loops.js";

// Keep the ordinary order for responsive edits. If it stalls, try edges
// with the most constraints first. Restore the ordinary order before
// candidate probes, which choose edges by missing witnesses.
export function loopCounter(game: Loops, graph: LoopGeometry, honor = false, seed?: number[]) {
  const problem = loopProblem(game, graph, honor);
  const order = problem.prefer!;
  let byDegree = false;
  problem.prefer = (board, covered) => {
    if (byDegree) return;
    const pick = order(board, covered);
    if (pick && !covered && seed) pick[1] = seed[pick[0]];
    return pick;
  };
  const engine = new Engine(problem);
  function count(cap: number, take: number, limit = Infinity) {
    const first = Math.max(480, 3 * cap);
    const fast = engine.boundedSearch(cap, take, first);
    if (fast) return fast;
    // Each attempt starts over. Partial counts never contribute to
    // either the result or its samples.
    const retry = Math.min(limit, Math.max(8192, first));
    byDegree = true;
    try {
      const result = engine.boundedSearch(cap, take, retry);
      if (result || limit <= retry) return result;
    } finally {
      byDegree = false;
    }
    return engine.boundedSearch(cap, take, limit);
  }
  return { engine, count };
}
