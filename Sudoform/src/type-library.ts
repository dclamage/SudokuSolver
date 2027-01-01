import { LocalLibrary, downloadItem } from "./local-library.js";
import { itemKey, newId } from "./library-item.js";
import { creek, crossCreek, readType, starterTypes, newTemplate, type PuzzleType } from "./puzzle-types.js";
import { standalone } from "./fields.js";
import { blank, validate, type Puzzle } from "./model.js";
import { hasDigits } from "./route.js";

export const typeKey = itemKey;
const storageKey = "pencilshire.types.v1";
export function canAttachCounts(p: Puzzle) {
  return hasDigits(p) && !p.field && !p.fill;
}
export function typePuzzle(d: PuzzleType, n: number, base?: Puzzle | "sudoku") {
  const q = base === "sudoku" ? blank(n) : base ? structuredClone(base) : standalone("template", n);
  if (base && (q.n !== n || !canAttachCounts(q)))
    throw Error("Choose a digit grid of the same size without a layout.");
  if (!base || base === "sudoku") q.title = base ? d.name + " Sudoku" : d.name;
  const field = { ...newTemplate(n, d), digits: !!base, clues: Array<number>(n * n).fill(0) };
  const puzzle = { ...q, field };
  if (base) validate(puzzle);
  return puzzle;
}

export function creekExample() {
  const q = typePuzzle(creek, 4);
  q.title = "Creek · The shared pair";
  for (const [at, v] of [
    [6, 1],
    [8, 1],
    [11, 1],
    [12, 3],
    [15, 1],
    [17, 1],
    [18, 3],
  ])
    q.field.counts[at] = v;
  return q;
}

export function crossCreekExample() {
  const q = typePuzzle(crossCreek, 4);
  q.title = "Cross Creek · Two kinds of one";
  for (const [at, v] of [
    [6, 1],
    [7, 2],
    [8, 3],
    [11, 2],
    [16, 3],
    [17, 2],
    [18, 3],
    [30, 1],
    [31, 2],
  ])
    q.field.counts[at] = v;
  return q;
}

export function hybridCreekExample() {
  const q = typePuzzle(crossCreek, 4, "sudoku");
  q.title = "Cross Creek Sudoku · Odd shadows";
  q.givens[3] = 2;
  q.givens[4] = 2;
  q.givens[5] = 1;
  q.field.allowed = { dark: [1, 3], light: [2, 4] };
  q.field.counts[17] = 2;
  q.field.counts[29] = 1;
  q.field.counts[33] = 2;
  return q;
}

export function remix(parent?: PuzzleType): PuzzleType {
  const base = readType(parent ?? creek);
  const { id, revision, name, creator } = base;
  return {
    ...base,
    source: parent ? { id, revision, name, creator } : undefined,
    id: newId(),
    revision: 1,
    name: parent ? name.slice(0, 52) + " remix" : "",
    creator: "",
  };
}

export class TypeLibrary extends LocalLibrary<PuzzleType> {
  constructor(storage?: Storage) {
    super(storage, storageKey, starterTypes, readType, [creek]);
  }
}

export function downloadType(d: PuzzleType) {
  downloadItem(readType(d), "type");
}
