import { loopCounter } from "./loop-search.js";
import { roomMoves, type RoomMove } from "./room-moves.js";
import { compareCrossSums, type SumSurvey } from "./cross-sum-survey.js";
import { sampleCounts } from "./sample-counts.js";
import { type Layer } from "./grid-loops.js";
import { wallMap, type WallMap } from "./grid-wall-map.js";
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

import { bit } from "./rules.js";

export interface GridRequest {
  grid: CustomGrid;
  cap: number;
  candidates?: boolean;
  wallMap?: boolean;
  roomCell?: number;
  sum?: { key: number; prove: boolean };
  layer?: Layer;
  boxesOnly?: boolean;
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
  box?: boolean;
  shade?: boolean;
  status: "forced" | "open" | "impossible";
  witness?: number[];
}
export interface GridResult {
  count: number;
  walls?: WallMap;
  moves?: RoomMove[];
  sums?: SumSurvey;
  capped: boolean;
  examples: number[][];
  privateAnswer?: number[];
  otherPacking?: number[];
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
  if (request.layer && !g.loops) throw Error("Choose a loop layer on a loop grid.");
  const loop = p.loops?.only && g.loops && !request.layer ? loopCounter(p.loops, g.loops) : undefined;
  const engine = loop?.engine ?? gridEngine(p, g, false, [], request.layer);
  const keep = Math.max(2, Math.min(10, cap));
  const s = loop ? loop.count(cap, keep)! : engine.search(cap, keep);
  const result: GridResult = { count: s.count, capped: s.capped, examples: s.samples, goals: [], trials: [] };
  if (request.wallMap && g.runs) result.walls = wallMap(p, g, cap);
  if (request.roomCell !== undefined) result.moves = roomMoves(p, g, request.roomCell, cap, engine, s);
  if (request.sum) result.sums = compareCrossSums(p, request.sum.key, cap, request.sum.prove);
  if (!s.count) return result;
  // Public results stay independent of the setter's private goals, even
  // when the individual goals are valid but jointly incompatible.
  const entries: { id: number; index: number; mask: number; box: boolean; shade?: boolean }[] =
    Object.entries(p.intentions).map(([key, mask]) => ({
      id: +key,
      index: g.index.get(+key)!,
      mask,
      box: false,
    }));
  if (p.loops && g.loops) {
    for (const [id, mark] of p.loops.intentions.entries())
      entries.push({ id, index: g.loops.slot(mark), mask: mark.value, box: false });
    for (const [key, mask] of Object.entries(p.loops.yajilin?.intentions ?? {}))
      entries.push({
        id: +key,
        index: g.loops.cells.length + g.index.get(+key)!,
        mask,
        box: false,
        shade: true,
      });
  }
  for (const id of p.deconstruction?.goals ?? []) {
    const { index, mask } = g.packing!.byStart.get(id)!;
    entries.push({ id, index, mask, box: true });
  }
  const privateEngine = entries.length ? gridEngine(p, g, true) : undefined;
  if (privateEngine) {
    // A projected example is just one witness. Test private alternatives
    // against the full graph even when only one layer is counted.
    const publicEngine = request.layer ? gridEngine(p, g) : engine;
    result.privateAnswer = privateEngine.firstAnswer();
    for (const { id, index, mask, box, shade } of entries) {
      function witness(allowed: number) {
        const seen = s.samples.find((a) => bit(a[index]) & allowed);
        if (seen) return seen;
        const root = engine.root.slice();
        root[index] &= allowed;
        return root[index] ? publicEngine.search(0, 1, root).solution : [];
      }
      const ok = result.privateAnswer.length || witness(mask).length;
      const alternate = ok ? witness(~mask) : s.solution;
      result.goals.push({
        id,
        box,
        ...(shade ? { shade } : {}),
        status: !ok ? "impossible" : alternate.length ? "open" : "forced",
        witness: alternate.length ? alternate : undefined,
      });
    }
  }
  if (request.candidates) {
    const complete = loop && !s.capped && s.count === s.samples.length;
    Object.assign(
      result,
      complete
        ? sampleCounts(s.samples, s.solution.length, cap)
        : engine.trueCandidates(cap, request.boxesOnly ? g.active.length : 0),
    );
  }
  if (request.candidates && g.packing) {
    const cells = g.packing.slots.map((slot) => slot[0].index);
    const other = gridEngine(p, g, false, [
      {
        cells,
        filter(b) {
          let last = -1;
          for (const i of cells) {
            const old = bit(s.solution[i]);
            if (!(b[i] & old)) return true;
            if (b[i] !== old) {
              if (last >= 0) return true;
              last = i;
            }
          }
          return last >= 0 && !!(b[last] &= ~bit(s.solution[last]));
        },
      },
    ]);
    result.otherPacking = other.boundedSearch(0, 1, 30000)?.solution;
  }
  if (request.trial) {
    for (const clue of lineTrials(p, g, request.trial)) {
      const rules = gridRule(clue, g, g.symbols);
      const probe = gridEngine(p, g, false, rules).boundedSearch(cap, 0, 50000);
      const trial: Trial = { clue, count: probe?.count, capped: probe?.capped };
      if (privateEngine) {
        const witness = gridEngine(p, g, true, rules).boundedSearch(0, 0, 50000);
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
