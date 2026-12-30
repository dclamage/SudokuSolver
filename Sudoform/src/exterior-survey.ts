import { Engine } from "./engine.js";
import { exteriorCell, perimeter, type ExteriorKind } from "./exterior.js";
import type { Puzzle } from "./model.js";

export interface OutsideTrial {
  id: number;
  count?: number;
  capped?: boolean;
}

// Adding a fixed exterior value can only filter existing solutions.
// Each trial gets its own queue because region variables may have shifted.
export function outsideSurvey(
  p: Puzzle,
  kind: ExteriorKind,
  value: number,
  cap = 100,
  budget = 2500,
): OutsideTrial[] {
  const x = p.exterior ?? { cells: [], paths: [] };
  return perimeter(p.n)
    .filter((id) => !x.cells.some((c) => c.id === id))
    .map((id) => {
      const cell = { ...exteriorCell(p.n, id, kind), value };
      const q = { ...p, exterior: { ...x, cells: [...x.cells, cell] } };
      const result = new Engine(q).boundedSearch(cap, 0, budget);
      return result ? { id, count: result.count, capped: result.capped } : { id };
    });
}
