import { type Rule, size } from "./rules.js";

// For each possible set of available cells, how many mutually
// non-touching stars can fit? Compute only masks encountered in search.
function capacityTable(attack: Int32Array, quota: number) {
  const wide = attack.length > 16;
  const keys = wide ? new Int32Array(8192) : undefined;
  const known = new Uint8Array(wide ? 8192 : 1 << attack.length);
  function capacity(mask: number): number {
    if (!mask) return 0;
    const index = keys ? Math.imul(mask, 0x9e3779b1) >>> 19 : mask;
    if (keys ? keys[index] === mask : known[index]) return known[index];
    const i = 31 - Math.clz32(mask & -mask);
    // Larger capacities are indistinguishable here. Blocking one 3x3
    // neighborhood can remove at most four mutually non-touching stars.
    const take = 1 + capacity(mask & ~attack[i]);
    const skip = take >= quota + 4 ? 0 : capacity(mask & (mask - 1));
    if (keys) keys[index] = mask;
    return (known[index] = Math.max(take, skip));
  }
  return capacity;
}

export function starPacking(n: number, quota: number, offset: number) {
  const around: number[][] = [];
  for (let i = 0; i < n * n; i++) {
    const row = (i / n) | 0,
      col = i % n;
    const ids: number[] = [];
    for (let r = Math.max(0, row - 1); r <= Math.min(n - 1, row + 1); r++)
      for (let c = Math.max(0, col - 1); c <= Math.min(n - 1, col + 1); c++) ids.push(r * n + c);
    around.push(ids);
  }

  return (area: number[]): Rule => {
    if (area.length > 32) throw Error("Star packing supports up to 32 cells per room.");
    const cells = area.map((i) => offset + i);
    const k = cells.length;
    const adj = new Int32Array(n * n);
    for (let i = 0; i < k; i++) for (const j of around[area[i]]) adj[j] |= 1 << i;
    const attack = Int32Array.from(area, (i) => adj[i]);
    for (const i of area) adj[i] = 0;
    const near: number[] = [];
    for (let i = 0; i < adj.length; i++)
      if (adj[i]) {
        cells.push(offset + i);
        near.push(adj[i]);
      }
    const capacity = capacityTable(attack, quota);
    return {
      cells,
      watchCells: cells.slice(0, k),
      filter(b) {
        let placed = 0,
          free = 0,
          closed = 0;
        for (let i = 0; i < k; i++) {
          const m = b[cells[i]];
          if (m === 3) free |= 1 << i;
          else if (m === 1) {
            if (closed & (1 << i)) return false;
            placed |= 1 << i;
            closed |= attack[i];
          } else if (!m) return false;
        }
        free &= ~closed;
        const needed = quota - (size[placed & 65535] + size[placed >>> 16]);
        const spare = capacity(free) - needed;
        if (needed < 0 || spare < 0) return false;
        for (let i = 0; i < k; i++) {
          const flag = 1 << i;
          if (placed & flag) continue;
          if (!needed || !(free & flag) || (spare < 3 && capacity(free & ~attack[i]) < needed - 1))
            b[cells[i]] = 2;
          else if (!spare && capacity(free ^ flag) < needed) b[cells[i]] = 1;
        }
        // Neighbors outside the room only lose candidates. A change to
        // one of them never invalidates a deduction about this room.
        if (placed || spare < 4) {
          for (let j = 0; j < near.length; j++) {
            const mask = near[j];
            if (
              placed & mask ||
              (needed &&
                spare < size[mask & free & 65535] + size[(mask & free) >>> 16] &&
                capacity(free & ~mask) < needed)
            )
              if (!(b[cells[j + k]] &= 2)) return false;
          }
        }
        return true;
      },
    };
  };
}
