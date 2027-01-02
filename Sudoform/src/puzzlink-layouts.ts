import { newFill } from "./fillomino.js";
import { edgesOf } from "./chaos.js";
import { standalone, fieldTitle, type Field } from "./fields.js";
import { validate, type Puzzle } from "./model.js";
import { readRuns, runPreset, type Streams } from "./streams.js";
import { edgeKey } from "./recipe.js";
import { readWalls, writeWalls } from "./puzzlink-rooms.js";
import {
  absent,
  question,
  readNumbers,
  writeNumbers,
  readCircles,
  writeCircles,
  writeLink,
  type PlayerLink,
} from "./puzzlink-codec.js";

function link(id: string, n: number, body: string) {
  return writeLink({ id, width: n, height: n, flag: "", body });
}

// The player stores top clues column by column, then left clues row by
// row. Each list starts next to the board. The editor uses reading order.
const runLine = (n: number, slot: number) => (slot + n) % (2 * n);
function readMargins(n: number, body: string, picture: boolean) {
  const depth = Math.ceil(n / 2);
  if (!/^[0-9a-z.-]+$/.test(body)) throw Error("Use numbers, * and ? for run clues.");
  const { values, cursor } = readNumbers(body, 2 * n * depth);
  if (cursor !== body.length) throw Error("Extra data after the last run clue.");
  const runs = new Array<string>(2 * n);
  for (let slot = 0; slot < 2 * n; slot++) {
    const clues = values.slice(slot * depth, (slot + 1) * depth).reverse();
    const line = runLine(n, slot);
    const first = clues.findIndex((v) => v !== absent);
    if (!picture && first !== -1 && clues.slice(first).includes(absent))
      throw Error("Align each run clue against the board before copying the player link.");
    const text = clues
      .filter((v) => v !== absent)
      .map((v) => (v === 0 ? "*" : v === question ? "?" : v))
      .join(" ");
    try {
      if (picture && /[?*]/.test(text)) throw Error("Nonogram lengths must be positive. Leave empty lines blank in the player.");
      runs[line] = readRuns(picture && !text ? "0" : text, n);
    } catch (e) {
      throw Error(`${line < n ? "Row" : "Column"} ${(line % n) + 1}. ${(e as Error).message}`);
    }
  }
  return runs;
}
function writeMargins(n: number, f: Streams) {
  const picture = runPreset(f) === "nonogram";
  const depth = Math.ceil(n / 2);
  const values = new Array<number>(2 * n * depth).fill(absent);
  if (f.clues.some(Boolean)) throw Error("Remove fixed shading or move it to private intentions.");
  for (let slot = 0; slot < 2 * n; slot++) {
    const line = runLine(n, slot);
    const text = f.runs[line];
    const title = `${line < n ? "Row" : "Column"} ${(line % n) + 1}`;
    if (picture) {
      if (!text) throw Error(`${title} is undecided. Enter lengths or use “Set blanks to 0” for empty lines.`);
      if (/[?*]/.test(text)) throw Error(`${title} has a wildcard. Nonogram links need exact lengths.`);
      if (text === "0") continue;
    }
    if (!text) continue;
    if (text === "0")
      throw Error(`${title} has a zero. The player has no symbol for a line forced to be light.`);
    const clues = text.split(" ").reverse();
    if (clues.length > depth)
      throw Error(`${title} has more than ${depth} run symbols. The player has only ${depth} spaces.`);
    clues.forEach((s, i) => (values[slot * depth + i] = s === "*" ? 0 : s === "?" ? question : Number(s)));
  }
  if (!f.allowEmpty && !values.some((v) => v > 0 || v === question))
    throw Error("Choose Allow all light or include at least one required run.");
  return writeNumbers(values);
}

export function readLayoutLink(input: PlayerLink, id: "yinyang" | "cts" | "nonogram" | "fillomino") {
  const { width: n, height, body } = input;
  if (input.flag) throw Error(`The ${id} option “${input.flag}” is not supported.`);
  if (n !== height || n < 4 || n > 16) throw Error("Choose a square grid with 4 to 16 cells per side.");
  const q = id === "fillomino" ? newFill(n) : standalone(id === "cts" ? "streams" : id === "nonogram" ? id : "yin", n);
  let clues = 0;
  const f = q.field;
  if (f?.kind === "yin") {
    f.clues = readCircles(body, n * n, "Yin-Yang circle").map((v) => (v ? 3 - v : 0));
    clues = f.clues.filter(Boolean).length;
  } else if (f?.kind === "streams") {
    f.runs = readMargins(n, body, id === "nonogram");
    f.allowEmpty = true;
    clues = f.runs.filter(Boolean).length;
  } else {
    const { values, cursor } = readNumbers(body, n * n);
    q.givens = values.map((v, i) => {
      if (v === absent) return 0;
      if (v < 1 || v > n * n)
        throw Error(`Use a Fillomino size from 1 to ${n * n} at r${Math.floor(i / n) + 1}c${(i % n) + 1}.`);
      return v;
    });
    if (cursor < body.length) {
      const walls = readWalls(body.slice(cursor), n, n);
      if (cursor + walls.cursor !== body.length) throw Error("Extra data after the Fillomino borders.");
      q.fill!.borders = edgesOf(n).filter(([a, b]) => (b === a + 1 ? walls.right : walls.down)[a]);
    }
    clues = q.givens.filter(Boolean).length + q.fill!.borders.length;
  }
  const name = f ? fieldTitle(f) : "Fillomino";
  q.title = `${name} · ${n}×${n}`;
  q.puzzLinkSource = writeLink(input);
  return { kind: "puzzle" as const, puzzle: validate(q), name, width: n, height: n, clues };
}

export function writeFillLink(q: Puzzle) {
  const { n } = q,
    f = q.fill!;
  if (f.max !== n * n) throw Error(`Set the largest Fillomino size to ${n * n} for the player.`);
  if (f.joins.length) throw Error("The player cannot enforce joins. Keep only size clues and borders.");
  if (new Set(q.regions).size !== 1) throw Error("The player cannot keep extra region boundaries.");
  const walls = new Set(f.borders.map(([a, b]) => edgeKey(a, b)));
  const packed = walls.size ? writeWalls(n, n, (a, b) => walls.has(edgeKey(a, b))) : "";
  return link("fillomino", n, writeNumbers(q.givens.map((v) => v || absent)) + packed);
}
export function writeLayoutLink(n: number, f: Field & { kind: "streams" | "yin" }) {
  if (f.kind === "streams") {
    const preset = runPreset(f);
    if (preset === "custom") throw Error("Choose Nonogram or Cross the Streams rules to export a player link.");
    return link(preset === "nonogram" ? preset : "cts", n, writeMargins(n, f));
  }
  if (f.connected !== 3 || f.noSquare !== 3)
    throw Error("For Yin-Yang, require both colors to connect and forbid solid squares of both colors.");
  return link("yinyang", n, writeCircles(f.clues.map((v) => (v ? 3 - v : 0))));
}
