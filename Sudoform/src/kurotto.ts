import { rectangularNeighbors } from "./connected.js";
import type { Rule } from "./rules.js";

// A blank circle fixes only its own square. Counts start at zero.
export const blankCircle = 4,
  circleBase = 5;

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
