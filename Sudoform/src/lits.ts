import { orthogonal } from "./chaos.js";
import { tileRule } from "./lits-support.js";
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
function collect(map: number[]) {
  const out: number[][] = [];
  map.forEach((v, i) => (out[v] ??= []).push(i));
  return out;
}

export function rooms(n: number, areas: number[]) {
  return collect(roomMap(n, areas));
}

// Generate the distinct orientations once, then translate each template
// from its first occupied square. Some lower rows extend to the left.
function templates() {
  const shapes = {
    L: [0, 4, 8, 9],
    I: [0, 1, 2, 3],
    T: [0, 1, 2, 5],
    S: [1, 2, 4, 5],
  };
  const out = new Map<
    string,
    { kind: TileKind; left: number; right: number; down: number; x: number[]; y: number[] }
  >();
  for (const kind of Object.keys(shapes) as TileKind[]) {
    for (const swap of [true, false])
      for (const a of [1, -1])
        for (const b of [1, -1]) {
          const offsets = shapes[kind]
            .map((i) => ({ x: a * (swap ? i % 4 : i >> 2), y: b * (swap ? i >> 2 : i % 4) }))
            .sort((u, v) => u.y - v.y || u.x - v.x);
          const x = offsets.map((o) => o.x - offsets[0].x),
            y = offsets.map((o) => o.y - offsets[0].y);
          out.set(x.join() + ":" + y.join(), {
            kind,
            x,
            y,
            left: -Math.min(...x),
            right: Math.max(...x),
            down: Math.max(...y),
          });
        }
  }
  return [...out.values()];
}
const oriented = templates();

export function tetrominoes(n: number, area: number[]) {
  const members = new Uint8Array(n * n),
    out: Tile[] = [];
  for (const i of area) members[i] = 1;
  for (const i of area) {
    const col = i % n;
    for (const t of oriented) {
      if (col < t.left || col + t.right >= n || i + t.down * n >= n * n) continue;
      const a = i + t.x[1] + n * t.y[1],
        b = i + t.x[2] + n * t.y[2],
        c = i + t.x[3] + n * t.y[3];
      if (members[a] && members[b] && members[c]) out.push({ kind: t.kind, cells: [i, a, b, c] });
    }
  }
  return out;
}

export function litsRule(n: number, areas: number[], offset: number): Rule {
  const map = roomMap(n, areas);
  const groups = collect(map);
  return tileRule(
    n,
    map,
    groups.map((area) => tetrominoes(n, area)),
    offset,
  );
}
