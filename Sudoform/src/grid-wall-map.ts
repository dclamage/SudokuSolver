import { type CustomGrid, type GridGeometry, gridEngine } from "./custom-grid.js";
import { balances, pairKey, runGeometry, type Segment, type Side } from "./grid-geometry.js";

export interface WallChange {
  key: number;
  count?: number;
  capped?: boolean;
  intended?: boolean;
}
export interface WallMap {
  pairs: boolean;
  complete: boolean;
  options: WallChange[];
}

export function setWall(walls: Segment[], side: Side, add: boolean) {
  const i = walls.findIndex((e) => pairKey(...e) === side.key);
  if (i < 0 && add) walls.push(side.corners);
  if (i >= 0 && !add) walls.splice(i, 1);
}

// Changing the run lengths can bring answers back. Only reuse the
// coordinate map, never the old candidate masks or sample solutions.
export function wallMap(p: CustomGrid, g: GridGeometry, cap: number, budget = 60000): WallMap {
  const mesh = g.mesh!,
    original = g.runs!,
    pairs = original.balanced;
  const map: WallMap = { pairs, options: [], complete: true };
  const seen = new Set<number>();
  const starts = new Map<number, WallChange>();
  const privateGoals = Object.keys(p.intentions).length > 0;
  function trial(walls: Segment[], first: Side, other?: Side) {
    const layout = { ...g, runs: runGeometry(mesh, walls) };
    const query = (honor: boolean, limit: number) => {
      if (budget <= 0) return;
      const engine = gridEngine(p, layout, honor);
      const s = engine.boundedSearch(limit, 0, Math.min(5000, budget));
      budget -= engine.visits + 20;
      return s;
    };
    const r = query(false, pairs ? 0 : cap);
    if (!r) {
      map.complete = false;
      return;
    }
    if (!r.count && !r.capped) return;
    const intended = privateGoals ? query(true, 0)?.capped : undefined;
    if (privateGoals && intended === undefined) map.complete = false;
    if (!pairs) {
      map.options.push({ key: first.key, count: r.count, capped: r.capped, intended });
      return;
    }
    // On a balanced board a badge promises at least one compatible
    // partner. Count solutions only after the setter picks a first wall.
    for (const side of [first, other!]) {
      if (seen.has(side.key)) continue;
      if (!starts.has(side.key) || intended) starts.set(side.key, { key: side.key, intended });
      if (!privateGoals || intended) seen.add(side.key);
    }
  }
  for (const first of mesh.inside) {
    if (budget <= 0) {
      map.complete = false;
      break;
    }
    if (!pairs && !balances(mesh, original, first)) continue;
    const walls = p.runs!.walls.slice();
    setWall(walls, first, !original.blocked.has(first.key));
    if (!pairs) {
      trial(walls, first);
      continue;
    }
    const next = runGeometry(mesh, walls);
    for (const second of mesh.inside) {
      if (budget <= 0) {
        map.complete = false;
        break;
      }
      if (
        second.key <= first.key ||
        (seen.has(first.key) && seen.has(second.key)) ||
        !balances(mesh, next, second)
      )
        continue;
      const both = walls.slice();
      setWall(both, second, !original.blocked.has(second.key));
      trial(both, first, second);
    }
  }
  if (pairs) {
    map.options = Array.from(starts.values());
    // Another partner might preserve the intention, even when all
    // partners examined so far break it.
    if (!map.complete) for (const opt of map.options) if (!opt.intended) opt.intended = undefined;
  }
  return map;
}
