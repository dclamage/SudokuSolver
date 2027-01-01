import type { PenpaData } from "./penpa-data.js";
import { entries, guard, checkAnswer } from "./penpa-layout.js";
import { standalone } from "./fields.js";
import { fieldRules } from "./field-rules.js";
import { identifyPiece } from "./pieces.js";
import { validate, type Puzzle } from "./model.js";

export function inventoryKind(data: PenpaData) {
  const symbols = entries(data, "symbol");
  if (symbols.some(([, v]) => Array.isArray(v) && v[1] === "battleship_G")) return "ships";
  if (symbols.some(([, v]) => Array.isArray(v) && v[1] === "square_S")) return "park";
}

function point(key: string, limit: number) {
  if (!/^(0|[1-9]\d*)$/.test(key) || +key >= limit) throw Error("Invalid piece coordinate.");
  return +key;
}

// Exterior drawings can be shifted by half a cell in either direction.
// All four Penpa planes share one doubled lattice outside the grid.
function outside(data: PenpaData, id: number) {
  const { plane, stride, origin, n } = data;
  const layer = Math.floor(id / plane),
    j = id % plane;
  const x = 2 * (j % stride) + Number(layer === 1 || layer === 3),
    y = 2 * Math.floor(j / stride) + Number(layer === 1 || layer === 2);
  const left = 2 * (origin % stride) - 1,
    top = 2 * Math.floor(origin / stride) - 1;
  if (x >= left && x <= left + 2 * n && y >= top && y <= top + 2 * n)
    throw Error("Keep the piece bank and labels outside the grid.");
  return y * 2 * stride + x;
}
function inventory(data: PenpaData, sea: boolean, clues: number[]) {
  const { stride, plane } = data;
  const fleet = new Map<number, number>(),
    squares = new Set<number>();
  const width = 2 * stride;
  for (const [key, v] of entries(data, "symbol")) {
    const id = point(key, 4 * plane),
      i = data.cell(id);
    if (!Array.isArray(v) || v.length !== 3 || v[2] !== 2 || !Number.isInteger(v[0]))
      throw Error("Unrecognized inventory symbol.");
    const code = v[0];
    if (sea) {
      if (v[1] !== "battleship_G" || code < 1 || code > 7)
        throw Error("Use standard ship segments and water.");
      if (i >= 0) clues[i] = [0, 3, 8, 4, 5, 6, 7, 2][code];
      else fleet.set(outside(data, id), code);
    } else if (i >= 0 && v[1] === "circle_S" && [1, 2, 8].includes(code)) clues[i] = code === 2 ? 1 : 2;
    else if (v[1] === "square_S" && code === 2) {
      squares.add(outside(data, id));
    } else throw Error("Use inside circles and an outside shape bank.");
  }
  const pieces: string[] = [];
  for (const [id, code] of fleet) {
    if (code === 1) pieces.push("I1");
    else if (code === 3) {
      let next = id + 2;
      while (fleet.get(next) === 2) {
        fleet.delete(next);
        next += 2;
      }
      if (fleet.get(next) !== 5 || Math.floor(next / width) !== Math.floor(id / width))
        throw Error("Draw each ship horizontally in the fleet.");
      fleet.delete(next);
      pieces.push("I" + ((next - id) / 2 + 1));
    } else throw Error("Use separate ships in the fleet outside the grid.");
  }
  for (const start of squares) {
    const cells = [start];
    squares.delete(start);
    for (const i of cells) {
      if (cells.length > 16) throw Error("A single piece can have up to 16 cells.");
      for (const j of [i - width, i + width, i - 1, i + 1]) {
        if (Math.abs((i % width) - (j % width)) > 1) continue;
        if (squares.delete(j)) cells.push(j);
      }
    }
    const top = Math.min(...cells.map((i) => Math.floor(i / width))),
      left = Math.min(...cells.map((i) => i % width));
    const rows = Array.from({ length: cells.length }, () => ".".repeat(cells.length).split(""));
    for (const j of cells) rows[Math.floor(j / width) - top][(j % width) - left] = "#";
    const shape = identifyPiece(rows.map((r) => r.join("")).join("/"));
    if (!shape) throw Error("Unrecognized piece drawing.");
    pieces.push(shape);
  }
  if (!pieces.length) throw Error("Include the piece bank outside the grid.");
  return pieces;
}

function checkFleet(data: PenpaData, p: Puzzle) {
  const a = data.answer,
    f = p.field!;
  if (a === undefined) return false;
  if (!Array.isArray(a) || a.length !== 2 || !a.every(Array.isArray))
    throw Error("Unsupported ship answer check.");
  const [full, added] = a.map((list) => {
    const b = new Uint16Array(p.n * p.n).fill(2);
    for (const key of list) {
      const i = typeof key === "string" ? data.cell(point(key, data.plane)) : -1;
      if (i < 0 || b[i] === 1) throw Error("A ship answer has an invalid or repeated position.");
      b[i] = 1;
    }
    return b;
  });
  if (
    f.clues.some((v, i) => (v ? full[i] !== (v === 2 ? 2 : 1) || added[i] !== 2 : full[i] !== added[i])) ||
    !fieldRules(p, f).every((r) => r.filter(full))
  )
    throw Error("This answer fails the ship clues or fleet check.");
  return true;
}

export function penpaPieces(data: PenpaData, kind: "ships" | "park", surface?: "clear" | "art") {
  guard(data, kind === "park" ? ["symbol", "number", "surface"] : ["symbol", "number"]);
  const { n, stride, origin } = data,
    p = standalone(kind, n),
    f = p.field!;
  if (f.kind !== "ships" && f.kind !== "park") throw Error("Choose an inventory puzzle.");
  if (data.title) p.title = data.title.slice(0, 100);
  p.author = data.author.slice(0, 100);
  f.pieces = inventory(data, kind === "ships", f.clues);
  for (const [key, v] of entries(data, "number")) {
    const j = point(key, f.kind === "park" ? 4 * data.plane : data.plane);
    if (!Array.isArray(v) || v.length !== 3 || typeof v[0] !== "string")
      throw Error("Unrecognized inventory label.");
    if (f.kind === "park") {
      outside(data, j);
      if (v[1] !== 4 || v[2] !== "5" || !/^[A-Z0-9]$/.test(v[0]))
        throw Error("Use only piece names outside the grid.");
      continue;
    }
    const x = (j % stride) - (origin % stride),
      y = Math.floor(j / stride) - Math.floor(origin / stride);
    const i = x === n && y >= 0 && y < n ? y : y === n && x >= 0 && x < n ? n + x : -1;
    if (i < 0 || ![1, 3].includes(v[1]) || v[2] !== "1" || !/^(0|[1-9]\d*)$/.test(v[0]) || +v[0] > n)
      throw Error("Place totals to the right and below the grid.");
    f.totals[i] = +v[0];
  }
  const marks: number[] = [];
  for (const [key, v] of entries(data, "surface")) {
    const i = data.cell(point(key, data.plane));
    if (!surface || i < 0 || f.clues[i] || v !== 4)
      throw Error("Choose how to treat the gray cells in this drawing.");
    if (surface === "clear") f.clues[i] = 2;
    else marks.push(i);
  }
  if (marks.length) p.elements.push({ kind: "shade", cells: marks, color: "#d3d3d3" });
  validate(p);
  return { p, checked: kind === "ships" ? checkFleet(data, p) : checkAnswer(data, p) };
}
