import type { Edge } from "./chaos.js";
import type { MarkerOption } from "./marker-budget.js";
import { bit, digit, low } from "./rules.js";

export interface DesignRow {
  answer: number[];
  allowed: Uint16Array;
  minimum: number;
  maximum: number;
}

// Given a full board, the remaining choices share only the quota. The
// attainable costs form an interval because a marker costs exactly one
// and a confirmed blank costs zero, even for an ambiguous pair.
export function rowFor(answer: number[], open: Edge[], options: MarkerOption[][]): DesignRow | undefined {
  let minimum = 0,
    maximum = 0;
  const allowed = new Uint16Array(open.length);
  for (let i = 0; i < open.length; i++) {
    const [a, b] = open[i],
      x = answer[a],
      y = bit(answer[b]),
      choices = options[i];
    let mask = 0;
    for (let k = 0; k < choices.length; k++) if (choices[k].masks[x] & y) mask |= 1 << k;
    if (!mask) return;
    allowed[i] = mask;
    if (!(mask & 1)) minimum++;
    if (mask & ~1) maximum++;
  }
  return { answer, allowed, minimum, maximum };
}

export function restrictRow(row: DesignRow, min: number, max: number) {
  if (row.minimum > max || row.maximum < min) return false;
  const { allowed } = row;
  if (row.minimum === max || row.maximum === min) {
    const keep = row.minimum === max ? 1 : ~1;
    for (let i = 0; i < allowed.length; i++) if (allowed[i] & 1 && allowed[i] & ~1) allowed[i] &= keep;
  }
  return true;
}

// Choose blank first unless all remaining marker opportunities are needed.
export function pickDesign(row: DesignRow, min: number) {
  const result = new Uint8Array(row.allowed.length);
  let remaining = 0;
  for (const mask of row.allowed) if (mask & ~1) remaining++;
  for (let i = 0; i < row.allowed.length; i++) {
    const eligible = row.allowed[i];
    if (eligible & ~1) remaining--;
    if (!(eligible & 1) || (remaining < min && eligible & ~1)) {
      result[i] = digit(low(eligible & ~1)) - 1;
      min--;
    }
  }
  return result;
}

// Count the union of designs, not the sum of designs per answer. A prefix
// carries all compatible row indices. Suffix cost bounds keep every live
// prefix extendable, so at most (limit + 1) leaves need to be visited.
export function countDesigns(rows: DesignRow[], min: number, max: number, limit = 512) {
  const n = rows.length;
  if (!n) return 0;
  const edges = rows[0].allowed.length;
  const stride = (edges + 1) * n;
  const memory = new Uint16Array(stride * 3);
  const alive = memory.subarray(0, stride),
    lo = memory.subarray(stride, stride * 2),
    hi = memory.subarray(stride * 2);
  for (let k = 0; k < n; k++) {
    alive[k] = k;
    const allowed = rows[k].allowed;
    for (let i = edges - 1; i >= 0; i--) {
      const j = i * n + k;
      lo[j] = lo[j + n] + Number(!(allowed[i] & 1));
      hi[j] = hi[j + n] + Number(!!(allowed[i] & ~1));
    }
  }
  let count = 0;
  function next(index: number, active: number, used: number) {
    if (index === edges) {
      count++;
      return;
    }
    let choices = 0;
    const offset = index * n;
    for (let k = 0; k < active; k++) choices |= rows[alive[offset + k]].allowed[index];
    for (let m = choices; m && count <= limit; m &= m - 1) {
      const mark = low(m);
      const total = used + Number(mark !== 1);
      let remaining = 0;
      for (let k = 0; k < active; k++) {
        const row = alive[offset + k],
          j = offset + n + row;
        if (rows[row].allowed[index] & mark && total + lo[j] <= max && total + hi[j] >= min)
          alive[offset + n + remaining++] = row;
      }
      if (remaining) next(index + 1, remaining, total);
    }
  }
  next(0, n, 0);
  return count;
}
