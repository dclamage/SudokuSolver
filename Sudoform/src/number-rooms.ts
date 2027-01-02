import { binary, distinct, type Rule } from "./rules.js";

// The painting and the two local rules are independent. Store each room
// once, deriving all its bounds and neighbor relations when compiling.
export const separation = {
  none: "No extra limit",
  sides: "Different across sides",
  king: "Different across sides and corners",
  ripple: "Ripple distance",
};
export const ordering = {
  none: "Any order",
  down: "Decrease down each room",
  path: "Consecutive digits share a side",
};
export interface NumberRooms {
  areas: number[];
  apart: keyof typeof separation;
  order: keyof typeof ordering;
}
export const roomStyles = {
  cojun: { name: "Cojun", apart: "sides", order: "down" },
  ripple: { name: "Ripple Effect", apart: "ripple", order: "none" },
  meander: { name: "Meander", apart: "king", order: "path" },
  suguru: { name: "Suguru", apart: "king", order: "none" },
} as const;
export type RoomStyle = keyof typeof roomStyles;
export function roomStyle(r: NumberRooms) {
  return (Object.keys(roomStyles) as RoomStyle[]).find(
    (k) => r.apart === roomStyles[k].apart && r.order === roomStyles[k].order,
  );
}
export function roomName(r: NumberRooms) {
  const style = roomStyle(r);
  return style ? roomStyles[style].name : "Number rooms";
}
export function roomDescription(r: NumberRooms) {
  return [
    "Fill each room of size N with 1–N once each.",
    {
      none: "",
      sides: "Equal digits cannot share a side.",
      king: "Equal digits cannot share a side or corner.",
      ripple: "Two copies of a digit in a row or column must have at least that many cells between them.",
    }[r.apart],
    {
      none: "",
      down: "Of two vertically adjacent cells in the same room, the upper digit is larger.",
      path: "Within each room, consecutive digits must share a side.",
    }[r.order],
  ]
    .filter(Boolean)
    .join(" ");
}
export function sideNeighbors(i: number, w: number, m: number) {
  const adj: number[] = [];
  if (i % w) adj.push(i - 1);
  if (i % w < w - 1) adj.push(i + 1);
  if (i >= w) adj.push(i - w);
  if (i + w < m) adj.push(i + w);
  return adj;
}
function components(areas: number[], w: number) {
  const labels = areas.map(() => -1),
    groups: number[][] = [];
  for (let i = 0; i < areas.length; i++) {
    if (labels[i] !== -1) continue;
    const group = [i];
    const id = groups.length;
    labels[i] = id;
    for (const j of group)
      for (const k of sideNeighbors(j, w, areas.length))
        if (labels[k] === -1 && areas[j] === areas[k]) {
          labels[k] = id;
          group.push(k);
        }
    groups.push(group);
  }
  return { labels, groups };
}
export function numberRoomPlan(r: NumberRooms, w: number, h: number) {
  const size = w * h;
  if (
    !r ||
    typeof r.apart !== "string" ||
    typeof r.order !== "string" ||
    !Object.hasOwn(separation, r.apart) ||
    !Object.hasOwn(ordering, r.order) ||
    !Array.isArray(r.areas) ||
    r.areas.length !== size ||
    !r.areas.every((v) => Number.isInteger(v) && v >= 0 && v < size)
  )
    throw Error("Choose a room and valid number rules for every cell.");
  const plan = components(r.areas, w);
  if (new Set(r.areas).size !== plan.groups.length) throw Error("Keep every room connected by sides.");
  if (plan.groups.some((cells) => cells.length > 16)) throw Error("Each room can hold at most 16 cells.");
  return plan;
}

// Recompute connected components after a stroke. Painting through the
// middle of another room can leave two independent rooms behind.
export function paintNumberRoom(r: NumberRooms, w: number, positions: Iterable<number>, join?: number) {
  if (join !== undefined && (!Number.isInteger(join) || join < 0 || join >= r.areas.length))
    throw Error("Select a room inside the grid.");
  const cells = new Set(positions);
  const next = r.areas.slice();
  if (!cells.size) return;
  for (const i of cells) {
    if (!Number.isInteger(i) || i < 0 || i >= next.length) throw Error("Select cells inside the grid.");
    next[i] = join === undefined ? -1 : r.areas[join];
  }
  const { labels, groups } = components(next, w);
  const first = join ?? cells.values().next().value!;
  for (const i of cells)
    if (labels[i] !== labels[first]) throw Error("Connect the painted cells through sides.");
  if (groups[labels[first]].length > 16) throw Error("Each room can hold at most 16 cells.");
  r.areas = labels;
}

function consecutiveRoom(cells: number[], areas: number[], w: number): Rule {
  const around = cells.map((i) => sideNeighbors(i, w, areas.length).filter((j) => areas[i] === areas[j]));
  const last = 1 << (cells.length - 1);
  return {
    cells,
    filter(b) {
      for (let k = 0; k < cells.length; k++) {
        let support = 0;
        const adjacent = around[k];
        for (let j = 0; j < adjacent.length; j++) support |= b[adjacent[j]];
        // Only 1 lacks a predecessor, and only N lacks a successor.
        if (!(b[cells[k]] &= ((support << 1) | 1) & ((support >> 1) | last))) return false;
      }
      return true;
    },
  };
}

export function numberRoomRules(
  r: NumberRooms,
  groups: number[][],
  w: number,
  n: number,
  domains: Uint16Array,
) {
  const filters: Rule[] = [];
  const { areas } = r;
  for (const cells of groups) {
    const mask = (1 << cells.length) - 1;
    for (const i of cells) domains[i] &= mask;
    if (cells.length === 1) continue;
    filters.push(distinct(cells, cells.length));
    if (r.order === "path") filters.push(consecutiveRoom(cells, areas, w));
  }
  const down = binary(n, (a, b) => a > b),
    apart = binary(n, (a, b) => a !== b);
  const ripple =
    r.apart === "ripple"
      ? Array.from({ length: n + 1 }, (_, distance) => binary(n, (a, b) => a !== b || a < distance))
      : [];
  const m = areas.length;
  for (let i = 0; i < m; i++) {
    const x = i % w;
    if (r.order === "down" && i + w < m && areas[i] === areas[i + w]) filters.push(down(i, i + w));
    if (r.apart === "none") continue;
    const reach = r.apart === "ripple" ? n : 1;
    for (let d = 1; d <= reach; d++) {
      const rule = ripple[d] ?? apart;
      if (x + d < w && areas[i] !== areas[i + d]) filters.push(rule(i, i + d));
      if (i + w * d < m && areas[i] !== areas[i + w * d]) filters.push(rule(i, i + w * d));
    }
    if (r.apart === "king" && i + w < m) {
      if (x && areas[i] !== areas[i + w - 1]) filters.push(apart(i, i + w - 1));
      if (x < w - 1 && areas[i] !== areas[i + w + 1]) filters.push(apart(i, i + w + 1));
    }
  }
  return filters;
}
