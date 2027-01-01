import { groups, type Puzzle, type Marks } from "./model.js";
import { bit } from "./rules.js";
import { wallRuns } from "./one-up.js";

export type Ink = "digit" | "center" | "corner";
export const emptyMarks = (p: Puzzle): Marks => ({
  center: p.givens.map(() => 0),
  corner: p.givens.map(() => 0),
});
export function hasMark(m: Marks | undefined, i: number, k: "center" | "corner") {
  return !!(m?.[k][i] || m?.largeSizes?.[k][i].length);
}
export function hasNotes(m: Marks | undefined, i: number) {
  return hasMark(m, i, "center") || hasMark(m, i, "corner");
}
function clearLayer(m: Marks, i: number, k: "center" | "corner") {
  m[k][i] = 0;
  if (m.largeSizes) m.largeSizes[k][i] = [];
}
export function clearMarks(m: Marks, i: number) {
  clearLayer(m, i, "center");
  clearLayer(m, i, "corner");
}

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
  if (d > 16 && (!p.fill || d > p.fill.max)) return false;
  const targets = cells.filter((i) =>
    i < p.n * p.n ? !play || !p.givens[i] : !!play && !!p.exterior?.cells.some((c) => c.id === i && !c.value),
  );
  const values = play?.entries ?? p.givens;
  const mode = given && !play ? "givenMarks" : "notes";
  const current = play?.notes ?? p[mode];
  if (!targets.length) return false;
  if (ink !== "digit") {
    const eligible = targets.filter(
      (i) =>
        !values[i] &&
        (!d ||
          given ||
          play ||
          !(d > 16
            ? p.givenMarks?.largeSizes?.[ink][i].includes(d)
            : (p.givenMarks?.[ink][i] ?? 0) & bit(d))),
    );
    if (!eligible.length || (!d && !eligible.some((i) => hasMark(current, i, ink)))) return false;
    const marks = current ?? (p[mode] = emptyMarks(p));
    if (!d) {
      for (const i of eligible) clearLayer(marks, i, ink);
      return true;
    }
    if (d > 16) {
      const lists = (marks.largeSizes ??= { center: p.givens.map(() => []), corner: p.givens.map(() => []) });
      const remove = eligible.every((i) => lists[ink][i].includes(d));
      for (const i of eligible) {
        const old = lists[ink][i];
        const present = old.includes(d);
        if (remove || (options.individual && present)) lists[ink][i] = old.filter((v) => v !== d);
        else if (!present) lists[ink][i] = [...old, d].sort((a, b) => a - b);
        const work = p.notes?.largeSizes;
        if (given && !play && work && lists[ink][i].includes(d))
          work[ink][i] = work[ink][i].filter((v) => v !== d);
      }
      return true;
    }
    const list = marks[ink];
    const b = bit(d);
    const remove = eligible.every((i) => list[i] & b);
    for (const i of eligible) {
      list[i] = options.individual ? list[i] ^ b : remove ? list[i] & ~b : list[i] | b;
      if (given && !play && p.notes) p.notes[ink][i] &= ~list[i];
    }
    return true;
  }
  const value = targets.every((i) => values[i] === d) ? 0 : d;
  if (!value && targets.every((i) => !values[i])) {
    if (!current) return false;
    const layer = targets.some((i) => hasMark(current, i, "center")) ? "center" : "corner";
    if (!targets.some((i) => hasMark(current, i, layer))) return false;
    for (const i of targets) clearLayer(current, i, layer);
    return true;
  }
  const houses = options.clean && value && current ? groups(p).concat(wallRuns(p)) : [];
  for (const i of targets) {
    values[i] = value;
    if (value && !play && p.givenMarks) clearMarks(p.givenMarks, i);
    if (value && current && options.discard) clearMarks(current, i);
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
