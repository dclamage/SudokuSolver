import { orthogonal } from "./chaos.js";
import { range } from "./model.js";
import type { Rule } from "./rules.js";

export type TileKind = "L" | "I" | "T" | "S";
export interface Tile {
  kind: TileKind;
  cells: number[];
}

// A cut through an existing room can split it. Each connected piece
// bounded by the visible lines is its own room, even during editing.
export function roomMap(n: number, areas: number[]) {
  const map = new Int16Array(n * n).fill(-1);
  let id = 0;
  for (let i = 0; i < map.length; i++)
    if (map[i] < 0) {
      map[i] = id;
      const queue = [i];
      for (const j of queue)
        for (const k of orthogonal(n, j))
          if (map[k] < 0 && areas[k] === areas[i]) {
            map[k] = id;
            queue.push(k);
          }
      id++;
    }
  return Array.from(map);
}
export function rooms(n: number, areas: number[]) {
  const out: number[][] = [];
  roomMap(n, areas).forEach((v, i) => (out[v] ??= []).push(i));
  return out;
}

function classify(n: number, cells: number[]): TileKind | undefined {
  const rows = cells.map((i) => Math.floor(i / n)),
    cols = cells.map((i) => i % n);
  const height = new Set(rows).size,
    width = new Set(cols).size;
  if (height === 2 && width === 2) return;
  if (height === 1 || width === 1) return "I";
  if (cells.some((i) => orthogonal(n, i).filter((j) => cells.includes(j)).length === 3)) return "T";
  for (const axis of [rows, cols]) if (axis.some((i) => axis.filter((j) => j === i).length === 3)) return "L";
  return "S";
}

export function tetrominoes(n: number, area: number[]) {
  const members = new Set(area),
    out: Tile[] = [];
  let frontier = area.map((i) => [i]);
  for (let len = 2; len <= 4; len++) {
    const next = new Map<string, number[]>();
    for (const cells of frontier)
      for (const i of cells)
        for (const j of orthogonal(n, i))
          if (members.has(j) && !cells.includes(j)) {
            const more = [...cells, j].sort((a, b) => a - b);
            next.set(more.join(","), more);
          }
    frontier = Array.from(next.values());
  }
  for (const cells of frontier) {
    const kind = classify(n, cells);
    if (kind) out.push({ kind, cells });
  }
  return out;
}

// Keep whole shapes as local supports. If every surviving tile in a
// neighboring room has one type, exclude touching tiles of that type.
export function litsRule(n: number, areas: number[], offset: number): Rule {
  const collections = rooms(n, areas);
  const neighbors = range(n * n).map((i) => orthogonal(n, i));
  const map = roomMap(n, areas);
  const lists = collections.map((a) => tetrominoes(n, a));
  const borders = collections.map((area, k) =>
    Array.from(new Set(area.flatMap((i) => neighbors[i].map((j) => map[j])))).filter((j) => j !== k),
  );
  const support = new Uint16Array(n * n);
  const touch = (a: Tile, b: Tile) => a.cells.some((i) => neighbors[i].some((j) => b.cells.includes(j)));
  return {
    cells: range(n * n).map((i) => offset + i),
    filter(b) {
      const options = lists.map((list, k) => {
        const must = collections[k].filter((i) => b[i + offset] === 1);
        return list.filter(
          (t) => must.every((i) => t.cells.includes(i)) && t.cells.every((i) => b[i + offset] & 1),
        );
      });
      if (options.some((list) => !list.length)) return false;
      let change = true;
      while (change) {
        change = false;
        for (let k = 0; k < options.length; k++) {
          const list = options[k],
            kind = list[0].kind;
          if (!list.every((t) => t.kind === kind)) continue;
          for (const j of borders[k]) {
            const targets = options[j];
            let keep = 0;
            for (const t of targets)
              if (t.kind !== kind || list.some((u) => !touch(t, u))) targets[keep++] = t;
            if (!keep) return false;
            if (keep < targets.length) {
              targets.length = keep;
              change = true;
            }
          }
        }
      }
      support.fill(0);
      for (let k = 0; k < options.length; k++) {
        const list = options[k];
        for (const t of list) for (const i of t.cells) support[i]++;
        for (const i of collections[k]) {
          if (!support[i]) b[i + offset] = 2;
          else if (support[i] === list.length) b[i + offset] = 1;
        }
      }
      return true;
    },
  };
}
