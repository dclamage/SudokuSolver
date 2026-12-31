import type { Engine } from "./engine.js";
import type { Puzzle } from "./model.js";
import { runLayout } from "./one-up.js";

// Above a threshold k, every run of length L needs exactly max(0, L-k)
// cells. A high digit uses one slot in both runs at its crossing. Find
// a feasible placement of the high cells, ignoring their precise digits.
// Run only on a private search engine for this complete set of walls.
export function prepareWallDigits(p: Puzzle, engine: Engine) {
  if (!p.oneUp?.walls.length) return;
  const { across, down } = runLayout(p.n, p.oneUp.walls);
  pruneRunDigits(engine, p.n, across, down);
}

export function pruneRunDigits(engine: Engine, n: number, across: number[][], down: number[][]) {
  const b = engine.root;
  if (!engine.propagate(b)) return;
  const runs = across.concat(down);
  const split = across.length;
  const row = new Uint16Array(b.length);
  const col = new Uint16Array(row.length);
  const high = new Uint8Array(row.length);
  const need = new Int16Array(runs.length);
  const seen = new Uint32Array(runs.length);
  const choices = runs.map((): number[] => []);
  for (let r = 0; r < runs.length; r++) {
    const ids = r < split ? row : col;
    for (const i of runs[r]) ids[i] = r;
  }

  // Unselected crossings point across → down. Selected ones point back.
  // Flip an alternating path from a row needing a slot to a free column.
  let stamp = 0;
  function augment(r: number): boolean {
    if (seen[r] === stamp) return false;
    seen[r] = stamp;
    if (r >= split && need[r]) {
      need[r]--;
      return true;
    }
    for (const i of choices[r]) {
      if (augment(high[i] ? row[i] : col[i])) {
        high[i] ^= 1;
        return true;
      }
    }
    return false;
  }

  // Any two placements with the same quotas differ by alternating
  // cycles. A crossing with no return path is fixed in every placement.
  function reaches(r: number, target: number): boolean {
    if (r === target) return true;
    if (seen[r] === stamp) return false;
    seen[r] = stamp;
    for (const i of choices[r]) if (reaches(high[i] ? row[i] : col[i], target)) return true;
    return false;
  }

  let changed = false;
  function place(k: number) {
    const low = (1 << k) - 1;
    high.fill(0);
    for (let r = 0; r < runs.length; r++) {
      choices[r].length = 0;
      need[r] = Math.max(0, runs[r].length - k);
    }
    for (let i = 0; i < row.length; i++) {
      if (!(b[i] & low)) {
        need[row[i]]--;
        need[col[i]]--;
      } else if (b[i] > low) {
        choices[row[i]].push(i);
        choices[col[i]].push(i);
      }
    }
    for (let r = 0; r < runs.length; r++) if (need[r] < 0 || need[r] > choices[r].length) return false;
    for (let r = 0; r < split; r++) {
      for (let j = 0; j < need[r]; j++) {
        stamp++;
        if (!augment(r)) return false;
      }
    }
    for (let r = 0; r < split; r++) {
      for (const i of choices[r]) {
        stamp++;
        if (!reaches(high[i] ? row[i] : col[i], high[i] ? col[i] : row[i])) {
          b[i] &= high[i] ? ~low : low;
          changed = true;
        }
      }
    }
    return true;
  }

  // Each pass is optional pruning. The ordinary solver still checks
  // the actual digits, including after the last budgeted pass.
  for (let pass = 0; pass < 3; pass++) {
    changed = false;
    for (let k = n - 1; k > 0; k--) {
      if (!place(k)) {
        // An empty domain makes the usual run check reject this draft.
        b[0] = 0;
        return;
      }
    }
    if (!changed || !engine.propagate(b)) return;
  }
}
