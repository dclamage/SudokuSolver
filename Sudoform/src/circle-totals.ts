import { circleSets, countingGroups } from "./counting-circles.js";
import { houseComplement } from "./house-sums.js";
import { bit, digits, type Rule } from "./rules.js";

// A digit d used on a counting circle contributes d copies of d. If
// the circles form one segment, every segment has this sum of squares.
// Use only a proved cover of disjoint houses, even on a non-Latin grid.
export function* circleTotals(n: number, rules: Rule[]) {
  if (n > 9 || !rules.some((r) => r.runs)) return;
  for (const group of countingGroups(n, rules)) {
    const circles = group[0].cells;
    const houses = rules.filter((r) => r.distinct && r.house && r.cells.length === n);
    const sets = circleSets(n, circles.length).map((mask) => ({
      mask,
      sum: digits(mask).reduce((s, d) => s + d * d, 0),
    }));
    for (const { runs } of rules) {
      if (
        !runs ||
        runs.length < 2 ||
        !runs.some((run) => run.length === circles.length && run.every((i) => circles.includes(i)))
      )
        continue;
      // The cover check also rejects repeated cells within or across runs.
      const cover = houseComplement(n, runs.flat(), houses, n - 1);
      if (!cover) continue;
      const { count, rest } = cover;
      const total = (count * n * (n + 1)) / 2;
      const options = sets.filter(({ sum }) => {
        const left = total - runs.length * sum;
        return left >= rest.length && left <= rest.length * n;
      });
      let inside = 0,
        outside = 0;
      for (const { mask, sum } of options) {
        inside |= mask;
        const left = total - runs.length * sum;
        for (let d = 1; d <= n; d++)
          if (left - d >= rest.length - 1 && left - d <= (rest.length - 1) * n) outside |= bit(d);
      }
      const rule: Rule = {
        cells: circles.concat(rest),
        filter(b) {
          for (let j = 0; j < circles.length; j++) if (!(b[circles[j]] &= inside)) return false;
          for (let j = 0; j < rest.length; j++) if (!(b[rest[j]] &= outside)) return false;
          return true;
        },
      };
      yield { rule, options, count, total, circles, rest, segments: runs.length };
    }
  }
}
