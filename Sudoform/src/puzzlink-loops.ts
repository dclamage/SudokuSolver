import { checkGrid, framedGrid, presets, type CustomGrid } from "./custom-grid.js";
import { coordKey, gridName } from "./grid-geometry.js";
import { ray, type Arrow } from "./yajilin.js";
import { absent, writeLink, type PlayerLink } from "./puzzlink-codec.js";

const directions = ["up", "down", "left", "right"] as const;
const key = (i: number, width: number) => coordKey(Math.floor(i / width), i % width);

// Sparse positions are runs of letters. A Slitherlink clue also reserves
// up to two following blanks, even when the last cell holds the clue.
function readSparse(link: PlayerLink, grid: CustomGrid) {
  const { width, height, body } = link;
  const game = grid.loops!,
    y = game.yajilin;
  const size = width * height;
  let index = 0;
  for (let j = 0; j < body.length; j++) {
    if (index >= size) throw Error("Extra data after the last loop clue.");
    const c = body[j],
      id = key(index, width);
    if (c >= (y ? "a" : "g") && c <= "z") {
      index += parseInt(c, 36) - (y ? 9 : 15);
      if (index > size) throw Error("A blank run goes past the last cell.");
      continue;
    }
    if (!y) {
      if (c === ".") throw Error(`The question mark at ${gridName(id)} needs an unnumbered clue.`);
      if (!/^[0-9a-e]$/.test(c)) throw Error("Invalid Slitherlink count.");
      const n = parseInt(c, 16);
      game.numbers[id] = n % 5;
      index += 1 + Math.floor(n / 5);
      continue;
    }
    index++;
    if (c === "+" || (c === "0" && body[j + 1] === ".")) {
      if (c === "+" && y.plainArrows)
        throw Error(`The block at ${gridName(id)} would be invisible. Use gray clues in the player.`);
      if (c === "0") j++;
      y.arrows[id] = "block";
      continue;
    }
    if (c === "0" || c === "5") throw Error(`Yajilin needs a direction at ${gridName(id)}.`);
    if (c === "-" || /^[6-9]$/.test(c)) throw Error(`Use an arrow count from 0 to 15 at ${gridName(id)}.`);
    if (!/^[1-4]$/.test(c)) throw Error(`Invalid arrow direction at ${gridName(id)}.`);
    const count = body[++j];
    if (!count || !/^[0-9a-f]$/.test(count))
      throw Error(`Give the arrow at ${gridName(id)} a count from 0 to 15.`);
    y.arrows[id] = { direction: directions[Number(c) - 1], count: parseInt(count, 16) };
  }
  if (index < size) throw Error(`The link ends after ${index} of ${size} positions.`);
}

function writeSparse(size: number, maxRun: number, clue: (i: number) => string, skip: (i: number) => number) {
  let run = 0,
    result = "";
  for (let i = 0; i < size; i++) {
    const text = clue(i);
    if (!text) run++;
    if (run && (text || run === maxRun || i === size - 1)) {
      result += String.fromCharCode(122 - maxRun + run);
      run = 0;
    }
    if (text) {
      result += text;
      i += skip(i);
    }
  }
  return result;
}

function writeCounts(values: number[]) {
  const step = (i: number) => (values[i + 1] >= 0 ? 0 : values[i + 2] >= 0 ? 1 : 2);
  return writeSparse(
    values.length,
    20,
    (i) => (values[i] === absent ? "" : (values[i] + step(i) * 5).toString(16)),
    step,
  );
}
function writeArrows(arrows: Record<number, Arrow>, width: number, height: number, block: string) {
  return writeSparse(
    width * height,
    26,
    (i) => {
      const a = arrows[key(i, width)];
      if (!a) return "";
      return a === "block" ? block : String(1 + directions.indexOf(a.direction)) + a.count.toString(16);
    },
    () => 0,
  );
}

function readPearls({ body, width, height }: PlayerLink, grid: CustomGrid) {
  const size = width * height;
  if (!/^[0-9a-q]+$/.test(body) || body.length !== Math.ceil(size / 3))
    throw Error("The Masyu pearl data does not match the grid size.");
  let i = 0;
  for (const c of body) {
    const group = parseInt(c, 27);
    for (const weight of [9, 3, 1]) {
      const value = Math.floor(group / weight) % 3;
      if (value) {
        if (i >= size) throw Error("There is a pearl past the last cell.");
        grid.loops!.pearls![key(i, width)] = value === 1 ? "white" : "black";
      }
      i++;
    }
  }
}
function writePearls(values: number[]) {
  let body = "";
  for (let i = 0; i < values.length; i += 3)
    body += (values[i] * 9 + (values[i + 1] ?? 0) * 3 + (values[i + 2] ?? 0)).toString(27);
  return body;
}

// The player accepts zero loops if every non-clue cell can be shaded.
// Pencilshire requires one loop. Check the only differing assignment
// directly, without a second search or rejecting contradictory edits.
function checkLoopRequired(arrows: Record<number, Arrow>, width: number, height: number) {
  for (let i = 0; i < width * height; i++) {
    const id = key(i, width),
      a = arrows[id];
    if (!a) {
      if ((i % width > 0 && !arrows[id - 1]) || (i >= width && !arrows[id - 64])) return;
    } else if (
      a !== "block" &&
      ray(id, a.direction, width, height).filter((k) => !arrows[k]).length !== a.count
    )
      return;
  }
  throw Error(
    "This Yajilin layout allows a solution without a loop in the player. Pencilshire requires one loop.",
  );
}

export function writeLoopLink(grid: CustomGrid) {
  checkGrid(grid);
  const game = grid.loops;
  if (!game?.only || !grid.frame) throw Error("Choose Slitherlink, Masyu or Yajilin.");
  if (grid.holes.length) throw Error("The player needs a full rectangle without cutouts.");
  if (game.marks.length || Object.keys(game.yajilin?.marks ?? {}).length)
    throw Error("The player cannot include fixed segments or shading. Use intentions for private marks.");
  const { width, height } = grid.frame;
  const link = { width, height, flag: "" };
  const y = game.yajilin;
  if (y) {
    checkLoopRequired(y.arrows, width, height);
    return writeLink({
      ...link,
      id: "yajilin",
      flag: y.plainArrows ? "" : "b",
      body: writeArrows(y.arrows, width, height, y.plainArrows ? "0." : "+"),
    });
  }
  if (game.pearls) {
    const pearls = game.pearls;
    const values = Array.from({ length: width * height }, (_, i) => {
      const color = pearls[key(i, width)];
      return !color ? 0 : color === "white" ? 1 : 2;
    });
    return writeLink({ ...link, id: "mashu", body: writePearls(values) });
  }
  const values = Array.from({ length: width * height }, (_, i) => game.numbers[key(i, width)] ?? absent);
  return writeLink({ ...link, id: "slither", body: writeCounts(values) });
}

export function readLoopLink(link: PlayerLink) {
  const { id, flag, width, height } = link;
  const preset = id === "slither" ? "slitherlink" : id === "mashu" ? "masyu" : "yajilin";
  if (flag && !(preset === "yajilin" && flag === "b"))
    throw Error(`The ${id} option “${flag}” is not supported.`);
  const grid = framedGrid(preset, width, height),
    game = grid.loops!;
  if (game.yajilin && !flag) game.yajilin.plainArrows = true;
  if (game.pearls) readPearls(link, grid);
  else readSparse(link, grid);
  if (game.yajilin) checkLoopRequired(game.yajilin.arrows, width, height);
  grid.puzzLinkSource = writeLink(link);
  checkGrid(grid);
  const clues = Object.keys(game.yajilin?.arrows ?? game.pearls ?? game.numbers).length;
  return { kind: "grid" as const, grid, width, height, name: presets[preset], clues };
}
