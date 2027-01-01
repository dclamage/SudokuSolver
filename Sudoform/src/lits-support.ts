import { orthogonal } from "./chaos.js";
import type { Tile, TileKind } from "./lits.js";
import { range } from "./model.js";
import type { Rule } from "./rules.js";

interface Contact {
  available: Uint32Array;
  compatible: Uint32Array;
  touches: Uint32Array;
}

// Index tiles by room, by type and by occupied cell. A large room may
// have hundreds of placements and uses as many 32-bit words as it needs.
export function tileRule(n: number, map: number[], lists: Tile[][], offset: number): Rule {
  const words = lists.map((list) => Math.ceil(list.length / 32));
  const available = words.map((length) => new Uint32Array(length));
  const all = words.map((length) => new Uint32Array(length));
  const occupying = map.map((k) => new Uint32Array(words[k]));
  const types = words.map((length) => {
    const index: Record<TileKind, Uint32Array> = {
      I: new Uint32Array(length),
      S: new Uint32Array(length),
      L: new Uint32Array(length),
      T: new Uint32Array(length),
    };
    return index;
  });
  for (let k = 0; k < lists.length; k++)
    lists[k].forEach((tile, id) => {
      const w = id >>> 5,
        bit = 1 << (id & 31);
      all[k][w] |= bit;
      types[k][tile.kind][w] |= bit;
      for (const i of tile.cells) occupying[i][w] |= bit;
    });
  const neighbors = map.map((k, i) => orthogonal(n, i).filter((j) => map[j] !== k));
  // Only a square split across exactly two rooms can be excluded by a
  // pair alone. The shared shading rule handles three- and four-way joins.
  const squares: number[][][] = lists.map(() => []);
  for (let i = 0; i < n * (n - 1); i++) {
    if (i % n === n - 1) continue;
    const square = [i, i + 1, i + n, i + n + 1];
    const ids = new Set(square.map((j) => map[j]));
    if (ids.size === 2) for (const k of ids) squares[k].push(square);
  }
  const contacts = lists.map((list, k) =>
    list.map((tile) => {
      const links = new Map<number, Contact>();
      for (const i of tile.cells)
        for (const j of neighbors[i]) {
          const o = map[j];
          let link = links.get(o);
          if (!link) {
            link = {
              available: available[o],
              compatible: all[o].slice(),
              touches: new Uint32Array(words[o]),
            };
            links.set(o, link);
          }
          for (let w = 0; w < words[o]; w++) link.touches[w] |= occupying[j][w];
        }
      for (const [o, link] of links) {
        for (let w = 0; w < words[o]; w++) link.compatible[w] &= ~(link.touches[w] & types[o][tile.kind][w]);
        for (const square of squares[k]) {
          if (!square.every((i) => map[i] === o || tile.cells.includes(i))) continue;
          for (let w = 0; w < words[o]; w++) {
            let completes = -1;
            for (const i of square) if (map[i] === o) completes &= occupying[i][w];
            link.compatible[w] &= ~completes;
          }
        }
      }
      return Array.from(links.values());
    }),
  );
  // A tile needs a compatible counterpart in every adjacent room and
  // must be able to join the rest of the shaded network at least once.
  function supported(links: Contact[]) {
    let connected = lists.length === 1;
    for (let j = 0; j < links.length; j++) {
      const link = links[j];
      let ok = 0;
      for (let w = 0; w < link.available.length; w++) {
        const possible = link.available[w] & link.compatible[w];
        ok |= possible;
        if (possible & link.touches[w]) connected = true;
        if (ok && connected) break;
      }
      if (!ok) return false;
    }
    return connected;
  }
  return {
    cells: range(n * n).map((i) => offset + i),
    filter(board) {
      for (let k = 0; k < available.length; k++) available[k].set(all[k]);
      for (let i = 0; i < map.length; i++) {
        const v = board[offset + i];
        if (v === 3) continue;
        if (!v) return false;
        const slots = available[map[i]],
          mask = occupying[i];
        for (let w = 0; w < slots.length; w++) slots[w] &= v === 1 ? mask[w] : ~mask[w];
      }
      let change = true;
      while (change) {
        change = false;
        for (let k = 0; k < available.length; k++) {
          const slots = available[k];
          let any = 0;
          for (let w = 0; w < slots.length; w++) {
            for (let m = slots[w]; m; m &= m - 1) {
              const d = m & -m;
              if (!supported(contacts[k][w * 32 + 31 - Math.clz32(d)])) {
                slots[w] ^= d;
                change = true;
              }
            }
            any |= slots[w];
          }
          if (!any) return false;
        }
      }
      for (let i = 0; i < map.length; i++) {
        const slots = available[map[i]],
          mask = occupying[i];
        let dark = 0,
          light = 0;
        for (let w = 0; w < slots.length; w++) {
          dark |= slots[w] & mask[w];
          light |= slots[w] & ~mask[w];
          if (dark && light) break;
        }
        if (!dark) board[i + offset] = 2;
        else if (!light) board[i + offset] = 1;
      }
      return true;
    },
  };
}
