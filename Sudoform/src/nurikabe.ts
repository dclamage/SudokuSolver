import { rectangularNeighbors } from "./connected.js";
import type { Rule } from "./rules.js";

// An island consists of one numbered light cell and exactly enough
// additional light cells to reach its size. Other light marks are
// members with no owner yet. Regions are determined by the shading.
export function nurikabeRule(n: number, clues: number[], offset = 0, emptySea = false): Rule {
  const length = n * n,
    cells = Array.from({ length }, (_, i) => i + offset);
  const neighbors = rectangularNeighbors(n);
  const around = cells.map((_, i) => neighbors(i).filter((j) => j >= 0 && j < length));
  const seeds = cells.map((_, i) => i).filter((i) => clues[i] > 3);
  const total = seeds.reduce((s, i) => s + clues[i] - 3, 0);
  const capacity = length - Number(!emptySea);
  const largest = seeds.reduce((s, i) => Math.max(s, clues[i] - 3), 0);
  const group = new Uint16Array(length),
    sizes = new Uint16Array(length + 1),
    targets = new Uint16Array(length + 1);
  const exit = new Int16Array(length + 1),
    exits = new Uint16Array(length + 1),
    reserved = new Uint16Array(length),
    adjacent = new Uint16Array(4);
  const members = new Uint16Array(length),
    begin = new Uint16Array(length + 1);
  const queue = new Uint16Array(length),
    distance = new Uint16Array(length);
  const reached = new Uint16Array(length);
  const choice: [number, number] = [0, 0];
  return {
    cells,
    // Branch at the narrowest island frontier. Prefer a cell touching
    // more fixed neighbors, then try growing land before closing the exit.
    prefer(b, covered) {
      let best = -1,
        high = -1;
      for (let i = 0; i < length; i++) {
        if (b[offset + i] !== 3) continue;
        const list = around[i];
        let rank = 0,
          score = 0;
        for (let k = 0; k < list.length; k++) {
          const j = list[k],
            id = group[j];
          if (b[offset + j] === 1) score += 5;
          else if (id) {
            score += 4;
            rank = Math.max(rank, 12 - exits[id]);
          }
        }
        score += rank * 24;
        if (score > high) {
          high = score;
          best = offset + i;
        }
      }
      if (best < 0) return;
      choice[0] = best;
      choice[1] = covered?.[best] === 2 ? 1 : 2;
      return choice;
    },
    filter(b) {
      if (!seeds.length || total > capacity) return false;
      let missing = total,
        free = 0;
      for (let i = 0; i < length; i++) {
        const m = b[offset + i];
        if (m === 2) missing--;
        else if (m === 3) free++;
        if (clues[i] > 3 && m !== 2) return false;
      }
      if (missing < 0 || missing > free) return false;
      if (!missing || missing === free)
        for (let i = offset; i < offset + length; i++) if (b[i] === 3) b[i] = missing ? 2 : 1;

      // Label confirmed components once. The contiguous slices of members
      // are also the starting frontiers for the capacity checks below.
      group.fill(0);
      reserved.fill(0);
      let count = 0,
        end = 0;
      for (let i = 0; i < length; i++) {
        if (b[offset + i] !== 2 || group[i]) continue;
        const id = ++count;
        let target = 0;
        begin[id] = end;
        members[end++] = i;
        group[i] = id;
        for (let head = begin[id]; head < end; head++) {
          const j = members[head],
            list = around[j];
          if (clues[j] > 3) {
            if (target) return false;
            target = clues[j] - 3;
          }
          for (let k = 0; k < list.length; k++) {
            const other = list[k];
            if (!group[other] && b[offset + other] === 2) {
              group[other] = id;
              members[end++] = other;
            }
          }
        }
        sizes[id] = end - begin[id];
        targets[id] = target;
        if (target ? sizes[id] > target : sizes[id] >= largest) return false;
        exit[id] = -1;
        exits[id] = 0;
      }

      // A new square would merge all touching pieces, even if it meets
      // the same piece on two sides. Reject overfills and double clues.
      for (let i = 0; i < length; i++) {
        if (b[offset + i] !== 3) continue;
        const list = around[i];
        let used = 0,
          size = 1,
          target = 0;
        for (let k = 0; k < list.length; k++) {
          const id = group[list[k]];
          if (!id) continue;
          let j = 0;
          while (j < used && adjacent[j] !== id) j++;
          if (j < used) continue;
          adjacent[used++] = id;
          size += sizes[id];
          if (targets[id]) {
            if (target) {
              target = -1;
              break;
            }
            target = targets[id];
          }
        }
        if (target ? size > target : size >= largest) b[offset + i] = 1;
        else
          for (let k = 0; k < used; k++) {
            const id = adjacent[k];
            // A light cell here would join this numbered island. No
            // other seed can use it, even as an intermediate step.
            if (targets[id]) reserved[i] = id;
            exits[id]++;
            exit[id] = exit[id] === -1 ? i : -2;
          }
      }
      for (let id = 1; id <= count; id++) {
        if (targets[id] === sizes[id]) continue;
        if (exit[id] === -1) return false;
        if (exit[id] >= 0) b[offset + exit[id]] = 2;
      }

      // Every possible island member lies within the remaining growth
      // distance of some seed. If only enough squares remain for one
      // island, they are all required. Distances deliberately overestimate
      // reachability when several disconnected pieces are in the way.
      reached.fill(0);
      for (let k = 0; k < seeds.length; k++) {
        const id = group[seeds[k]];
        const radius = targets[id] - sizes[id];
        let tail = sizes[id];
        for (let j = 0; j < tail; j++) {
          const i = members[begin[id] + j];
          queue[j] = i;
          distance[i] = 0;
          reached[i] = id;
        }
        for (let head = 0; head < tail; head++) {
          const i = queue[head];
          if (distance[i] >= radius) break;
          const list = around[i];
          for (let j = 0; j < list.length; j++) {
            const t = list[j];
            if (
              reached[t] === id ||
              b[offset + t] === 1 ||
              targets[group[t]] ||
              (reserved[t] && reserved[t] !== id)
            )
              continue;
            queue[tail++] = t;
            reached[t] = id;
            distance[t] = distance[i] + 1;
          }
        }
        if (tail < targets[id]) return false;
        if (tail === targets[id]) for (let j = sizes[id]; j < tail; j++) b[offset + queue[j]] = 2;
      }
      for (let i = 0; i < length; i++) if (!reached[i] && !(b[offset + i] &= 1)) return false;
      return true;
    },
  };
}
