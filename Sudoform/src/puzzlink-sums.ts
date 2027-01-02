import { checkGrid, framedGrid, presets, type CustomGrid } from "./custom-grid.js";
import { coordKey } from "./grid-geometry.js";
import { sumKey, type SumAxis, type SumKind } from "./cross-sums.js";
import { writeLink, type PlayerLink } from "./puzzlink-codec.js";

// Both genres use single-character totals 1–45, but reserve different
// codes for empty positions and have different maximum blank runs.
function sumCode(n: number) {
  return n <= 19 ? n.toString(36) : String.fromCharCode(65 + n - 20);
}
function value(code: string) {
  if (/^[0-9a-j]$/.test(code)) return parseInt(code, 36);
  if (/^[A-Z]$/.test(code)) return code.charCodeAt(0) - 45;
  throw Error("Invalid or missing sum in this player link.");
}

export function readSumLink(input: PlayerLink, id: SumKind) {
  const { body, flag, width, height } = input;
  if (flag) throw Error("Unsupported sum puzzle option.");
  const grid = framedGrid(id, width, height);
  const sums = grid.sums!;
  const split = id === "kakuro";
  let pos = 0;
  function take(row: number, col: number, axis: SumAxis, c: string) {
    if (split && c === "-") return;
    sums.totals[sumKey(row, col, axis)] = !split && c === "_" ? -1 : value(c);
  }
  const size = width * height;
  for (let i = 0; i < size;) {
    const c = body[pos++];
    if (!c) throw Error("The link ends before the last cell.");
    if (c >= "k" && c <= "z") {
      i += parseInt(c, 36) - (split ? 19 : 18);
      if (i > size) throw Error("Too many blank cells in this link.");
      continue;
    }
    const row = Math.floor(i / width),
      col = i % width;
    i++;
    if (!split && c === ".") continue;
    grid.holes.push(coordKey(row, col));
    if (split) {
      if (c === ".") continue;
      take(row, col, "down", c);
      take(row, col, "across", body[pos++]);
    } else if (c !== "+") take(row, col, "around", c);
  }
  if (split) {
    const blocks = new Set(grid.holes);
    for (let x = 0; x < width; x++) if (!blocks.has(coordKey(0, x))) take(-1, x, "down", body[pos++]);
    for (let y = 0; y < height; y++) if (!blocks.has(coordKey(y, 0))) take(y, -1, "across", body[pos++]);
  }
  if (pos !== body.length) throw Error("Unexpected data after the sums.");
  grid.puzzLinkSource = writeLink(input);
  checkGrid(grid);
  return {
    kind: "grid" as const,
    grid,
    width,
    height,
    name: presets[id],
    clues: Object.values(sums.totals).filter(Boolean).length,
  };
}

export function writeSumLink(q: CustomGrid) {
  const { holes, width, height } = checkGrid(q);
  const { kind, totals } = q.sums!;
  if (q.clues.length || Object.keys(q.givens).length)
    throw Error("The player cannot include extra givens or drawn rules on this sum grid.");
  const split = kind === "kakuro";
  const code = (r: number, c: number, axis: SumAxis) => {
    const v = totals[sumKey(r, c, axis)];
    return v === undefined ? (split ? "-" : "+") : v < 0 ? "_" : sumCode(v);
  };
  let body = "",
    blanks = 0;
  function flush() {
    if (blanks) body += !split && blanks === 1 ? "." : (blanks + (split ? 19 : 18)).toString(36);
    blanks = 0;
  }
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (!holes.has(coordKey(y, x))) {
        if (++blanks === (split ? 16 : 17)) flush();
        continue;
      }
      flush();
      if (split) {
        const pair = code(y, x, "down") + code(y, x, "across");
        body += pair === "--" ? "." : pair;
      } else body += code(y, x, "around");
    }
  flush();
  if (split) {
    for (let x = 0; x < width; x++) if (!holes.has(coordKey(0, x))) body += code(-1, x, "down");
    for (let y = 0; y < height; y++) if (!holes.has(coordKey(y, 0))) body += code(y, -1, "across");
  }
  return writeLink({ id: kind, width, height, body, flag: "" });
}
