import { type ElementSpec, type Puzzle } from "./model.js";
import { bit, digit, low, size, type Rule } from "./rules.js";
import { sharedHouse } from "./sum-support.js";

// Intersect a conjunction of equal-sum clues on one distinct set.
// A branch that can only use a few permutations (e.g. a magic square)
// is much cheaper to revisit as a table than as separate equations.
export function houseBundle(p: Puzzle, children: ElementSpec[]): Rule | undefined {
  if (
    p.chaos ||
    p.n > 9 ||
    children.length < 3 ||
    !children.every((e) => e.kind === "segmentSum" && e.cuts?.length === 1)
  )
    return;
  const cells = [...new Set(children.flatMap((e) => e.cells))];
  if (!cells.length || cells.length > p.n || cells.some((i) => i >= p.n * p.n) || !sharedHouse(p, cells))
    return;

  // A signed one-based index encodes a term on either side of the cut.
  // Test an equation only when its last distinct cell gets a value.
  const tests: number[][][] = cells.map(() => []);
  for (const e of children) {
    const terms = e.cells.map((cell, j) => (cells.indexOf(cell) + 1) * (j < e.cuts![0] ? 1 : -1));
    if (!terms.length) return;
    tests[Math.max(...terms.map(Math.abs)) - 1].push(terms);
  }
  const values = new Uint8Array(cells.length + 1);
  const patterns: Uint16Array[] = [];
  // Fall back to the original filters on expensive or broad languages.
  let remainingNodes = 100000;
  function visit(j: number, remaining: number): boolean {
    if (--remainingNodes < 0) return false;
    if (j === cells.length) {
      if (patterns.length === 128) return false;
      patterns.push(Uint16Array.from(values.subarray(1), bit));
      return true;
    }
    next: for (let m = remaining; m; m &= m - 1) {
      values[j + 1] = digit(low(m));
      for (const terms of tests[j]) {
        let sum = 0;
        for (const k of terms) sum += k < 0 ? -values[-k] : values[k];
        if (sum) continue next;
      }
      if (!visit(j + 1, remaining ^ low(m))) return false;
    }
    return true;
  }
  if (!visit(0, (1 << p.n) - 1)) return;

  const support = new Uint16Array(cells.length);
  for (const pattern of patterns) for (let j = 0; j < cells.length; j++) support[j] |= pattern[j];
  const pivots = cells.flatMap((cell, j) => (size[support[j]] === 1 ? [{ cell, mask: support[j] }] : []));
  return {
    cells,
    pivots,
    filter(b) {
      support.fill(0);
      next: for (let t = 0; t < patterns.length; t++) {
        const pattern = patterns[t];
        for (let j = 0; j < cells.length; j++) if (!(pattern[j] & b[cells[j]])) continue next;
        for (let j = 0; j < cells.length; j++) support[j] |= pattern[j];
      }
      if (!support[0]) return false;
      for (let j = 0; j < cells.length; j++) b[cells[j]] = support[j];
      return true;
    },
  };
}
