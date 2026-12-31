import { digit, low, size, type Rule } from "./rules.js";

// Each count mask describes the numbers of times a given digit may
// occur. With at most nine positions we can compile its legal subsets
// once, excluding any two positions that see one another.
export function occurrences(cells: number[], counts: Map<number, number>, units: Rule[]): Rule {
  const full = (1 << cells.length) - 1;
  const peers = units
    .map((u) => ({
      inside: cells.reduce((mask, i, j) => mask | (u.cells.includes(i) ? 1 << j : 0), 0),
      outside: u.cells.filter((i) => !cells.includes(i)),
    }))
    .filter((g) => size[g.inside] > 1);
  const subsets: number[] = [];
  for (let m = 1; m <= full; m++) if (peers.every((g) => size[m & g.inside] <= 1)) subsets.push(m);
  let minimum = 0,
    digits = 0;
  for (const [d, mask] of counts) {
    if (!mask) return { cells, filter: () => false };
    minimum += digit(low(mask)) - 1;
    digits |= d;
  }
  if (minimum > cells.length) return { cells, filter: () => false };
  // Every outside cell adds a watcher. Small overlaps on widely scattered
  // clues rarely give a lock, so only watch the larger intersections.
  const groups = peers.filter((g) => size[g.inside] * 2 >= cells.length);
  // When the minima use all positions, no other digit fits and every
  // "at least" becomes exact.
  const filled = minimum === cells.length;
  const options = Array.from(counts, ([d, mask]) => ({
    d,
    placements: subsets.filter((m) => (filled ? low(mask) : mask) & (1 << size[m])),
  }));
  return {
    cells: [...new Set([...cells, ...groups.flatMap((g) => g.outside)])],
    filter(b) {
      if (filled) for (let j = 0; j < cells.length; j++) if (!(b[cells[j]] &= digits)) return false;
      for (let k = 0; k < options.length; k++) {
        const { d, placements } = options[k];
        let possible = 0,
          fixed = 0;
        for (let j = 0; j < cells.length; j++) {
          const m = b[cells[j]];
          if (m & d) possible |= 1 << j;
          if (m === d) fixed |= 1 << j;
        }
        let any = 0,
          must = full;
        for (let t = 0; t < placements.length; t++) {
          const m = placements[t];
          if (m & ~possible || fixed & ~m) continue;
          any |= m;
          must &= m;
        }
        if (!any) return false;
        for (let j = 0; j < cells.length; j++) {
          const i = cells[j];
          if (must & (1 << j)) b[i] = d;
          else if (!(any & (1 << j)) && !(b[i] &= ~d)) return false;
        }
        // A required digit confined to a distinct group excludes every
        // other position in that group, even outside the original clue.
        for (let t = 0; t < groups.length; t++) {
          const { inside, outside } = groups[t];
          if (any & ~inside) continue;
          for (let j = 0; j < outside.length; j++) if (!(b[outside[j]] &= ~d)) return false;
        }
      }
      return true;
    },
  };
}
