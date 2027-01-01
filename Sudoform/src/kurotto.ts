import { rectangularNeighbors } from "./connected.js";
import type { Rule } from "./rules.js";

// A blank circle fixes only its own square. Counts start at zero.
export const blankCircle = 4,
  circleBase = 5;

// Model the circle as a virtual root. A shape specifies the dark cells
// counted by the circle and their light border. Cells outside that border
// have no restriction. Fall back to the linear filter if the complete
// catalog does not fit in four 32-bit words.
function smallCircle(cells: number[], adjacent: number[][], target: number): Rule | undefined {
  if (target < 1 || target > 6) return;
  const limit = 128,
    words = limit / 32;
  const status = new Uint8Array(cells.length);
  const frontier = new Uint16Array(cells.length);
  const dark = new Uint32Array(words * cells.length),
    light = new Uint32Array(words * cells.length);
  let count = 0,
    visits = 0;
  // Earlier siblings stay on the border so a shape has one growth order.
  // Return the expanded frontier length for the caller to unwind.
  function grow(cell: number, size: number, start: number, end: number): number {
    if (count === limit || ++visits > limit * 8) return -1;
    const list = adjacent[cell];
    for (let k = 0; k < list.length; k++) {
      const i = list[k];
      if (status[i]) continue;
      status[i] = 2;
      frontier[end++] = i;
    }
    if (size === target) {
      const word = count >>> 5,
        bit = 1 << (count & 31);
      for (let k = 0; k < end; k++) {
        const i = frontier[k],
          bits = status[i] === 1 ? dark : light;
        bits[words * i + word] |= bit;
      }
      count++;
      return end;
    }
    for (let k = start; k < end; k++) {
      const i = frontier[k];
      status[i] = 1;
      const next = grow(i, size + 1, k + 1, end);
      if (next < 0) return -1;
      for (let j = end; j < next; j++) status[frontier[j]] = 0;
      status[i] = 2;
    }
    return end;
  }
  status[0] = 1;
  if (grow(0, 0, 0, 0) < 0) return;
  const live = new Uint32Array(Math.ceil(count / 32));
  return {
    cells,
    filter(b) {
      if (!(b[cells[0]] &= 2) || !count) return false;
      live.fill(0xffffffff);
      live[live.length - 1] >>>= -count & 31;
      for (let i = 1; i < cells.length; i++) {
        const v = b[cells[i]];
        if (v === 3) continue;
        const conflict = v === 1 ? light : dark;
        for (let j = 0; j < live.length; j++) live[j] &= ~conflict[words * i + j];
      }
      let any = 0;
      for (let j = 0; j < live.length; j++) any |= live[j];
      if (!any) return false;
      for (let i = 1; i < cells.length; i++) {
        if (b[cells[i]] !== 3) continue;
        let mask = 0;
        for (let j = 0; j < live.length && mask !== 3; j++) {
          const index = words * i + j;
          if (live[j] & ~light[index]) mask |= 1;
          if (live[j] & ~dark[index]) mask |= 2;
        }
        b[cells[i]] = mask;
      }
      return true;
    },
  };
}

export function kurottoRule(n: number, clues: number[], center: number, offset = 0): Rule {
  const target = clues[center] - circleBase;
  const neighbors = rectangularNeighbors(n);
  // Treat the white circle as a virtual root. Flooding from all of its
  // sides together counts even a wrapping component just once. No legal
  // component can reach beyond target steps from the center. Keep one
  // more ring to detect overflows and close the final frontier.
  const sites = [center],
    index = new Map([[center, 0]]),
    distance = [0];
  const adjacent: number[][] = [];
  for (let j = 0; j < sites.length; j++) {
    const list: number[] = [];
    if (distance[j] <= target)
      for (const i of neighbors(sites[j])) {
        if (i < 0 || i >= n * n || clues[i] > 1) continue;
        if (!index.has(i)) {
          index.set(i, sites.length);
          sites.push(i);
          distance.push(distance[j] + 1);
        }
        list.push(index.get(i)!);
      }
    adjacent.push(list);
  }
  const cells = sites.map((i) => offset + i);
  const table = smallCircle(cells, adjacent, target);
  if (table) return table;
  const queue = new Uint16Array(sites.length),
    frontier = new Uint16Array(sites.length);
  const seen = new Uint16Array(sites.length);
  return {
    cells,
    filter(b) {
      if (!(b[cells[0]] &= 2) || sites.length <= target) return false;
      seen.fill(0);
      queue[0] = 0;
      let fixed = 0,
        free = 0;
      for (let j = 0; j <= fixed; j++) {
        const list = adjacent[queue[j]];
        for (let k = 0; k < list.length; k++) {
          const i = list[k];
          if (seen[i]) continue;
          const value = b[cells[i]];
          if (value === 1) {
            if (++fixed > target) return false;
            seen[i] = 1;
            queue[fixed] = i;
          } else if (value === 3) {
            frontier[free++] = i;
            seen[i] = 2;
          }
        }
      }
      if (fixed === target) {
        for (let k = 0; k < free; k++) b[cells[frontier[k]]] = 2;
        return true;
      }
      // Taking one frontier cell may absorb several detached black pieces.
      // Test only that new cell and the fixed pieces it joins. Stamps keep
      // each probe local and permit the queue to reuse its unused tail.
      let exits = 0,
        last = 0;
      for (let k = 0; k < free; k++) {
        const start = frontier[k],
          stamp = k + 3;
        let tail = fixed + 1;
        queue[tail] = start;
        for (let j = tail; j <= tail && tail <= target; j++) {
          const list = adjacent[queue[j]];
          for (let t = 0; t < list.length; t++) {
            const i = list[t];
            if (seen[i] === 1 || seen[i] === stamp || b[cells[i]] !== 1) continue;
            seen[i] = stamp;
            queue[++tail] = i;
          }
        }
        if (tail > target) b[cells[start]] = 2;
        else {
          last = start;
          exits++;
        }
      }
      if (!exits) return false;
      if (exits === 1) b[cells[last]] = 1;
      // The upper bound can stop immediately after finding one more
      // available cell than required. Equality makes all reachable cells dark.
      let possible = fixed;
      for (let k = 0; k < free; k++) {
        const i = frontier[k];
        if (b[cells[i]] === 2) continue;
        if (++possible > target) return true;
        queue[possible] = i;
        seen[i] = 1;
      }
      for (let j = fixed + 1; j <= possible; j++) {
        const list = adjacent[queue[j]];
        for (let k = 0; k < list.length; k++) {
          const i = list[k];
          if (seen[i] === 1 || !(b[cells[i]] & 1)) continue;
          if (++possible > target) return true;
          queue[possible] = i;
          seen[i] = 1;
        }
      }
      if (possible < target) return false;
      for (let j = fixed + 1; j <= possible; j++) b[cells[queue[j]]] = 1;
      return true;
    },
  };
}

// If two circles show a < b, at most a of the larger circle's counted
// cells can also touch the smaller one through a dark path. The other
// b-a cells must be reachable without entering even its open frontier.
export function kurottoOverlap(n: number, clues: number[], offset = 0): Rule {
  const length = n * n,
    cells = Array.from({ length }, (_, i) => offset + i);
  const neighbors = rectangularNeighbors(n);
  const around = cells.map((_, i) => neighbors(i).filter((j) => j >= 0 && j < length));
  const roots = cells
    .map((_, i) => i)
    .filter((i) => clues[i] > circleBase)
    .sort((a, b) => clues[a] - clues[b]);
  const larger = roots.map((i) =>
    roots.filter(
      (j) =>
        clues[j] > clues[i] &&
        Math.abs((i % n) - (j % n)) + Math.abs(Math.floor(i / n) - Math.floor(j / n)) <=
          clues[i] - circleBase + 2,
    ),
  );
  const queue = new Uint16Array(length),
    frontier = new Uint16Array(length);
  const shared = new Uint16Array(length),
    visited = new Uint32Array(length);
  const shadingWeight = new Float64Array(offset + length);

  return {
    cells,
    shadingWeight,
    filter(b) {
      shared.fill(0);
      visited.fill(0);
      shadingWeight.fill(0);
      let pass = 0;
      for (let r = 0; r < roots.length; r++) {
        const center = roots[r],
          stamp = center + 1;
        let tail = 1,
          free = 0;
        queue[0] = center;
        for (let j = 0; j < tail; j++) {
          const list = around[queue[j]];
          for (let k = 0; k < list.length; k++) {
            const t = list[k];
            if (shared[t] === stamp || b[offset + t] === 2) continue;
            shared[t] = stamp;
            if (b[offset + t] === 1) queue[tail++] = t;
            else frontier[free++] = t;
          }
        }
        if (!free) continue;
        // Give each unfinished circle the same total weight. A cell on
        // several narrow frontiers is a productive place to branch.
        const weight = 16 / free;
        for (let j = 0; j < free; j++) shadingWeight[offset + frontier[j]] += weight;

        const others = larger[r];
        for (let k = 0; k < others.length; k++) {
          const other = others[k],
            list = around[other];
          let count = 0,
            overlap = false;
          for (let j = 0; j < list.length; j++) {
            const t = list[j];
            if (b[offset + t] === 2) continue;
            if (shared[t] === stamp) overlap = true;
            else queue[count++] = t;
          }
          if (!overlap) continue;
          if (!count) return false;
          if (count === 1) b[offset + queue[0]] = 1;
          const need = clues[other] - clues[center];
          if (count > need) continue;
          // This flood is only an upper bound. Stop once the extra
          // group has room to spare, and reuse the queue on the next pair.
          pass++;
          for (let j = 0; j < count; j++) visited[queue[j]] = pass;
          for (let j = 0; j < count && count <= need; j++) {
            const near = around[queue[j]];
            for (let t = 0; t < near.length; t++) {
              const i = near[t];
              if (visited[i] === pass || shared[i] === stamp || b[offset + i] === 2) continue;
              queue[count++] = i;
              visited[i] = pass;
            }
          }
          if (count < need) return false;
          if (count === need) for (let j = 0; j < count; j++) b[offset + queue[j]] = 1;
        }
      }
      return true;
    },
  };
}
