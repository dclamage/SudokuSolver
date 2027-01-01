import { digit, low, size, type Board, type Rule } from "./rules.js";

// Each bit is a partial sum. Reaching the target resets to zero. On a
// loop the start may be partway through a segment, but the final partial
// sum must be the very same one. Joining all starts before checking the
// end would allow a path to switch between two incompatible rotations.
export function sumLine(cells: number[], target: number, loop: boolean, zero = false): Rule {
  const length = cells.length;
  if (target <= 0 || target > 16 * length) return { cells, filter: () => false };
  const offset = Number(zero);
  if (target > 31) return wideLine(cells, target, loop, offset);
  const states = new Uint32Array(length + 1);
  const support = new Uint16Array(length);
  const full = 2 ** target - 1;
  return {
    cells,
    filter(b) {
      const single = zero && allowsZero(b, cells);
      support.fill(0);
      starts: for (let start = 0; start < (loop && !single ? target : 1); start++) {
        let state = (states[0] = 1 << start);
        for (let i = 0; i < length; i++) {
          let next = 0;
          for (let m = b[cells[i]]; m; m &= m - 1) next |= state << (digit(low(m)) - offset);
          // A bit shifted past position 31 has already exceeded the target.
          state = single ? next & (full | (1 << target)) : (next & full) | ((next >>> target) & 1);
          if (!state) continue starts;
          states[i + 1] = state;
        }
        state &= single ? 1 << target : states[0];
        if (!state) continue;
        let complete = true;
        for (let i = length - 1; i >= 0; i--) {
          const after = single ? state : state | ((state & 1) << target);
          const mask = b[cells[i]];
          let before = 0;
          for (let m = mask; m; m &= m - 1) {
            const d = low(m);
            const prev = states[i] & (after >>> (digit(d) - offset));
            if (prev) support[i] |= d;
            before |= prev;
          }
          if (support[i] !== mask) complete = false;
          state = before;
        }
        if (complete) return true;
      }
      if (!support[0]) return false;
      for (let i = 0; i < length; i++) b[cells[i]] = support[i];
      return true;
    },
  };
}

// When all cells allow zero, a path of just zeros would return to its
// starting state without completing any segment. A single segment is
// sufficient to prove support here. Keep the segment containing the
// tested digit and replace all other segments with zeros.
function allowsZero(b: Board, cells: number[]) {
  for (let i = 0; i < cells.length; i++) if (!(b[cells[i]] & 1)) return false;
  return true;
}

// Above one word, start at actual boundaries instead. There are at most
// as many boundaries as cells, irrespective of a setter's custom target.
function wideLine(cells: number[], target: number, loop: boolean, offset: number): Rule {
  const length = cells.length;
  const states = new Uint8Array((length + 1) * (target + offset));
  const support = new Uint16Array(length);
  return {
    cells,
    filter(b) {
      const single = !!offset && allowsZero(b, cells);
      const width = single ? target + 1 : target;
      support.fill(0);
      starts: for (let start = 0; start < (loop && !single ? length : 1); start++) {
        states.fill(0);
        states[0] = 1;
        for (let i = 0; i < length; i++) {
          const base = i * width;
          const mask = b[cells[(start + i) % length]];
          let any = false;
          for (let s = 0; s < width; s++)
            if (states[base + s]) {
              for (let m = mask; m; m &= m - 1) {
                const v = s + digit(low(m)) - offset;
                if (v > target) break;
                states[base + width + (v === width ? 0 : v)] = 1;
                any = true;
              }
            }
          if (!any) continue starts;
        }
        const end = length * width;
        const accept = single ? end + target : end;
        if (!states[accept]) continue;
        states.fill(0, end);
        states[accept] = 1;
        let complete = true;
        for (let i = length - 1; i >= 0; i--) {
          const pos = (start + i) % length;
          const base = i * width;
          const mask = b[cells[pos]];
          for (let s = 0; s < width; s++)
            if (states[base + s]) {
              states[base + s] = 0;
              for (let m = mask; m; m &= m - 1) {
                const d = low(m),
                  v = s + digit(d) - offset;
                if (v > target) break;
                if (states[base + width + (v === width ? 0 : v)]) {
                  states[base + s] = 1;
                  support[pos] |= d;
                }
              }
            }
          if (support[pos] !== mask) complete = false;
        }
        if (complete) return true;
      }
      if (!support[0]) return false;
      for (let i = 0; i < length; i++) b[cells[i]] = support[i];
      return true;
    },
  };
}

// Order can only remove options from a partition into distinct sets.
// Cache the unordered options for a given alphabet and target, then use
// the regular path filter to enforce the actual order.
const partitions = new Map<number, number[][]>();
function splitSets(n: number, target: number) {
  const key = n * 64 + target;
  const cached = partitions.get(key);
  if (cached) return cached;
  const groups: number[][] = Array.from({ length: n + 1 }, () => []);
  const possible = new Uint8Array(1 << n),
    totals = new Uint8Array(1 << n);
  possible[0] = 1;
  for (let mask = 1; mask < possible.length; mask++) {
    const first = low(mask);
    totals[mask] = totals[mask ^ first] + digit(first);
    if (totals[mask] % target) continue;
    // Choose the segment containing the smallest digit. The remaining
    // digits form a strictly smaller mask, already tested above.
    for (let part = mask; part; part = (part - 1) & mask)
      if (part & first && totals[part] === target && possible[mask ^ part]) {
        possible[mask] = 1;
        groups[size[mask]].push(mask);
        break;
      }
  }
  partitions.set(key, groups);
  return groups;
}

export function sumLineHouse(n: number, cells: number[], house: number[], target: number): Rule {
  const count = cells.length;
  const all = cells.concat(house.filter((i) => !cells.includes(i)));
  const sets = target > 0 && target <= (n * (n + 1)) / 2 ? splitSets(n, target)[count] : [];
  return {
    cells: all,
    filter(b) {
      let inside = 0,
        outside = 0;
      sets: for (let j = 0; j < sets.length; j++) {
        const set = sets[j];
        for (let i = 0; i < n; i++) if (!(b[all[i]] & (i < count ? set : ~set))) continue sets;
        inside |= set;
        outside |= ~set;
      }
      if (!inside) return false;
      for (let i = 0; i < n; i++) b[all[i]] &= i < count ? inside : outside;
      return true;
    },
  };
}
