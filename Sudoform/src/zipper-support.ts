import { enabled, type Puzzle } from "./model.js";
import { type Rule, bit, type Board } from "./rules.js";

// Independent pair equations miss ordering constraints between pairs.
// Enumerate small odd zippers once, projecting globally compatible tuples.
export function zipperSupport(p: Puzzle, cells: number[], max: number): Rule | undefined {
  const mid = cells.length >> 1;
  if (!(cells.length & 1) || (max - 1) ** mid * max > 50000) return;
  const { n } = p,
    h = enabled(p);
  const order = [mid];
  for (let j = 0; j < mid; j++) order.push(j, 2 * mid - j);
  const indices = order.map((j) => cells[j]);
  const see = (i: number, j: number) =>
    (h.rows && Math.floor(i / n) === Math.floor(j / n)) ||
    (h.columns && i % n === j % n) ||
    (h.regions && p.regions[i] === p.regions[j]);
  const peers = indices.map((i, k) => indices.slice(0, k).flatMap((j, x) => (see(i, j) ? [x] : [])));
  const tuples: Board[] = [],
    tuple = new Uint16Array(cells.length);
  function generate(k: number, sum: number) {
    if (k === tuple.length) {
      tuples.push(tuple.slice());
      return;
    }
    for (let d = 1; d < sum; d++) {
      tuple[k] = bit(d);
      tuple[k + 1] = bit(sum - d);
      if (peers[k].some((j) => tuple[j] === tuple[k]) || peers[k + 1].some((j) => tuple[j] === tuple[k + 1]))
        continue;
      generate(k + 2, sum);
    }
  }
  for (let d = 2; d <= max; d++) {
    tuple[0] = bit(d);
    generate(1, d);
  }
  const support = tuple.slice();
  return {
    cells: indices,
    filter(b) {
      support.fill(0);
      let needed = indices.length;
      outer: for (const t of tuples) {
        for (let j = 0; j < t.length; j++) if (!(b[indices[j]] & t[j])) continue outer;
        for (let j = 0; j < t.length; j++)
          if (!(support[j] & t[j])) {
            support[j] |= t[j];
            if (support[j] === b[indices[j]]) needed--;
          }
        if (!needed) return true;
      }
      if (!support[0]) return false;
      for (let j = 0; j < indices.length; j++) b[indices[j]] = support[j];
      return true;
    },
  };
}
