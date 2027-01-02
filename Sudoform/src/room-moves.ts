import { checkGrid, gridEngine, type CustomGrid, type GridGeometry } from "./custom-grid.js";
import { tally, exact, type Tally, type Turnover } from "./edit-outcomes.js";
import { paintNumberRoom, sideNeighbors } from "./number-rooms.js";
import type { Engine, Search } from "./engine.js";

export interface RoomMove extends Turnover {
  cell: number;
  to?: number;
  size: number;
  answers?: Tally;
  intended?: boolean;
}
function remaining(total: Tally | undefined, kept: Tally | undefined) {
  if (!total || !kept || kept.capped) return;
  return { count: total.count - kept.count, capped: total.capped };
}
// Move one cell into a neighboring room or split it off. Compare complete
// assignments in the same row-major frame, even when room sizes change.
export function roomMoves(
  p: CustomGrid,
  g: GridGeometry,
  id: number,
  cap: number,
  base: Engine,
  prior: Search,
  budget = 8000,
) {
  const i = g.index.get(id);
  if (i === undefined || !g.rooms || !p.rooms) throw Error("Choose a cell in a number room.");
  const { labels, groups } = g.rooms;
  const old = groups[labels[i]].length;
  const moves: RoomMove[] = [];
  const goals = Object.keys(p.intentions).length > 0;
  const seen = new Set([labels[i]]);
  function evaluate(target?: number) {
    const rooms = { ...p.rooms! };
    paintNumberRoom(rooms, g.width, [i!], target);
    const q = { ...p, rooms };
    const layout = checkGrid(q);
    const size = target === undefined ? 1 : groups[labels[target]].length + 1;
    const engine = gridEngine(q, layout);
    const answers = tally(engine.boundedSearch(cap, 0, budget));
    let kept: Tally | undefined;
    // A room of size N contributes one of every value through N. If
    // the room-size histogram changes, the grid's digit totals change.
    if (
      !prior.count ||
      answers?.count === 0 ||
      old !== size ||
      groups.length !== layout.rooms!.groups.length
    ) {
      kept = exact(0);
    } else {
      const intersection = gridEngine(q, layout, false, base.rules);
      const root = intersection.root.slice();
      for (let j = 0; j < root.length; j++) root[j] &= base.root[j];
      kept = tally(intersection.boundedSearch(cap, 0, budget, root));
    }
    const intended = goals
      ? answers?.count === 0
        ? false
        : gridEngine(q, layout, true).boundedSearch(0, 0, budget)?.capped
      : undefined;
    moves.push({
      cell: id,
      to: target === undefined ? undefined : g.active[target],
      size,
      answers,
      kept,
      lost: remaining(prior, kept),
      gained: remaining(answers, kept),
      intended,
    });
  }
  if (old > 1) evaluate();
  for (const j of sideNeighbors(i, g.width, labels.length)) {
    if (seen.has(labels[j]) || groups[labels[j]].length === 16) continue;
    seen.add(labels[j]);
    evaluate(j);
  }
  return moves;
}
