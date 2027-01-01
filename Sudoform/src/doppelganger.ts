import { size, type Rule } from "./rules.js";

export type MissingDigits = {
  rows: number[];
  columns: number[];
  boxes: number[];
};

// The missing digit is an ordinary position. A house plus that digit
// uses the complete alphabet, and each family of omissions uses 1–N.
export function doppelganger(n: number, grid: number[], boxes: number[][], missing: MissingDigits) {
  const { rows, columns } = missing;
  if (
    grid.length !== n * n ||
    rows.length !== n ||
    columns.length !== n ||
    boxes.length !== missing.boxes.length ||
    (boxes.length !== 0 && boxes.length !== n)
  )
    throw Error("Use a square with a missing digit for every row, column and box.");
  const houses: number[][] = [rows, columns];
  const zeroes = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const row = grid.slice(i * n, i * n + n);
    houses.push([...row, rows[i]], [...columns.map((_, j) => grid[j * n + i]), columns[i]]);
    for (let j = 0; j < n; j++) zeroes.set(row[j], [row[j], rows[i], columns[j]]);
  }
  if (boxes.length) {
    houses.push(missing.boxes);
    for (const [k, box] of boxes.entries()) {
      if (box.length !== n) throw Error("Each box needs one position per row of the grid.");
      const omitted = missing.boxes[k];
      houses.push([...box, omitted]);
      for (const i of box) zeroes.get(i)!.push(omitted);
    }
    if ([...zeroes.values()].some((c) => c.length !== 4)) throw Error("Every cell must belong to one box.");
  }
  return { houses, zeroes: [...zeroes.values()], missing };
}

// Bit one denotes the displayed zero. With only two or three neighbors,
// a singleton or a tight pair is the only possible source of exclusions.
export function zeroOmissions(cells: number[]): Rule {
  const [cell, a, b, c] = cells;
  return {
    cells,
    // A missing digit appears in every zero test in its house. Counting
    // each copy as independent would prioritize guesses on omissions.
    decisionCells: [cell],
    filter(grid) {
      const m = grid[cell];
      if (!(m & 1)) return true;
      const x = grid[a],
        y = grid[b],
        z = c === undefined ? 0 : grid[c];
      const impossible =
        size[x | y] < 2 || (c !== undefined && (size[x | z] < 2 || size[y | z] < 2 || size[x | y | z] < 3));
      if (impossible) return !!(grid[cell] &= ~1);
      if (m !== 1) return true;
      if (size[x] === 1) {
        grid[b] &= ~x;
        if (c !== undefined) grid[c] &= ~x;
      }
      if (size[y] === 1) {
        grid[a] &= ~y;
        if (c !== undefined) grid[c] &= ~y;
      }
      if (c !== undefined) {
        if (size[z] === 1) {
          grid[a] &= ~z;
          grid[b] &= ~z;
        }
        if (size[x | y] === 2) grid[c] &= ~(x | y);
        if (size[x | z] === 2) grid[b] &= ~(x | z);
        if (size[y | z] === 2) grid[a] &= ~(y | z);
      }
      return true;
    },
  };
}
