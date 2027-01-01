import { mineBase, mineCount, mineRing } from "./mines.js";
import { hasSight, sightRays, visibleCells } from "./sight-lines.js";
import { Engine } from "./engine.js";
import { intentionRules } from "./intentions.js";
import { blankCircle, circleBase } from "./kurotto.js";
import { rectangularNeighbors } from "./connected.js";
import { range, type Puzzle } from "./model.js";

export interface IslandOption {
  after: number;
  count?: number;
  capped?: boolean;
  intended?: boolean;
  view?: number[];
}

export function islandTrial(p: Puzzle, i: number, after: number, cap: number, budget: number): IslandOption {
  const f = p.field!,
    clues = f.clues.slice();
  clues[i] = after;
  const q = { ...p, field: { ...f, clues } },
    e = new Engine(q);
  const preview = after > 3 && hasSight(f.kind);
  const answer = e.boundedSearch(cap, Number(preview), budget);
  let intended: boolean | undefined;
  if (answer?.count && q.intentions?.length) {
    const goals = intentionRules(q);
    intended = new Engine(q, [...goals, ...e.rules]).boundedSearch(0, 0, budget)?.capped;
  }
  const result: IslandOption = { after, count: answer?.count, capped: answer?.capped, intended };
  if (preview && answer?.count)
    result.view = visibleCells(sightRays(p.n, i), answer.solution, f.digits ? clues.length : 0);
  return result;
}

// The land area changes when an island number changes. A member cannot
// pass through another island or border its seed, even on an empty grid.
function islandLimit(clues: number[], cell: number, around: number[][], emptySea: boolean) {
  const blocked = new Uint8Array(clues.length);
  let other = 0,
    sea = 0;
  for (let i = 0; i < clues.length; i++) {
    if (i === cell) continue;
    if (clues[i] === 1) {
      blocked[i] = 1;
      sea++;
    }
    if (clues[i] <= 3) continue;
    other += clues[i] - 3;
    blocked[i] = 1;
    for (const j of around[i]) blocked[j] = 1;
  }
  if (blocked[cell]) return 0;
  const area = [cell];
  blocked[cell] = 1;
  for (const i of area)
    for (const j of around[i])
      if (!blocked[j]) {
        blocked[j] = 1;
        area.push(j);
      }
  return Math.min(area.length, clues.length - other - Math.max(Number(!emptySea), sea));
}

export function compareIslands(
  p: Puzzle,
  cell: number,
  cap: number,
  prove = false,
  progress?: (rows: IslandOption[]) => void,
) {
  const { n, field: f } = p,
    length = n * n;
  if (
    !f ||
    (f.kind !== "ships" &&
      f.kind !== "park" &&
      !hasSight(f.kind) &&
      f.kind !== "nurikabe" &&
      f.kind !== "mines" &&
      f.kind !== "kurotto")
  )
    throw Error("Choose a numbered shading puzzle.");
  if (!Number.isInteger(cell) || cell < 0 || cell >= length) throw Error("Select a cell to compare.");
  if (!Number.isInteger(cap) || cap < 1 || cap > 10000) throw Error("Choose a cap from 1 to 10,000.");
  if (f.kind === "ships" || f.kind === "park") {
    const options: IslandOption[] = [];
    for (const after of range(f.kind === "ships" ? 9 : 3)) {
      options.push(islandTrial(p, cell, after, cap, prove ? Infinity : 1600));
      progress?.(options);
    }
    return options;
  }
  const mines = f.kind === "mines" ? mineRing(n, cell) : undefined;
  const rings = f.kind === "kurotto",
    sight = hasSight(f.kind);
  const neighbors = rectangularNeighbors(n);
  const around = range(length).map((i) => neighbors(i).filter((j) => j >= 0 && j < length));
  const rays = sight ? sightRays(n, cell) : undefined;
  const rows: IslandOption[] = [
    0,
    1,
    2,
    ...(rings ? [blankCircle] : []),
    ...range(mines ? 9 : sight ? 2 * n - 1 : length).map((i) => i + (rings ? circleBase : 4)),
  ].map((after) => ({ after }));
  function tally(row: IslandOption, count: number) {
    row.count = Math.min(count, cap);
    row.capped = count > cap;
  }
  if (!rings && !sight && !mines) {
    const max = islandLimit(f.clues, cell, around, f.kind === "nurikabe" && !!f.emptySea);
    // Every 2×2 must touch land. Each island starts by covering the
    // blocks at its seed. Each connected step covers at most two more.
    const blocks = (i: number) => 1 << (around[i].length - 2);
    let uncovered = (n - 1) ** 2 - blocks(cell);
    for (let i = 0; i < length; i++)
      if (i !== cell && f.clues[i] > 3) uncovered -= blocks(i) + 2 * (f.clues[i] - 4);
    for (const row of rows)
      if (row.after > 3 && (row.after > 3 + max || 2 * (row.after - 4) < uncovered)) tally(row, 0);
  }
  // Removing a sight, mine or Kurotto clue is an exact relaxation. One complete layout
  // supports an empty cell, its color, and if light, exactly one number.
  // Deduplicate dark groups that touch the circle from several sides.
  const goals = !!p.intentions?.length;
  if (rings || sight || mines) {
    const clues = f.clues.slice();
    clues[cell] = 0;
    const q = { ...p, field: { ...f, clues } };
    const offset = f.digits ? length : 0;
    const { samples, complete } = new Engine(q).sampleSpace(1, 256, 1600);
    const counts = new Uint16Array(length + circleBase);
    const seen = new Uint8Array(length);
    const queue = new Uint16Array(length);
    for (const sample of samples) {
      counts[0]++;
      const color = sample[cell + offset];
      counts[color]++;
      if (color === 1) continue;
      if (mines) {
        counts[mineBase + mineCount(mines, sample, offset)]++;
        continue;
      }
      if (rays) {
        const view = visibleCells(rays, sample, offset);
        const number = view.length + 4;
        counts[number]++;
        rows[number - 1].view ??= view;
        continue;
      }
      counts[blankCircle]++;
      seen.fill(0);
      let end = 1;
      queue[0] = cell;
      for (let j = 0; j < end; j++)
        for (const t of around[queue[j]]) {
          if (seen[t] || sample[t + offset] !== 1) continue;
          seen[t] = 1;
          queue[end++] = t;
        }
      counts[circleBase + end - 1]++;
    }
    for (const row of rows) {
      const count = counts[row.after];
      if ((!goals || !count) && (complete || count > cap)) tally(row, count);
    }
  }
  const current = rows.find((r) => r.after === f.clues[cell])!;
  const order = [current, ...rows.filter((row) => row !== current)];
  const budget = Math.max(length + 64, Math.min(1600, Math.floor(48000 / length)));
  const pending = (r: IslandOption) =>
    r.count === undefined || !!(goals && r.count && r.intended === undefined);
  let last = 0;
  for (let pass = 0; pass <= (prove ? 1 : 0); pass++) {
    for (const row of order) {
      if (!pending(row)) continue;
      if (rings && row.after === blankCircle && !pending(rows[2]))
        Object.assign(row, rows[2], { after: blankCircle });
      else Object.assign(row, islandTrial(p, cell, row.after, cap, pass ? Infinity : budget));
      if (progress && performance.now() - last > 80) {
        progress(rows);
        last = performance.now();
      }
    }
  }
  return rows;
}
