import {
  type CustomGrid,
  type GridClue,
  type Stroke,
  type GridGeometry,
  gridEngine,
  checkGrid,
  checkClue,
  gridRule,
} from "./custom-grid.js";
import { Engine } from "./engine.js";
import { bit } from "./rules.js";

export interface GridRequest {
  grid: CustomGrid;
  cap: number;
  candidates?: boolean;
  trial?: { start: number; length: number; kind: Stroke; value?: number };
}
export interface Trial {
  clue: GridClue;
  count?: number;
  capped?: boolean;
  intended?: boolean;
}
interface GoalCheck {
  id: number;
  status: "forced" | "open" | "impossible";
  witness?: number[];
}
export interface GridResult {
  count: number;
  capped: boolean;
  examples: number[][];
  privateAnswer?: number[];
  goals: GoalCheck[];
  trials: Trial[];
  masks?: number[];
  frequency?: number[];
}
export function lineTrials(p: CustomGrid, g: GridGeometry, request: NonNullable<GridRequest["trial"]>) {
  const { start, kind, value } = request;
  if (!g.index.has(start) || !Number.isInteger(request.length) || request.length < 2 || request.length > 32)
    throw Error("Choose a start and length from 2 to 32.");
  const steps = p.hex ? g.directions : [1, 65, 64, 63, -1, -65, -64, -63];
  const length = kind === "ratio" || kind === "dot" ? 2 : request.length;
  const shapes: GridClue[] = [];
  for (const d of steps) {
    const cells = Array.from({ length }, (_, k) => start + k * d);
    if (!cells.every((i) => g.index.has(i))) continue;
    if ((kind === "ratio" || kind === "dot") && !g.neighbors(start).includes(cells[1])) continue;
    const clue = { kind, cells, value };
    checkClue(p, g, clue);
    shapes.push(clue);
  }
  return shapes;
}
export function analyzeGrid(request: GridRequest): GridResult {
  const { grid: p, cap } = request,
    g = checkGrid(p);
  if (!Number.isInteger(cap) || cap < 1 || cap > 10000) throw Error("Choose a cap from 1 to 10,000.");
  const engine = gridEngine(p, g),
    s = engine.search(cap, Math.max(2, Math.min(10, cap)));
  const result: GridResult = { count: s.count, capped: s.capped, examples: s.samples, goals: [], trials: [] };
  if (!s.count) return result;
  // Public results stay independent of the setter's private goals, even
  // when the individual goals are valid but jointly incompatible.
  const entries = Object.entries(p.intentions);
  const privateEngine = entries.length ? gridEngine(p, g, true) : undefined;
  if (privateEngine) {
    result.privateAnswer = privateEngine.firstAnswer();
    for (const [key, mask] of entries) {
      const id = Number(key),
        index = g.index.get(id)!;
      function witness(allowed: number) {
        const seen = s.samples.find((a) => bit(a[index]) & allowed);
        if (seen) return seen;
        const root = engine.root.slice();
        root[index] &= allowed;
        return root[index] ? engine.search(0, 1, root).solution : [];
      }
      const ok = result.privateAnswer.length || witness(mask).length;
      const alternate = ok ? witness(~mask) : s.solution;
      result.goals.push({
        id,
        status: !ok ? "impossible" : alternate.length ? "open" : "forced",
        witness: alternate.length ? alternate : undefined,
      });
    }
  }
  if (request.candidates) Object.assign(result, engine.trueCandidates(cap));
  if (request.trial) {
    for (const clue of lineTrials(p, g, request.trial)) {
      const rules = gridRule(clue, g, p.n);
      const test = (source: Engine) =>
        new Engine({ domains: source.root, filters: [...rules, ...engine.rules], symbols: p.n });
      const probe = test(engine).boundedSearch(cap, 0, 50000);
      const trial: Trial = { clue, count: probe?.count, capped: probe?.capped };
      if (privateEngine) {
        const witness = test(privateEngine).boundedSearch(0, 0, 50000);
        trial.intended = witness?.capped;
      }
      result.trials.push(trial);
    }
    result.trials.sort(
      (a, b) =>
        Number(b.intended === true) - Number(a.intended === true) ||
        Number(!a.count) - Number(!b.count) ||
        (a.count ?? Infinity) - (b.count ?? Infinity) ||
        Number(a.capped) - Number(b.capped),
    );
  }
  return result;
}
