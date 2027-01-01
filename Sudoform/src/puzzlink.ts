import { blank, enabled, rc, validate, type Puzzle } from "./model.js";
import { standalone, fieldTitles } from "./fields.js";
import { mineBase } from "./mines.js";
import { hasNotes } from "./marks.js";
import { readLoopLink, writeLoopLink } from "./puzzlink-loops.js";
import type { CustomGrid } from "./custom-grid.js";
import { absent, playerLink, question, readNumbers, writeLink, writeNumbers } from "./puzzlink-codec.js";

function standardSize(n: number) {
  if (![4, 6, 9, 16].includes(n))
    throw Error("The player uses standard Sudoku boxes at sizes 4, 6, 9 and 16.");
}
function sameBoxes(q: Puzzle) {
  const standard = blank(q.n).regions;
  const seen = new Map<number, number>();
  for (let i = 0; i < standard.length; i++) {
    const from = q.regions[i],
      to = standard[i];
    if (seen.has(from) && seen.get(from) !== to) return false;
    seen.set(from, to);
  }
  return seen.size === q.n;
}
function numbersLink(id: string, n: number, values: number[]) {
  return writeLink({ id, width: n, height: n, body: writeNumbers(values), flag: "" });
}

export function readPuzzLink(input: string) {
  const link = playerLink(input);
  const { id, width: n, height, body, flag } = link;
  if (id === "slither" || id === "mashu" || id === "yajilin") return readLoopLink(link);
  if (id !== "sudoku" && id !== "mines" && id !== "nurikabe")
    throw Error(`The ${id} puzzle type cannot be read here yet. Try one of the examples above.`);
  if (flag) throw Error(`The ${id} option “${flag}” is not supported.`);
  if (n !== height)
    throw Error(
      `This ${n}×${height} puzzle needs a rectangular board. Only square boards are supported for this type.`,
    );
  if (n < 4 || n > 16) throw Error("Choose a grid from 4×4 to 16×16.");
  if (id === "sudoku") standardSize(n);
  const { values, cursor } = readNumbers(body, n * n);
  if (cursor !== body.length)
    throw Error("Extra data after the last clue. Paste the puzzle URL without additional sections.");
  const q = id === "sudoku" ? blank(n) : standalone(id, n);
  const name = id === "sudoku" ? "Sudoku" : fieldTitles[id];
  const min = id === "mines" ? 0 : 1;
  const max = id === "mines" ? 8 : id === "sudoku" ? n : n * n;
  let clues = 0;
  values.forEach((v, i) => {
    if (v === absent) return;
    if (v === question)
      throw Error(
        `The question mark at ${rc(i, n)} needs an unnumbered clue. It cannot be treated as a blank.`,
      );
    if (v < min || v > max) throw Error(`${name} needs a value from ${min} to ${max} at ${rc(i, n)}.`);
    if (q.field) q.field.clues[i] = v + (id === "mines" ? mineBase : 3);
    else q.givens[i] = v;
    clues++;
  });
  if (q.field?.kind === "nurikabe") q.field.emptySea = true;
  q.title = `${name} · ${n}×${n}`;
  q.puzzLinkSource = numbersLink(id, n, values);
  return { kind: "puzzle" as const, puzzle: validate(q), name, clues, width: n, height };
}

function checkPublicRules(q: Puzzle) {
  if (q.field?.digits) throw Error("This hybrid needs both the digit grid and the layout.");
  if (q.fill || q.chaos || q.oneUp || q.exterior || q.route)
    throw Error("This puzzle uses an unsupported answer layer.");
  if (q.elements.length || q.perimeterFog || q.trimFog || q.undecided?.length)
    throw Error("The link would omit constraints, artwork or unfinished clues.");
  if (q.rules.trim()) throw Error("The player link cannot include additional written rules.");
  if (q.givens.some((_, i) => hasNotes(q.givenMarks, i)))
    throw Error("The link would omit given pencilmarks.");
}

export function writePuzzLink(q: Puzzle) {
  validate(q);
  checkPublicRules(q);
  const { field: f, n } = q;
  if (!f) {
    standardSize(n);
    const h = enabled(q);
    if (!h.rows || !h.columns || !h.regions || !sameBoxes(q))
      throw Error("Use standard Sudoku rows, columns and boxes.");
    return numbersLink(
      "sudoku",
      n,
      q.givens.map((v) => v || absent),
    );
  }
  if (f.kind !== "mines" && f.kind !== "nurikabe")
    throw Error(`${fieldTitles[f.kind]} has no matching player export yet.`);
  if (new Set(q.regions).size !== 1) throw Error("The player link would omit region boundaries.");
  if (f.kind === "mines" && f.total !== undefined)
    throw Error("Remove the global mine total to use puzz.link.");
  if (f.kind === "nurikabe" && !f.emptySea)
    throw Error("The player allows an empty sea. To match it, enable Allow an empty sea in the clue editor.");
  const values = f.clues.map((v, i) => {
    if (!v) return absent;
    if (v <= 2) throw Error(`The fixed mark at ${rc(i, n)} cannot be encoded as a numbered clue.`);
    return v - (f.kind === "mines" ? mineBase : 3);
  });
  return numbersLink(f.kind, n, values);
}

export function playerExport(q: Puzzle | CustomGrid) {
  try {
    return { url: "format" in q ? writeLoopLink(q) : writePuzzLink(q) };
  } catch (e) {
    return { reason: (e as Error).message };
  }
}
