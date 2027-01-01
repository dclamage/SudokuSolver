import { checkGrid, type CustomGrid } from "./custom-grid.js";
import { exact, tally, type Tally } from "./edit-outcomes.js";
import { Engine } from "./engine.js";
import { loopProblem, type Loops, type LoopGeometry } from "./grid-loops.js";
import { pearlRule, type Pearl } from "./pearls.js";

export type LoopClue = Pearl | number | "erase";
export interface LoopSurveyRequest {
  grid: CustomGrid;
  cap: number;
  cell?: number;
  brush?: LoopClue;
  prove?: boolean;
}
export interface LoopOption {
  cell: number;
  clue: LoopClue;
  total?: Tally;
  intended?: boolean;
}
export interface LoopSurvey {
  current?: Tally;
  goals: boolean;
  options: LoopOption[];
  size: number;
}

export function loopClue(game: Loops, cell: number): LoopClue {
  return game.pearls?.[cell] ?? game.numbers[cell] ?? "erase";
}

export function writeLoopClue(game: Loops, cell: number, clue: LoopClue) {
  if (clue === "erase") {
    if (game.pearls) delete game.pearls[cell];
    else delete game.numbers[cell];
  } else if (typeof clue === "number") game.numbers[cell] = clue;
  else game.pearls![cell] = clue;
}

function proposal(grid: CustomGrid, cell: number, clue: LoopClue) {
  const old = grid.loops!;
  const game = old.pearls ? { ...old, pearls: { ...old.pearls } } : { ...old, numbers: { ...old.numbers } };
  writeLoopClue(game, cell, clue);
  return { ...grid, loops: game };
}

// Test a complete answer with the same pearl predicate that runs during
// propagation. All edges are singletons, so the filter has nothing to narrow.
function matches(g: LoopGeometry, i: number, clue: LoopClue) {
  if (clue === "erase") return () => true;
  if (typeof clue === "number") {
    const ring = g.rings.get(i)!;
    return (a: Uint16Array) => {
      let n = 0;
      for (const j of ring) if (a[j] === 1) n++;
      return n === clue;
    };
  }
  return pearlRule(g.slots.cells, i, clue).filter;
}

export function surveyLoopClues(
  request: LoopSurveyRequest,
  progress?: (report: LoopSurvey) => void,
): LoopSurvey {
  const { grid: p, cap, cell, brush, prove } = request;
  const g = checkGrid(p),
    game = p.loops;
  if (!g.loops || !game?.only) throw Error("Choose Masyu or Slitherlink.");
  if (!Number.isInteger(cap) || cap < 1 || cap > 10000) throw Error("Choose a cap from 1 to 10,000.");
  const types: LoopClue[] = game.only === "cells" ? ["white", "black"] : [0, 1, 2, 3, 4];
  if (cell === undefined) {
    if (brush === undefined || (brush !== "erase" && !types.includes(brush)))
      throw Error("Choose a clue to map.");
  } else if (brush !== undefined || !g.index.has(cell)) throw Error("Select one active cell to compare.");
  const goals = game.intentions.map((m) => ({ index: g.loops!.slot(m), value: m.value }));
  const budget = prove ? Infinity : 16000;
  const samples = Math.min(cap + 1, Math.floor(500000 / g.loops[game.only].length));
  // Try the usual order first, following a known border loop where
  // possible. A stalled probe restarts on the most constrained edges.
  // Each attempt is a fresh count. Never add partial counts together.
  const graph = g.loops;
  let seed: number[] | undefined;
  function probe(q: CustomGrid, take: number, limit: number, honor = false) {
    const problem = loopProblem(q.loops!, graph, honor);
    const order = problem.prefer!;
    let byDegree = false;
    problem.prefer = (board) => {
      if (byDegree) return;
      const pick = order(board);
      if (pick && seed) pick[1] = seed[pick[0]];
      return pick;
    };
    const engine = new Engine(problem);
    const goal = honor ? 0 : cap;
    const first = Math.max(480, 3 * goal);
    let result = engine.boundedSearch(goal, take, first);
    if (!result) {
      byDegree = true;
      result = engine.boundedSearch(goal, take, Math.min(limit, Math.max(3000, first)));
      if (!result && limit > Math.max(3000, first)) {
        byDegree = false;
        result = engine.boundedSearch(goal, take, limit);
      }
    }
    return result;
  }
  const current = probe(p, samples, budget);
  if (game.only === "borders" && current?.capped) seed = current.solution;
  const choices: { cell: number; clue: LoopClue }[] = [];
  if (cell !== undefined) {
    if (loopClue(game, cell) !== "erase") types.push("erase");
    for (const clue of types) choices.push({ cell, clue });
  } else {
    for (const id of g.active) {
      const old = loopClue(game, id);
      if (old === "erase" && brush === "erase") continue;
      choices.push({ cell: id, clue: brush === old ? "erase" : brush! });
    }
  }
  const report: LoopSurvey = {
    current: tally(current),
    goals: !!goals.length,
    options: [],
    size: choices.length,
  };
  progress?.(report);

  // An occupied cell must be cleared before its alternatives can be
  // classified. A different pearl or count admits no old answers at all.
  const cleared =
    cell !== undefined && loopClue(game, cell) !== "erase"
      ? probe(proposal(p, cell, "erase"), samples, budget)
      : current;
  const pool = cleared?.samples.map((a) => Uint16Array.from(a)) ?? [];
  const joint = goals.length ? pool.map((a) => goals.every(({ index, value }) => a[index] === value)) : [];
  const complete = cleared && !cleared.capped && pool.length === cleared.count;
  // Probing a blank square only adds a constraint. Every returned loop
  // also witnesses the original puzzle, even if the count hit the cap.
  // Keep distinct layouts only, and never pool swaps or deletions.
  const share = cell === undefined && !complete && cap <= 512;
  const maxPool = Math.floor(1500000 / g.loops[game.only].length);
  const known = new Set<string>();
  if (share) for (const a of pool) known.add(String.fromCharCode(...a));
  function remember(batch: number[][]) {
    for (const a of batch) {
      if (pool.length >= maxPool) break;
      const key = String.fromCharCode(...a);
      if (known.has(key)) continue;
      known.add(key);
      pool.push(Uint16Array.from(a));
      if (goals.length) joint.push(goals.every(({ index, value }) => a[index] === value));
    }
  }
  let last = performance.now();
  const limit = prove ? Infinity : cell !== undefined ? budget : Math.max(cap * 2, 1500);
  for (const { cell: i, clue } of choices) {
    const old = loopClue(game, i);
    let total: Tally | undefined, intended: boolean | undefined;
    if (old === clue) total = report.current;
    else if (clue === "erase" && cell !== undefined) total = tally(cleared);
    else if (clue === "erase" && current?.capped) total = report.current;
    if (cell !== undefined || old === "erase" || clue === "erase") {
      const test = matches(g.loops, i, clue);
      let count = 0;
      for (let k = 0; k < pool.length; k++)
        if (test(pool[k])) {
          count++;
          if (joint[k]) intended = true;
          if (count > cap && (!goals.length || intended)) break;
        }
      // The map can reuse samples for deletion as witnesses only.
      if (complete && (cell !== undefined || old === "erase")) {
        total = exact(count);
        if (goals.length) intended = !!intended;
      } else if (count > cap) total = { count: cap, capped: true };
    }
    if (!total || (goals.length && intended === undefined && total.count)) {
      const q = proposal(p, i, clue);
      if (!total) {
        const reuse = share && old === "erase" && pool.length < maxPool;
        const search = probe(q, reuse ? cap + 1 : 0, limit);
        total = tally(search);
        if (reuse && search) remember(search.samples);
      }
      if (goals.length && intended === undefined && total?.count) intended = probe(q, 0, limit, true)?.capped;
    }
    if (goals.length && total?.count === 0) intended = false;
    report.options.push({ cell: i, clue, total, intended });
    if (performance.now() - last > 60) {
      progress?.(report);
      last = performance.now();
    }
  }
  return report;
}
