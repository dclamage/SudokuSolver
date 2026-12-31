import { groups, type Puzzle, type Marks } from "./model.js";
import { bit } from "./rules.js";
import { wallRuns } from "./one-up.js";

export type Ink = "digit" | "center" | "corner";
export const emptyMarks = (p: Puzzle): Marks => ({
  center: p.givens.map(() => 0),
  corner: p.givens.map(() => 0),
});
export function initialNotes(p: Puzzle) {
  return p.givenMarks ? structuredClone(p.givenMarks) : emptyMarks(p);
}

export interface EntryOptions {
  individual: boolean;
  clean: boolean;
  discard: boolean;
}

// The board and given marks are immutable during play. Set calls this with
// a cloned document and Playtest calls it with its own undoable arrays.
export function enterValue(
  p: Puzzle,
  cells: number[],
  ink: Ink,
  d: number,
  options: EntryOptions,
  play?: { entries: number[]; notes: Marks },
  given = false,
) {
  const targets = cells.filter((i) =>
    i < p.n * p.n ? !play || !p.givens[i] : !!play && !!p.exterior?.cells.some((c) => c.id === i && !c.value),
  );
  const values = play?.entries ?? p.givens;
  const mode = given && !play ? "givenMarks" : "notes";
  const current = play?.notes ?? p[mode];
  if (!targets.length) return false;
  if (ink !== "digit") {
    const eligible = targets.filter(
      (i) => !values[i] && (!d || given || play || !((p.givenMarks?.[ink][i] ?? 0) & bit(d))),
    );
    if (!eligible.length || (!d && !eligible.some((i) => current?.[ink][i]))) return false;
    const marks = current ?? (p[mode] = emptyMarks(p));
    const list = marks[ink];
    const b = d ? bit(d) : 0;
    const remove = eligible.every((i) => list[i] & b);
    for (const i of eligible) {
      list[i] = !d ? 0 : options.individual ? list[i] ^ b : remove ? list[i] & ~b : list[i] | b;
      if (given && !play && p.notes) p.notes[ink][i] &= ~list[i];
    }
    return true;
  }
  const value = targets.every((i) => values[i] === d) ? 0 : d;
  if (!value && targets.every((i) => !values[i])) {
    if (!current) return false;
    const layer = targets.some((i) => current.center[i]) ? "center" : "corner";
    if (!targets.some((i) => current[layer][i])) return false;
    for (const i of targets) current[layer][i] = 0;
    return true;
  }
  const houses = options.clean && value && current ? groups(p).concat(wallRuns(p)) : [];
  for (const i of targets) {
    values[i] = value;
    if (value && !play && p.givenMarks) p.givenMarks.center[i] = p.givenMarks.corner[i] = 0;
    if (value && current && options.discard) current.center[i] = current.corner[i] = 0;
    if (value && current)
      for (const house of houses)
        if (house.includes(i)) {
          for (const j of house)
            if (j !== i && !values[j]) {
              current.center[j] &= ~bit(value);
              current.corner[j] &= ~bit(value);
            }
        }
  }
  return true;
}
