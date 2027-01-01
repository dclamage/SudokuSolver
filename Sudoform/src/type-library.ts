import { LocalLibrary, downloadItem } from "./local-library.js";
import { itemKey, newId } from "./library-item.js";
import { creek, crossCreek, readType, starterTypes, newTemplate, type PuzzleType } from "./puzzle-types.js";
import { standalone } from "./fields.js";

export const typeKey = itemKey;
const storageKey = "pencilshire.types.v1";
export function typePuzzle(d: PuzzleType, n: number) {
  const q = standalone("template", n);
  q.title = d.name;
  return { ...q, field: { ...q.field!, ...newTemplate(n, d) } };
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
