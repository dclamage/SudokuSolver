import { quota } from "./field-rules.js";
import type { Rule } from "./rules.js";

// 0, 1, 2 represent no clue, mine and clear. A printed zero is a clue.
export const mineBase = 4;

export function mineRing(n: number, i: number) {
  const ring: number[] = [];
  for (let y = -1; y <= 1; y++)
    for (let x = -1; x <= 1; x++) {
      const j = i + y * n + x;
      if ((x || y) && (i % n) + x >= 0 && (i % n) + x < n && j >= 0 && j < n * n) ring.push(j);
    }
  return ring;
}

export function mineCount(ring: number[], sample: ArrayLike<number>, offset: number) {
  let count = 0;
  for (let j = 0; j < ring.length; j++) if (sample[ring[j] + offset] === 1) count++;
  return count;
}

export function clueSafeCells(n: number, clues: number[], sample: ArrayLike<number>, offset: number) {
  return clues.map((v, i) =>
    v || sample[i + offset] !== 2 ? v : mineBase + mineCount(mineRing(n, i), sample, offset),
  );
}

export function clueMineSketch(n: number, clues: number[], total?: number) {
  const count = clues.filter((v) => v === 1).length;
  if (total !== undefined && count !== total)
    throw Error(`Marked ${count} of ${total} mines. Match the total or clear it first.`);
  return clues.map((v, i) => {
    if (v === 1) return 0;
    const value = mineBase + mineCount(mineRing(n, i), clues, 0);
    if (v >= mineBase && v !== value)
      throw Error(`The count at r${Math.floor(i / n) + 1}c${(i % n) + 1} disagrees with the marked mines.`);
    return v || value;
  });
}

// Subtract overlapping clues. A mine exclusive to the first contributes
// +1, one exclusive to the second contributes -1. Complement the second
// group so a single exact quota bounds both sides.
export function mineRules(n: number, clues: number[], offset: number) {
  const rules: Rule[] = [];
  const rings: { cells: number[]; count: number }[] = [];
  for (let i = 0; i < clues.length; i++)
    if (clues[i] >= mineBase) {
      const around = mineRing(n, i);
      const count = clues[i] - mineBase - mineCount(around, clues, 0);
      const cells = around.filter((j) => !clues[j]).map((j) => j + offset);
      // Include the center as a watcher even for a clue with no free cells.
      rules.push({ cells: [i + offset, ...cells], filter: (b) => quota(b, cells, count) });
      for (const other of rings) {
        if (!cells.some((j) => other.cells.includes(j))) continue;
        const left = cells.filter((j) => !other.cells.includes(j));
        const right = other.cells.filter((j) => !cells.includes(j));
        const split = left.length,
          set = left.concat(right),
          target = count - other.count + right.length;
        if (!set.length && target === 0) continue;
        rules.push({
          cells: set.length ? set : [i + offset],
          filter(b) {
            let need = target,
              free = 0;
            for (let k = 0; k < set.length; k++) {
              const m = b[set[k]];
              if (m === 3) free++;
              else if (m === (k < split ? 1 : 2)) need--;
            }
            if (need < 0 || need > free) return false;
            if (!need || need === free)
              for (let k = 0; k < set.length; k++)
                if (b[set[k]] === 3) b[set[k]] = k < split === !!need ? 1 : 2;
            return true;
          },
        });
      }
      rings.push({ cells, count });
    }
  return rules;
}
