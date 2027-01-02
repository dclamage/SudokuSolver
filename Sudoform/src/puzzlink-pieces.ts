import { fieldTitles, standalone, type Field } from "./fields.js";
import { validate, type Puzzle } from "./model.js";
import { identifyPiece, pentominoes, piecePattern, pieceSize, tetrominoes } from "./pieces.js";
import {
  absent,
  playerLink,
  readBits,
  readCircles,
  readNumbers,
  writeBits,
  writeCircles,
  writeLink,
  writeNumbers,
  type PlayerLink,
} from "./puzzlink-codec.js";

type Bank = Field & { kind: "ships" | "park" };
const fleet = (k: number) =>
  Array.from({ length: k }, (_, i) => Array<string>(k - i).fill("I" + (i + 1))).flat();
const fleets = new Map([
  ["c", fleet(3)],
  ["d", fleet(4)],
  ["e", fleet(5)],
]);
const parks = new Map([
  ["t", tetrominoes],
  ["d", tetrominoes.flatMap((v) => [v, v])],
  ["p", pentominoes],
]);
// Player order is water, north, south, west, east, middle, submarine.
const parts = [2, 5, 7, 4, 6, 8, 3];
const flip = (x: number) => (x ? 3 - x : 0);
const swapMargins = (a: number[], n: number) => [...a.slice(n), ...a.slice(0, n)];

function readPiece(code: string, n: number) {
  if (!/^[1-9a-g]{2}[0-9a-v]+$/.test(code)) throw Error("Invalid piece dimensions or shape.");
  const w = parseInt(code[0], 36),
    h = parseInt(code[1], 36);
  if (w > n || h > n) throw Error("A piece is wider or taller than the board.");
  const bits = readBits(code.slice(2), w * h, "piece", true);
  const rows = Array.from({ length: h }, (_, i) =>
    bits
      .slice(i * w, (i + 1) * w)
      .map((v) => (v ? "#" : "."))
      .join(""),
  );
  if (
    rows.some((row) => !row.includes("#")) ||
    !rows.some((row) => row[0] === "#") ||
    !rows.some((row) => row[w - 1] === "#")
  )
    throw Error("Remove empty padding around each piece.");
  const name = identifyPiece(rows.join("/"));
  if (!name) throw Error("Each piece needs 1–16 cells connected through sides.");
  return name;
}

function writePiece(name: string, n: number) {
  const rows = piecePattern(name)!.split("/");
  const w = Math.max(...rows.map((row) => row.length));
  if (w > n || rows.length > n) throw Error("A piece is wider or taller than the board.");
  const bits = rows.flatMap((row) => Array.from(row.padEnd(w, "."), (v) => (v === "#" ? 1 : 0)));
  return w.toString(36) + rows.length.toString(36) + writeBits(bits, true);
}

function readBank(suffix: string, n: number, sea: boolean) {
  const [count, ...codes] = suffix.split("/");
  if (count === "") {
    const pieces = (sea ? fleets : parks).get(codes[0]);
    if (!pieces || codes.length !== 1)
      throw Error(
        sea ? "Choose a nonempty fleet of straight ships." : "Choose a supported, nonempty shape bank.",
      );
    return pieces.slice();
  }
  if (!/^[1-9]\d{0,2}$/.test(count) || Number(count) !== codes.length || codes.length > n * n)
    throw Error("The number of pieces does not match the inventory.");
  const pieces = codes.map((code) => readPiece(code, n));
  if (sea && pieces.some((name) => !name.startsWith("I"))) throw Error("Battleships needs straight ships.");
  return pieces;
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i]);
function writeBank(q: Puzzle, f: Bank) {
  const sea = f.kind === "ships";
  const { pieces } = f;
  // Keep the setter's orientation and ordering in custom inventory strips.
  // A source link is provenance, so check its bank independently before reuse.
  if (q.puzzLinkSource) {
    try {
      const origin = playerLink(q.puzzLinkSource);
      const suffix = origin.body.slice(origin.body.indexOf("/") + 1);
      if (
        origin.id === (sea ? "battleship" : "statuepark") &&
        origin.body.includes("/") &&
        same(readBank(suffix, q.n, sea), pieces)
      )
        return suffix;
    } catch {
      /* An unrelated source does not affect current clues. */
    }
  }
  for (const [key, bank] of sea ? fleets : parks) if (same(bank, pieces)) return "/" + key;
  return [pieces.length, ...pieces.map((name) => writePiece(name, q.n))].join("/");
}

export function readPieceLink(input: PlayerLink) {
  const { width: n, height, body, flag } = input;
  if (flag) throw Error("Unsupported piece option.");
  if (n !== height || n < 4 || n > 16) throw Error("Choose a square grid with 4 to 16 cells per side.");
  const sep = body.indexOf("/");
  if (sep < 0) throw Error("Include the piece inventory in this link.");
  const sea = input.id === "battleship";
  const q = standalone(sea ? "ships" : "park", n);
  const f = q.field as Bank;
  f.pieces = readBank(body.slice(sep + 1), n, sea);
  // Only a 4×4 can be covered by one of our 1–16 cell pieces.
  if (f.kind === "park" && n === 4) f.allowFull = true;
  let clues = 0;
  const data = body.slice(0, sep);
  if (data && f.kind === "ships") {
    const outside = readNumbers(data, n * 2);
    if (outside.values.some((v) => v < absent || v > n))
      throw Error("Use totals from zero to the grid size, or leave them blank.");
    f.totals = swapMargins(outside.values, n);
    clues = f.totals.filter((v) => v !== absent).length;
    const cells = readNumbers(data.slice(outside.cursor), n * n);
    if (cells.cursor + outside.cursor !== data.length) throw Error("Unexpected data after ship parts.");
    f.clues = cells.values.map((v) => {
      if (v === absent) return 0;
      if (!parts[v]) throw Error("Unsupported ship part.");
      return parts[v];
    });
  } else if (data) f.clues = readCircles(data, n * n, "Statue Park").map(flip);
  clues += f.clues.filter(Boolean).length;
  const name = fieldTitles[f.kind];
  q.title = `${name} · ${n}×${n}`;
  q.puzzLinkSource = writeLink(input);
  return { kind: "puzzle" as const, puzzle: validate(q), name, width: n, height: n, clues };
}

export function writePieceLink(q: Puzzle, f: Bank) {
  const n = q.n;
  let data = "";
  if (f.kind === "park") {
    if (!f.allowFull && f.pieces.length === 1 && pieceSize(f.pieces[0]) === n * n)
      throw Error("Allow a piece to cover the whole grid to match the player.");
    data = writeCircles(f.clues.map(flip));
  } else {
    data = writeNumbers(swapMargins(f.totals, n));
    data += writeNumbers(
      f.clues.map((v) => {
        if (!v) return absent;
        if (v === 1) throw Error("Replace each generic Ship dot with a specific part or water.");
        return parts.indexOf(v);
      }),
    );
  }
  return writeLink({
    id: f.kind === "ships" ? "battleship" : "statuepark",
    width: n,
    height: n,
    body: data + "/" + writeBank(q, f),
    flag: "",
  });
}
