// Persistent positions are physical coordinates. Compact solver indexes
// are rebuilt independently for each edit. Leave room for boundary vertices.
export const coordKey = (row: number, col: number) => row * 64 + col;
export const rowOf = (id: number) => Math.floor(id / 64);
export const colOf = (id: number) => id % 64;
export const gridName = (k: number) => `R${rowOf(k) + 1}C${colOf(k) + 1}`;
export type Segment = [number, number];
export type Point = [number, number];
export const vertex = (id: number): Point => [colOf(id), rowOf(id)];
export const center = (id: number): Point => [colOf(id) + 0.5, rowOf(id) + 0.5];

// Preserve the existing encoding of small pairs (including serialized
// relation overrides). Larger endpoints occupy disjoint ranges above it.
export function pairKey(a: number, b: number) {
  const lo = Math.min(a, b),
    hi = Math.max(a, b);
  return hi < 256 ? lo * 256 + hi : hi * hi + lo;
}

export interface Side {
  corners: Segment;
  cells: number[];
  key: number;
}

// Every live cell contributes four sides. Both neighbors point to the
// same physical border. The sides of a hole still belong to its neighbors.
export function lattice(active: number[], index: Map<number, number>) {
  const sides = new Map<number, Side>();
  const around = new Map<number, Side[]>();
  for (const id of active) {
    const ring: Side[] = [];
    for (const corners of [
      [id, id + 1],
      [id + 1, id + 65],
      [id + 64, id + 65],
      [id, id + 64],
    ] as Segment[]) {
      const key = pairKey(...corners);
      let side = sides.get(key);
      if (!side) sides.set(key, (side = { key, corners, cells: [] }));
      side.cells.push(id);
      ring.push(side);
    }
    around.set(id, ring);
  }
  const inside = [...sides.values()].filter((s) => s.cells.length === 2);
  return { active, index, sides, around, inside };
}
export type Lattice = ReturnType<typeof lattice>;

export function midpoint([a, b]: Segment, point: (id: number) => Point = vertex): Point {
  const [x, y] = point(a),
    [u, v] = point(b);
  return [(x + u) / 2, (y + v) / 2];
}

// Round to the nearest side of a square from either half of its hit
// area. Keep corners unambiguous and reject points off the actual grid.
export function sideAt(board: Lattice, x: number, y: number, throughCenters = false) {
  if (throughCenters) {
    x -= 0.5;
    y -= 0.5;
  }
  const dx = Math.abs(x - Math.round(x)),
    dy = Math.abs(y - Math.round(y));
  if (Math.min(dx, dy) > 0.38 || Math.max(dx, dy) < 0.13) return;
  const vertical = dx < dy;
  const r = vertical ? Math.floor(y) : Math.round(y),
    c = vertical ? Math.round(x) : Math.floor(x);
  if (r < 0 || c < 0 || r > 48 || c > 48) return;
  const a = coordKey(r, c);
  if (throughCenters) {
    const s = board.around.get(a)?.[vertical ? 2 : 1];
    return s?.cells.length === 2 ? s : undefined;
  }
  return board.sides.get(pairKey(a, a + (vertical ? 64 : 1)));
}

export function checkSegment(e: Segment) {
  if (
    !Array.isArray(e) ||
    e.length !== 2 ||
    !e.every((i) => Number.isInteger(i) && i >= 0 && i < 4096) ||
    e[0] >= e[1]
  )
    throw Error("Choose two different positions in reading order.");
}

export function runGeometry(board: Lattice, walls: Segment[]) {
  if (!Array.isArray(walls) || walls.length > board.inside.length) throw Error("Invalid wall list.");
  const blocked = new Set<number>();
  for (const wall of walls) {
    checkSegment(wall);
    const id = pairKey(...wall);
    if (blocked.has(id) || board.sides.get(id)?.cells.length !== 2)
      throw Error("A wall needs two active neighbors.");
    blocked.add(id);
  }
  const { index, active } = board;
  const masks = new Uint16Array(active.length).fill(65535);
  function scan(step: number, before: number, after: number) {
    const lines: number[][] = [];
    const lengths = new Int16Array(17);
    const member = new Array<number[]>(active.length);
    const open = (i: number, d: number) => {
      const side = board.around.get(i)![d];
      return side.cells.length === 2 && !blocked.has(side.key);
    };
    for (const start of active) {
      if (open(start, before)) continue;
      const cells: number[] = [];
      for (let i = start; ; i += step) {
        cells.push(index.get(i)!);
        if (!open(i, after)) break;
      }
      lengths[cells.length]++;
      lines.push(cells);
      for (const slot of cells) {
        masks[slot] &= (1 << cells.length) - 1;
        member[slot] = cells;
      }
    }
    return { lines, lengths, member };
  }
  const horizontal = scan(1, 3, 1),
    vertical = scan(64, 0, 2);
  const balanced = horizontal.lengths.every((count, i) => count === vertical.lengths[i]);
  return { horizontal, vertical, blocked, masks, balanced };
}
export type Runs = ReturnType<typeof runGeometry>;

// A single split or join changes three histogram entries. Reject every
// other wall before compiling any rules for a repair probe.
export function balances(board: Lattice, runs: Runs, side: Side) {
  const [a, b] = side.cells;
  const across = b === a + 1;
  const split = !runs.blocked.has(side.key);
  const members = (across ? runs.horizontal : runs.vertical).member;
  const left = members[board.index.get(a)!];
  const x = split ? left.indexOf(board.index.get(a)!) + 1 : left.length;
  const y = split ? left.length - x : members[board.index.get(b)!].length;
  const sign = across === split ? 1 : -1;
  for (let i = 1; i <= 16; i++) {
    const change = Number(i === x) + Number(i === y) - Number(i === x + y);
    if (runs.horizontal.lengths[i] - runs.vertical.lengths[i] + sign * change) return false;
  }
  return true;
}
