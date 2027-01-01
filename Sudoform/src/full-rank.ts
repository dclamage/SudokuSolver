import { bit, low, type Board, type Rule } from "./rules.js";

// The four sets start on the left, right, top and bottom edges. Comparing
// the digits lexicographically also works on grids with more than 9 values.
function entries(n: number) {
  const result: number[][] = [];
  for (let side = 0; side < 4; side++)
    for (let i = 0; i < n; i++) {
      const line = [];
      for (let j = 0; j < n; j++) {
        const k = side & 1 ? n - 1 - j : j;
        line.push(side < 2 ? i * n + k : k * n + i);
      }
      result.push(line);
    }
  return result;
}

// Evaluate a complete answer without compiling a candidate rule per rank.
export function rankOf(n: number, clue: number[], grid: number[]) {
  let rank = 1;
  for (let side = 0; side < 4; side++)
    for (let i = 0; i < n; i++) {
      const step = (side < 2 ? 1 : n) * (side & 1 ? -1 : 1);
      const start = (side < 2 ? i * n : i) + (side & 1 ? (1 - n) * step : 0);
      if (start === clue[0] && start + step === clue[1]) continue;
      let j = 0;
      while (j < n && grid[start + j * step] === grid[clue[j]]) j++;
      if (j === n) return;
      if (grid[start + j * step] < grid[clue[j]]) rank++;
    }
  return rank;
}

// A strict comparison may be settled at any position after an equal
// prefix. A crossing cell compared to itself can never break the tie.
function order(b: Board, other: number[], clue: number[], skip: number) {
  let options = 0;
  for (let j = skip; j < clue.length; j++) {
    if (other[j] === clue[j]) continue;
    const x = b[other[j]],
      y = b[clue[j]];
    if (y & -(low(x) << 1)) options |= 1;
    if (x & -(low(y) << 1)) options |= 2;
    if (options === 3 || !(x & y)) break;
  }
  return options;
}

export function fullRank(n: number, clue: number[], rank: number, latin: boolean): Rule {
  const lines = entries(n);
  const cells = Array.from({ length: n * n }, (_, i) => i);
  const which = lines.findIndex((a) => a[0] === clue[0] && a[1] === clue[1]);
  if (
    which < 0 ||
    clue.length !== n ||
    !lines[which].every((x, j) => x === clue[j]) ||
    !Number.isInteger(rank) ||
    rank < 1 ||
    rank > 4 * n
  )
    throw Error("Choose an inward line and a valid rank.");
  if (!latin)
    return {
      cells,
      filter(b) {
        let before = 0,
          after = 0;
        for (let i = 0; i < lines.length; i++) {
          if (i === which) continue;
          const possibilities = order(b, lines[i], clue, 0);
          if (!possibilities) return false;
          if (possibilities === 1 && ++before >= rank) return false;
          if (possibilities === 2 && ++after > 4 * n - rank) return false;
        }
        return true;
      },
    };

  // With full rows and columns each digit starts exactly one entry on
  // each side. Rank fixes the leading digit and an order among four rays.
  const lead = bit(Math.ceil(rank / 4)),
    own = Math.floor(which / n);
  const required = (rank - 1) % 4;
  const options = new Uint8Array(lines.length),
    sides = new Uint8Array(4);
  return {
    cells,
    filter(b) {
      if (!(b[clue[0]] &= lead)) return false;
      let before = 0,
        after = 0;
      for (let side = 0; side < 4; side++) {
        if (side === own) continue;
        let possible = 0;
        for (let j = side * n; j < (side + 1) * n; j++) {
          const line = lines[j],
            first = line[0];
          if (!(b[first] & lead)) continue;
          const relation = order(b, line, clue, 1);
          if (!relation && !(b[first] &= ~lead)) return false;
          options[j] = relation;
          possible |= relation;
        }
        if (!possible) return false;
        sides[side] = possible;
        if (possible === 1) before++;
        if (possible === 2) after++;
      }
      if (before > required || after > 3 - required) return false;
      const keep = before === required ? 2 : after === 3 - required ? 1 : 3;
      if (keep !== 3)
        for (let side = 0; side < 4; side++) {
          if (side === own || sides[side] !== 3) continue;
          for (let j = side * n; j < (side + 1) * n; j++) {
            const i = lines[j][0];
            if (b[i] & lead && !(options[j] & keep) && !(b[i] &= ~lead)) return false;
          }
        }
      return true;
    },
  };
}

// A tie between two unclued entries is legal by default. This separate
// global checks every complete line even when no rank is given.
export function noRankTies(n: number): Rule {
  const lines = entries(n);
  const fixed = new Uint16Array(lines.length);
  return {
    cells: Array.from({ length: n * n }, (_, i) => i),
    filter(b) {
      let count = 0;
      next: for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        for (let j = 0; j < n; j++) {
          const m = b[line[j]];
          if (m & (m - 1)) continue next;
        }
        for (let k = 0; k < count; k++) {
          const other = lines[fixed[k]];
          let j = 0;
          while (j < n && b[line[j]] === b[other[j]]) j++;
          if (j === n) return false;
        }
        fixed[count++] = i;
      }
      return true;
    },
  };
}
