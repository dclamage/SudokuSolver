import { colOf, rowOf, type Lattice, type Segment } from "./grid-geometry.js";
import type { Board, Rule } from "./rules.js";

export const yajilinRules =
  "Draw one loop through every unshaded cell except arrows and blocked clues (gray or ?). Arrows count all shaded cells ahead, even past other clues. Shaded cells cannot share a side.";
export const directions = { up: -64, right: 1, down: 64, left: -1 };
export type Direction = keyof typeof directions;
export const arrowGlyph = { up: "↑", right: "→", down: "↓", left: "←" };
export type Arrow = { direction: Direction; count: number } | "block";
export type Paint = Record<number, 1 | 2>;
export interface Yajilin {
  plainArrows?: true;
  arrows: Record<number, Arrow>;
  marks: Paint;
  intentions: Paint;
}

export function checkYajilin(board: Lattice, game: Yajilin) {
  if (game?.plainArrows !== undefined && game.plainArrows !== true)
    throw Error("Invalid Yajilin arrow display.");
  for (const list of [game?.arrows, game?.marks, game?.intentions]) {
    if (
      !list ||
      typeof list !== "object" ||
      Array.isArray(list) ||
      Object.keys(list).some((id) => String(+id) !== id || !board.index.has(+id))
    )
      throw Error("Put arrows and shading on active cells.");
  }
  for (const a of Object.values(game.arrows))
    if (
      a !== "block" &&
      (!a ||
        typeof a.direction !== "string" ||
        !Object.hasOwn(directions, a.direction) ||
        !Number.isInteger(a.count) ||
        a.count < 0 ||
        a.count > 15)
    )
      throw Error("Give the arrow a direction and a count from 0 to 15.");
  for (const list of [game.marks, game.intentions])
    for (const [id, value] of Object.entries(list))
      if (game.arrows[+id] || (value !== 1 && value !== 2))
        throw Error("Shade or clear only non-clue cells.");
  return board;
}

// Preserve gaps in the ray. Two squares separated by a clue or a cutout
// are not neighbors. The longest ray on a 16×16 board is 15 cells.
export function ray(id: number, direction: Direction, width: number, height: number) {
  const size = { up: rowOf(id), right: width - colOf(id) - 1, down: height - rowOf(id) - 1, left: colOf(id) }[
    direction
  ];
  return Array.from({ length: size }, (_, i) => id + (i + 1) * directions[direction]);
}

let independent: Uint8Array | undefined;
function arrowRule(slots: number[], count: number): Rule {
  if (!independent) {
    independent = new Uint8Array(1 << 15);
    for (let bits = 1; bits < independent.length; bits++) {
      const first = bits & -bits;
      independent[bits] = 1 + independent[bits & ~(first | (first << 1))];
    }
  }
  const max = independent;
  return {
    cells: slots.filter((i) => i >= 0),
    filter(b) {
      let fixed = 0,
        free = 0,
        need = count;
      for (let j = 0; j < slots.length; j++) {
        const i = slots[j];
        if (i < 0) continue;
        if (b[i] === 1) {
          fixed |= 1 << j;
          need--;
        } else if (b[i] === 3) free |= 1 << j;
      }
      if (need < 0 || fixed & (fixed << 1)) return false;
      // Every count from zero to the maximum independent subset is
      // attainable. Test both choices with two table lookups per square.
      const possible = free & ~((fixed << 1) | (fixed >>> 1));
      if (max[possible] < need) return false;
      while (free) {
        const bit = free & -free,
          i = slots[31 - Math.clz32(bit)];
        free ^= bit;
        if (!(possible & bit) || !need || max[possible & ~(bit | (bit << 1) | (bit >>> 1))] < need - 1)
          b[i] = 2;
        else if (max[possible ^ bit] < need) b[i] = 1;
      }
      return true;
    },
  };
}

// Every visit alternates checkerboard colors, even with holes and clues.
function balance(even: number[], odd: number[]): Rule {
  const cells = even.concat(odd);
  return {
    cells,
    filter(b) {
      let lo = 0,
        hi = 0;
      for (let j = 0; j < cells.length; j++) {
        const mask = b[cells[j]];
        if (j < even.length) {
          lo += +(mask === 2);
          hi += +(mask !== 1);
        } else {
          hi -= +(mask === 2);
          lo -= +(mask !== 1);
        }
      }
      if (lo > 0 || hi < 0) return false;
      if (!lo || !hi)
        for (let j = 0; j < cells.length; j++) {
          const i = cells[j];
          if (b[i] === 3) b[i] = j < even.length === !lo ? 1 : 2;
        }
      return true;
    },
  };
}

export function addYajilin(game: Yajilin, mesh: Lattice, edges: Segment[], filters: Rule[], start: number) {
  const { active, index } = mesh;
  const incident = active.map(() => [] as number[]);
  const neighbors = active.map(() => [] as number[]);
  const even: number[] = [],
    odd: number[] = [];
  const width = Math.max(...active.map(colOf)) + 1,
    height = Math.max(...active.map(rowOf)) + 1;
  edges.forEach(([a, b], i) => {
    const x = index.get(a)!,
      y = index.get(b)!;
    incident[x].push(i);
    incident[y].push(i);
    neighbors[x].push(start + y);
    neighbors[y].push(start + x);
  });
  for (const [key, a] of Object.entries(game.arrows)) {
    if (a === "block") continue;
    const slots = ray(+key, a.direction, width, height).map((id) =>
      index.has(id) ? start + index.get(id)! : -1,
    );
    filters.push(arrowRule(slots, a.count));
  }
  active.forEach((id, j) => {
    if (game.arrows[id]) return;
    const slot = start + j,
      at = incident[j],
      around = neighbors[j];
    ((rowOf(id) + colOf(id)) % 2 ? odd : even).push(slot);
    // The loop's degree rule already requires zero or two edges. Link
    // those states to shading in both directions, including isolated cells.
    filters.push({
      cells: [slot, ...at, ...around],
      filter(b) {
        let used = 0,
          possible = 0;
        for (let k = 0; k < at.length; k++) {
          used += +(b[at[k]] === 1);
          possible += b[at[k]] & 1;
        }
        if (used) b[slot] &= 2;
        if (possible < 2) b[slot] &= 1;
        if (!b[slot]) return false;
        if (b[slot] === 1) {
          for (let k = 0; k < at.length; k++) b[at[k]] = 2;
          for (let k = 0; k < around.length; k++) if (!(b[around[k]] &= 2)) return false;
        } else if (b[slot] === 2 && possible === 2)
          for (let k = 0; k < at.length; k++) if (b[at[k]] === 3) b[at[k]] = 1;
        return true;
      },
    });
  });
  filters.unshift(balance(even, odd));
}

export function seedYajilin(b: Board, game: Yajilin, mesh: Lattice, edges: Segment[], honor: boolean) {
  const slot = (id: number) => edges.length + mesh.index.get(id)!;
  edges.forEach(([a, c], i) => {
    if (game.arrows[a] || game.arrows[c]) b[i] &= 2;
  });
  for (const key of Object.keys(game.arrows)) b[slot(+key)] = 2;
  for (const [key, value] of Object.entries(game.marks)) b[slot(+key)] &= value;
  if (honor) for (const [key, value] of Object.entries(game.intentions)) b[slot(+key)] &= value;
}
