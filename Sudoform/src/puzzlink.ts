import { blank, enabled, rc, validate, type Puzzle } from "./model.js";
import { standalone, fieldTitles, numberColors } from "./fields.js";
import { blankCircle, circleBase } from "./kurotto.js";
import { mineBase } from "./mines.js";
import { hasNotes } from "./marks.js";
import { readLoopLink, writeLoopLink } from "./puzzlink-loops.js";
import { readRouteLink, writeRouteLink } from "./puzzlink-routes.js";
import { readPieceLink, writePieceLink } from "./puzzlink-pieces.js";
import { readNumberRooms, writeNumberRooms } from "./puzzlink-number-rooms.js";
import { readSumLink, writeSumLink } from "./puzzlink-sums.js";
import { readLayoutLink, writeLayoutLink, writeFillLink } from "./puzzlink-layouts.js";
import { latinBoard, latinGenre, readLatinLink, writeLatinLink } from "./puzzlink-latin.js";
import { readTapa, writeTapa } from "./puzzlink-tapa.js";
import { roomGenre, readRoomLink, writeRoomLink, writeFactors } from "./puzzlink-rooms.js";
import { checkGrid, countGrid, gridField, type CustomGrid } from "./custom-grid.js";
import {
  absent,
  playerLink,
  question,
  readCounts,
  readNumbers,
  writeCounts,
  writeLink,
  writeNumbers,
} from "./puzzlink-codec.js";
import { mineType, newTemplate, playerCreek, readType, type Template } from "./puzzle-types.js";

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

export type LinkPreview = { name: string; width: number; height: number; clues: number } & (
  | { kind: "grid"; grid: CustomGrid }
  | { kind: "puzzle"; puzzle: Puzzle; rooms?: number; latin?: ReturnType<typeof latinGenre> }
);

export function readPuzzLink(input: string): LinkPreview {
  const link = playerLink(input);
  const { id, width: n, height, body, flag } = link;
  if (id === "simpleloop" || id === "numlin" || id === "arukone") return readRouteLink(link, id);
  if (id === "battleship" || id === "statuepark") return readPieceLink(link);
  if (id === "cojun" || id === "ripple" || id === "meander") return readNumberRooms(link,id);
  if (id === "kakuro" || id === "kakuru") return readSumLink(link,id);
  if (id === "cts" || id === "nonogram" || id === "yinyang" || id === "fillomino") return readLayoutLink(link, id);
  const latin = latinGenre(id);
  if (latin) return readLatinLink(link, latin);
  if (id === "slither" || id === "mashu" || id === "yajilin") return readLoopLink(link);
  if (roomGenre(id)) {
    if (flag) throw Error(`The ${id} option “${flag}” is not supported.`);
    return readRoomLink(link, id);
  }
  if (
    id !== "sudoku" &&
    id !== "mines" &&
    id !== "nurikabe" &&
    id !== "creek" &&
    id !== "tapa" &&
    id !== "kurodoko" &&
    id !== "cave" &&
    id !== "kurotto"
  )
    throw Error(`The ${id} puzzle type cannot be read here yet. Try one of the examples above.`);
  if (flag) throw Error(`The ${id} option “${flag}” is not supported.`);
  if ((id === "mines" || id === "creek") && (n !== height || n < 4)) {
    const grid = countGrid(id === "mines" ? mineType : playerCreek, n, height);
    const field = grid.template!;
    if (id === "creek") field.counts = readCounts(body, field.counts.length);
    else {
      const { values, cursor } = readNumbers(body, n * height);
      if (cursor !== body.length) throw Error("Extra data after the last mine clue.");
      values.forEach((v, i) => {
        if (v === question) throw Error(`The question mark at ${rc(i, n)} needs an unnumbered clue.`);
        if (v > 8) throw Error(`Minesweeper needs a count from 0 to 8 at ${rc(i, n)}.`);
      });
      field.counts = values;
    }
    const name = id === "mines" ? "Minesweeper" : "Creek";
    grid.puzzLinkSource = writeLink(link);
    checkGrid(grid);
    return {
      kind: "grid" as const,
      grid,
      name,
      width: n,
      height,
      clues: field.counts.filter((v) => v >= 0).length,
    };
  }
  if (n !== height)
    throw Error(
      `This ${n}×${height} puzzle needs a rectangular board. Only square boards are supported for this type.`,
    );
  if (n < 4 || n > 16) throw Error("Choose a grid from 4×4 to 16×16.");
  if (id === "tapa") {
    const q = standalone("tapa", n);
    Object.assign(q.field!, readTapa(body, n * n));
    q.title = `Tapa · ${n}×${n}`;
    q.puzzLinkSource = writeLink(link);
    return {
      kind: "puzzle" as const,
      puzzle: validate(q),
      name: "Tapa",
      width: n,
      height,
      clues: q.field!.clues.filter(Boolean).length,
    };
  }
  if (id === "creek") {
    const q = standalone("template", n);
    const counts = readCounts(body, (n + 1) ** 2);
    q.field = { ...newTemplate(n, playerCreek), counts, clues: Array(n * n).fill(0), digits: false };
    q.title = `Creek · ${n}×${n}`;
    q.puzzLinkSource = writeLink(link);
    return {
      kind: "puzzle" as const,
      puzzle: validate(q),
      name: "Creek",
      width: n,
      height,
      clues: counts.filter((v) => v >= 0).length,
    };
  }
  if (id === "sudoku") standardSize(n);
  const { values, cursor } = readNumbers(body, n * n);
  if (cursor !== body.length)
    throw Error("Extra data after the last clue. Paste the puzzle URL without additional sections.");
  const kind = id === "kurodoko" ? "kuromasu" : id;
  const q = kind === "sudoku" ? blank(n) : standalone(kind, n);
  const name = kind === "sudoku" ? "Sudoku" : fieldTitles[kind];
  const sight = kind === "kuromasu" || kind === "cave";
  const min = id === "mines" || id === "kurotto" ? 0 : 1;
  const max = id === "mines" ? 8 : id === "sudoku" ? n : sight ? 2 * n - 1 : n * n - Number(id === "kurotto");
  const base = id === "mines" ? mineBase : id === "kurotto" ? circleBase : 3;
  let clues = 0;
  values.forEach((v, i) => {
    if (v === absent) return;
    if (v === question && (sight || id === "kurotto")) {
      q.field!.clues[i] = sight ? 2 : blankCircle;
      clues++;
      return;
    }
    if (v === question)
      throw Error(
        `The question mark at ${rc(i, n)} needs an unnumbered clue. It cannot be treated as a blank.`,
      );
    if (v < min || v > max) throw Error(`${name} needs a value from ${min} to ${max} at ${rc(i, n)}.`);
    if (q.field) q.field.clues[i] = v + base;
    else q.givens[i] = v;
    clues++;
  });
  if (q.field?.kind === "nurikabe") q.field.emptySea = true;
  if (q.field?.kind === "cave" || q.field?.kind === "kuromasu" || q.field?.kind === "kurotto") {
    q.field.requiredColors = 1;
    if (q.field.kind === "kuromasu") q.field.circled = true;
  }
  q.title = `${name} · ${n}×${n}`;
  q.puzzLinkSource = numbersLink(id, n, values);
  return { kind: "puzzle" as const, puzzle: validate(q), name, clues, width: n, height };
}

function checkPublicRules(q: Puzzle, acceptsElements = false) {
  if (q.field?.digits) throw Error("This hybrid needs both the digit grid and the layout.");
  if (q.chaos || q.oneUp || q.exterior)
    throw Error("This puzzle uses an unsupported answer layer.");
  if ((!acceptsElements && q.elements.length) || q.perimeterFog || q.trimFog || q.undecided?.length)
    throw Error("The link would omit constraints, artwork or unfinished clues.");
  if (q.rules.trim()) throw Error("The player link cannot include additional written rules.");
  if (q.givens.some((_, i) => hasNotes(q.givenMarks, i)))
    throw Error("The link would omit given pencilmarks.");
}

// Match the actual tool and public rules. A remix may be compatible even
// under a different id, and a familiar name alone guarantees nothing.
export function writeCountLink(f: Template & { clues: number[] }, width: number, height: number) {
  if (f.clues.some(Boolean)) throw Error("The player would omit fixed shading.");
  const d = readType(f.definition),
    t = d.tool;
  const vertex = t.anchor === "vertex";
  const target = vertex ? playerCreek : mineType;
  if (d.extra || t.tone !== 1 || t.spots.join() !== target.tool.spots.join())
    throw Error("The player needs a single Creek or Minesweeper counting tool.");
  if (t.fixed !== target.tool.fixed) throw Error("Minesweeper numbers require a light cell.");
  if (
    d.connected !== target.connected ||
    d.noSquare ||
    (d.requiredColors ?? d.connected) !== (target.requiredColors ?? target.connected)
  )
    throw Error(
      vertex
        ? "Use Creek (puzz.link). Light cells must connect and at least one cell must be dark."
        : "Minesweeper cannot include extra color rules.",
    );
  if (t.shape !== target.tool.shape || t.ink !== target.tool.ink)
    throw Error("The player cannot preserve this custom clue style.");
  const body = vertex ? writeCounts(f.counts) : writeNumbers(f.counts);
  return writeLink({ id: vertex ? "creek" : "mines", width, height, body, flag: "" });
}

export function writePuzzLink(q: Puzzle) {
  validate(q);
  const factors = !q.field && !!q.elements.length && q.elements.every((e) => e.kind === "tomtom");
  const latin = latinBoard(q);
  checkPublicRules(q, !q.route && (factors || latin));
  if (q.route) return writeRouteLink(q);
  if (q.fill) return writeFillLink(q);
  if (factors) return writeFactors(q);
  if (latin) return writeLatinLink(q);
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
  if (f.kind === "stars" || f.kind === "lits" || f.kind === "aqre") return writeRoomLink(q, f);
  if (new Set(q.regions).size !== 1) throw Error("The player link would omit region boundaries.");
  if (f.kind === "park" || f.kind === "ships") return writePieceLink(q, f);
  if (f.kind === "template") return writeCountLink(f, n, n);
  if (f.kind === "streams" || f.kind === "yin") return writeLayoutLink(n, f);
  if (f.kind === "tapa") return writeLink({ id: "tapa", width: n, height: n, flag: "", body: writeTapa(f) });
  if (f.kind === "cave" || f.kind === "kuromasu" || f.kind === "kurotto") {
    if (numberColors(f) !== 1) throw Error("Choose Dark (puzz.link) under Must appear in the clue editor.");
    if (f.kind === "cave" && f.circled)
      throw Error("Use plain numbers for Cave. Turn off Circle the numbers.");
    if (f.kind === "kuromasu" && !f.circled) throw Error("Use Circle the numbers for Kuromasu.");
  } else if (f.kind !== "mines" && f.kind !== "nurikabe")
    throw Error(`${fieldTitles[f.kind]} has no matching player export yet.`);
  if (f.kind === "mines" && f.total !== undefined)
    throw Error("Remove the global mine total to use puzz.link.");
  if (f.kind === "nurikabe" && !f.emptySea)
    throw Error("The player allows an empty sea. To match it, enable Allow an empty sea in the clue editor.");
  const values = f.clues.map((v, i) => {
    if (!v) return absent;
    if ((f.kind === "cave" || f.kind === "kuromasu") && v === 2) return question;
    if (f.kind === "kurotto" && v >= blankCircle) return v === blankCircle ? question : v - circleBase;
    if (v <= 2) throw Error(`The fixed mark at ${rc(i, n)} cannot be encoded as a numbered clue.`);
    return v - (f.kind === "mines" ? mineBase : 3);
  });
  return numbersLink(f.kind === "kuromasu" ? "kurodoko" : f.kind, n, values);
}

export function writeGridLink(q: CustomGrid) {
  if (q.rooms) return writeNumberRooms(q);
  if (q.sums) return writeSumLink(q);
  if (!q.template) return writeLoopLink(q);
  const g = checkGrid(q);
  return writeCountLink(gridField(q), g.width, g.height);
}

export function playerExport(q: Puzzle | CustomGrid) {
  try {
    return { url: "format" in q ? writeGridLink(q) : writePuzzLink(q) };
  } catch (e) {
    return { reason: (e as Error).message };
  }
}
