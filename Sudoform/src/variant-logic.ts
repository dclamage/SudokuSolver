import { type ElementSpec, type Puzzle, rc, groups, range } from "./model.js";
import type { Position, Move } from "./logic.js";
import type { RequiredDigit } from "./grouped-links.js";
import { type Board, bit, digits } from "./rules.js";
import { matching } from "./matching.js";

export function renbanLocks(
  p: Puzzle,
  s: Position,
  e: ElementSpec,
  b: Board,
  moves: Move[],
  required: RequiredDigit[],
) {
  const cells = e.cells,
    length = cells.length;
  const match = matching(range(length));
  const digitsInRun = (1 << length) - 1;
  const support = cells.map(() => 0);
  const ranges: string[] = [];
  let mandatory = (1 << p.n) - 1;
  for (let start = 0; start + length <= p.n; start++) {
    const choices = Uint16Array.from(cells, (i) => (b[i] >> start) & digitsInRun);
    if (!match.filter(choices)) continue;
    choices.forEach((v, j) => (support[j] |= v << start));
    mandatory &= digitsInRun << start;
    ranges.push(start + 1 + "–" + (start + length));
  }
  if (!ranges.length) throw Error("No consecutive set fits this Renban.");
  const remove: Move["remove"] = [];
  cells.forEach((i, k) => {
    const blocked = b[i] & ~support[k];
    if (blocked) remove.push([i, blocked]);
  });
  const why = `Each digit needs a different cell. The possible Renban ranges are ${ranges.join(", ")}.`;
  if (remove.length)
    moves.push({
      title: "Renban ranges",
      focus: cells,
      remove,
      reason: why + " The highlighted candidates leave no way to assign every digit in a range.",
    });
  const houses = groups(p);
  for (const d of digits(mandatory)) {
    const locations = cells.filter((_, k) => support[k] & bit(d));
    if (locations.some((i) => s.values[i])) continue;
    required.push({ cells: locations, digit: d, via: "Renban" });
    const victims = new Set<number>();
    for (const h of houses)
      if (locations.every((i) => h.includes(i)))
        for (const i of h) if (!cells.includes(i) && !s.values[i] && s.masks[i] & bit(d)) victims.add(i);
    if (victims.size)
      moves.push({
        title: "Renban lock",
        focus: locations,
        remove: [...victims].map((i) => [i, bit(d)]),
        reason:
          why +
          ` Every range includes ${d}. It must go in ${locations.map((i) => rc(i, p.n)).join(" or ")}. Cells seeing all of those positions lose ${d}.`,
      });
  }
}

// When the difference is at least half the alphabet, each adjacent
// pair uses one low and one high digit. Try both alternating assignments
// against each house individually, without searching the rest of the grid.
export function whisperParity(
  p: Puzzle,
  s: Position,
  e: ElementSpec,
  b: Board,
  moves: Move[],
  houses: number[][],
  names: string[],
) {
  const gap = e.value ?? 5,
    cells = e.cells;
  if (gap * 2 < p.n || gap >= p.n) return;
  const low = (1 << (p.n - gap)) - 1,
    high = ((1 << p.n) - 1) ^ ((1 << gap) - 1);
  const start = cells[0];
  if (!(b[start] & low) || !(b[start] & high)) return;
  for (const firstLow of [true, false]) {
    const trial = Uint16Array.from(s.masks);
    cells.forEach((i, k) => (trial[i] = b[i] & ((k % 2 === 0) === firstLow ? low : high)));
    if (cells.some((i) => !trial[i])) continue;
    for (const [j, h] of houses.entries()) {
      if (!h.some((i) => cells.includes(i))) continue;
      const test = trial.slice();
      if (matching(h).filter(test)) continue;
      const remove: Move["remove"] = cells.filter((i) => !!(s.masks[i] & trial[i])).map((i) => [i, trial[i]]);
      const inHouse = cells.filter((i) => h.includes(i));
      const restrictions = inHouse.map((i) => `${rc(i, p.n)} ∈ {${digits(trial[i]).join(", ")}}`);
      moves.push({
        title: "Whispers alternation",
        focus: inHouse,
        remove,
        reason: `A gap of ${gap} forces low (1–${p.n - gap}) and high (${gap + 1}–${p.n}) to alternate. Starting ${firstLow ? "low" : "high"} at ${rc(start, p.n)} gives ${restrictions.join(" and ")}. ${names[j]} cannot then fit all ${p.n} digits. The line must start ${firstLow ? "high" : "low"}.`,
      });
      break;
    }
  }
}
