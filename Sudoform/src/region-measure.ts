import { bit, digit, low, type Rule } from "./rules.js";

// A clue can include its origin or start counting one cell later.
// Conversion also accounts for puzzles whose first displayed digit is 0.
function internal(mask: number, shift: number) {
  return shift < 0 ? mask >>> -shift : mask << shift;
}
function measured(control: number, path: number[], area: number, shift: number, enclosed: boolean) {
  if (
    !Number.isInteger(control) ||
    control < 0 ||
    path.includes(control) ||
    path.some((i) => !Number.isInteger(i) || i < 0) ||
    !Number.isInteger(area) ||
    !path.length ||
    new Set(path).size !== path.length ||
    area < 2 ||
    area > 16 ||
    !Number.isInteger(shift) ||
    Math.abs(shift) > 1
  )
    throw Error("Choose a region measurement without repeated positions.");
  return {
    cells: [control, ...path],
    limit: ((1 << area) - 1) & (enclosed ? ~1 : -1),
    support: new Uint16Array(path.length),
  };
}

// Count in the region of the first selected cell, even when the digit
// that supplies the total is in a different part of the grid.
export function regionCount(
  control: number,
  path: number[],
  area: number,
  shift = 0,
  enclosed = false,
): Rule {
  const { cells, limit, support } = measured(control, path, area, shift, enclosed);
  const start = path[0];
  return {
    cells,
    filter(b) {
      const totals = internal(b[control], shift) & limit;
      if (!totals) return false;
      let allowed = 0;
      support.fill(0);
      for (let m = b[start]; m; m &= m - 1) {
        const label = low(m);
        let fixed = 1,
          possible = 1;
        for (let i = 1; i < path.length; i++) {
          const mask = b[path[i]];
          if (mask & label) possible++;
          if (mask === label) fixed++;
        }
        if (fixed > area) continue;
        const hits = totals & ((1 << Math.min(possible, area)) - bit(fixed));
        if (!hits) continue;
        allowed |= hits;
        support[0] |= label;
        const canAdd = !!(hits & ~bit(fixed));
        const canSkip = possible > area || !!(hits & ~bit(possible));
        for (let i = 1; i < path.length; i++) {
          const d = b[path[i]];
          support[i] |= d === label || !(d & label) ? d : (canAdd ? label : 0) | (canSkip ? d & ~label : 0);
        }
      }
      if (!(b[control] &= internal(allowed, -shift))) return false;
      for (let i = 0; i < path.length; i++) if (!(b[path[i]] &= support[i])) return false;
      return true;
    },
  };
}

function sums(left: number, right: number, mask: number) {
  let out = 0;
  for (let m = right; m; m &= m - 1) out |= left << (digit(low(m)) - 1);
  return out & mask;
}

// Each arm contributes its initial run after the shared origin. Bit k
// represents k further cells, so the combined bit already includes the
// single origin when interpreted as a normal one-based digit mask.
export function regionArrow(
  control: number,
  arms: number[][],
  area: number,
  shift = 0,
  enclosed = false,
): Rule {
  const start = arms[0]?.[0];
  if (start === undefined || arms.some((a) => a[0] !== start))
    throw Error("Start every arm in the same cell.");
  const path = [start, ...arms.flatMap((a) => a.slice(1))];
  const { cells, limit, support } = measured(control, path, area, shift, enclosed);
  const left = new Uint16Array(arms.length + 1);
  const lengths = new Uint16Array(arms.length);
  const full = (1 << area) - 1;
  left[0] = 1;
  return {
    cells,
    filter(b) {
      const totals = internal(b[control], shift) & limit;
      if (!totals) return false;
      support.fill(0);
      let allowed = 0;
      labels: for (let m = b[start]; m; m &= m - 1) {
        const label = low(m);
        for (let i = 0; i < arms.length; i++) {
          const arm = arms[i];
          let ends = 0;
          for (let j = 1; j <= area; j++) {
            if (j === arm.length) {
              ends |= bit(j);
              break;
            }
            const d = b[arm[j]];
            if (d & ~label) ends |= bit(j);
            if (!(d & label)) break;
          }
          lengths[i] = ends;
          left[i + 1] = sums(left[i], ends, full);
          if (!left[i + 1]) continue labels;
        }
        const hits = left[arms.length] & totals;
        if (!hits) continue;
        allowed |= hits;
        support[0] |= label;
        let right = 1,
          at = path.length;
        for (let i = arms.length - 1; i >= 0; i--) {
          const rest = sums(left[i], right, full);
          let valid = 0;
          for (let ends = lengths[i]; ends; ends &= ends - 1) {
            const end = low(ends);
            if ((rest << (digit(end) - 1)) & hits) valid |= end;
          }
          const first = digit(low(valid)),
            last = digit(valid);
          const arm = arms[i];
          for (let j = arm.length - 1; j > 0; j--) {
            const d = b[arm[j]];
            // Beyond the first border, an arm may re-enter the region.
            support[--at] |= j > first ? d : (j < last ? d & label : 0) | (j === first ? d & ~label : 0);
          }
          right = sums(right, lengths[i], full);
        }
      }
      if (!(b[control] &= internal(allowed, -shift))) return false;
      for (let i = 0; i < path.length; i++) if (!(b[path[i]] &= support[i])) return false;
      return true;
    },
  };
}
