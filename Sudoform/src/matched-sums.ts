import type { Puzzle } from "./model.js";
import { sameValues } from "./multiset.js";
import { equalTotals, sharedHouse } from "./sum-support.js";
import { twoTermSum, type Board, type Rule } from "./rules.js";

// Each total is a deterministic function of its shaft. Keeping these
// variables in the search queue allows matching and sums to wake each
// other without introducing any new answers.
export function matchedSums(p: Puzzle, paths: number[][], withHouses: boolean): Rule {
  const [targets, ...shafts] = paths;
  const cells = [...new Set(paths.flat())];
  const full = (1 << p.n) - 1;
  const distinct = shafts.map(
    (path) => withHouses && new Set(path).size === path.length && sharedHouse(p, path),
  );
  const conflict = withHouses ? (a: number, b: number) => sharedHouse(p, [a, b]) : undefined;
  function expand(offset: number) {
    const totals = shafts.map((_, i) => offset + i);
    const rules = shafts.map((path, i) => {
      const total = totals[i];
      if (path.length === 2) return twoTermSum(total, path[0], path[1], distinct[i]);
      return equalTotals(p, [path, [total]], undefined, distinct[i]);
    });
    rules.push(sameValues([totals, targets], conflict));
    return rules;
  }

  // Standalone tests, nested alternatives and mixed-layer grids have no
  // extra slots. Use the same rules in a private scratch board instead.
  const offset = Math.max(p.n * p.n, Math.max(...cells) + 1);
  let temp: Board, local: Rule[];
  return {
    cells,
    derivedSums: { count: shafts.length, expand },
    filter(b) {
      if (!temp) {
        temp = new Uint16Array(offset + shafts.length);
        local = expand(offset);
      }
      for (let i = 0; i < cells.length; i++) temp[cells[i]] = b[cells[i]];
      temp.fill(full, offset);
      for (let i = 0; i < local.length; i++) if (!local[i].filter(temp)) return false;
      for (let i = 0; i < shafts.length; i++) if (!local[i].filter(temp)) return false;
      for (let i = 0; i < cells.length; i++) b[cells[i]] = temp[cells[i]];
      return true;
    },
  };
}
