import { blank, type Puzzle } from "./model.js";
import type { Edge } from "./chaos.js";

export const oneUpRules =
  "In each horizontal and vertical run between walls or the grid edge, use the numbers 1 through the length of the run exactly once. A single cell counts as a run of length 1.";

export function newOneUp(n: number) {
  const p = blank(n);
  p.houses = { rows: false, columns: false, regions: false };
  p.regions.fill(0);
  p.title = "One Up";
  p.oneUp = { walls: [] };
  return p;
}

export function hasWall(walls: Edge[], [a, b]: Edge) {
  return walls.some(([i, j]) => a === i && b === j);
}

export function toggleWall(p: Puzzle, pair: Edge): Puzzle {
  const walls = p.oneUp!.walls,
    [a, b] = pair;
  return {
    ...p,
    oneUp: {
      walls: hasWall(walls, pair) ? walls.filter(([i, j]) => a !== i || b !== j) : walls.concat([pair]),
    },
  };
}

export interface RunLayout {
  across: number[][];
  down: number[][];
  horizontal: number[];
  vertical: number[];
  balanced: boolean;
}

// Each digit d occurs once in every run of length >= d in BOTH
// directions. Subtracting counts for d+1 gives equal histograms.
export function runLayout(n: number, walls: Edge[]): RunLayout {
  const stops = new Uint8Array(n * n);
  for (const [a, b] of walls) stops[a] |= b === a + 1 ? 1 : 2;
  function scan(step: number, flag: number) {
    const runs: number[][] = [],
      counts = new Array<number>(n + 1).fill(0);
    for (let line = 0; line < n; line++) {
      let cells: number[] = [];
      for (let j = 0, i = line * (step === 1 ? n : 1); j < n; j++, i += step) {
        cells.push(i);
        if (j === n - 1 || stops[i] & flag) {
          counts[cells.length]++;
          runs.push(cells);
          cells = [];
        }
      }
    }
    return { runs, counts };
  }
  const { runs: across, counts: horizontal } = scan(1, 1),
    { runs: down, counts: vertical } = scan(n, 2);
  return { across, down, horizontal, vertical, balanced: horizontal.every((c, i) => c === vertical[i]) };
}

export function wallRuns(p: Puzzle, visible?: number[]) {
  if (!p.oneUp) return [];
  const { n } = p;
  const { across, down } = runLayout(n, p.oneUp.walls);
  if (!visible) return [...across, ...down];
  const lit = new Set(visible);
  // A run under fog is known only when both separating walls are
  // visible too. A grid edge is always known.
  function known(cells: number[], step: number) {
    const a = cells[0],
      b = cells.at(-1)!;
    return (
      cells.every((i) => lit.has(i)) &&
      ((step === 1 ? a % n === 0 : a < n) || lit.has(a - step)) &&
      ((step === 1 ? b % n === n - 1 : b >= n * n - n) || lit.has(b + step))
    );
  }
  return [...across.filter((c) => known(c, 1)), ...down.filter((c) => known(c, n))];
}
