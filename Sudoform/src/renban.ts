import { digit, low, size, type Board, type Rule } from "./rules.js";

const tables = new Map<number, ReturnType<typeof build>>();

// One bit per possible run, ordered by starting digit. A cell contributes
// a single table lookup and AND. No permutations or matching on the hot path.
function build(n: number, length: number) {
  const count = n - length + 1;
  const hit = new Uint16Array(1 << n),
    any = new Uint16Array(1 << count),
    must = any.slice();
  for (let j = 0; j < count; j++) {
    const run = ((1 << length) - 1) << j;
    for (let m = run; m; m &= m - 1) hit[low(m)] |= 1 << j;
  }
  for (let m = 1; m < hit.length; m++) hit[m] = hit[low(m)] | hit[m & (m - 1)];
  must[0] = (1 << n) - 1;
  for (let m = 1; m < any.length; m++) {
    const run = ((1 << length) - 1) << (digit(low(m)) - 1),
      rest = m & (m - 1);
    any[m] = any[rest] | run;
    must[m] = must[rest] & run;
  }
  return { hit, any, must };
}

export function renban(
  n: number,
  cells: number[],
  forceSingles = false,
  lock?: (board: Board, required: number) => boolean,
): Rule {
  if (cells.length > n || !cells.length) return { cells, filter: () => false };
  const key = (n << 5) | cells.length;
  if (!tables.has(key)) tables.set(key, build(n, cells.length));
  const { hit, any, must } = tables.get(key)!;
  const full = (1 << n) - 1;
  return {
    cells,
    filter(b) {
      let once = 0,
        twice = 0,
        runs = any.length - 1;
      for (let j = 0; j < cells.length; j++) {
        const m = b[cells[j]];
        runs &= hit[m];
        twice |= once & m;
        once |= m;
      }
      // A run needing any digit absent from the whole line cannot work.
      runs &= ~hit[full ^ once];
      if (!runs) return false;
      const keep = any[runs],
        unique = forceSingles ? must[runs] & ~twice : 0;
      for (let j = 0; j < cells.length; j++) {
        const i = cells[j],
          only = b[i] & unique;
        if (size[only] > 1 || !(b[i] = only || b[i] & keep)) return false;
      }
      // A run can become mandatory even if none of this digit's positions
      // changed. Recheck every required digit that had multiple homes.
      const shared = must[runs] & twice;
      return !shared || !lock || lock(b, shared);
    },
  };
}
