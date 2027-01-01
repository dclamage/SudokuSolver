import { type PenpaData, record } from "./penpa-data.js";
import { parseTapa } from "./tapa.js";
import { fieldRules } from "./field-rules.js";
import { standalone } from "./fields.js";
import { validate, type Puzzle } from "./model.js";

export type PenpaKind = "stars" | "tapa" | "lits";

export function entries(data: PenpaData, key: string) {
  const layer = data.q[key];
  if (layer === undefined) return [];
  if (!record(layer)) throw Error("Unrecognized Penpa drawing layer.");
  return Object.entries(layer);
}
export function guard(data: PenpaData, supported: string[]) {
  for (const [key, obj] of Object.entries(data.q)) {
    if (supported.includes(key) || ["command_redo", "command_undo", "command_replay"].includes(key)) continue;
    if (obj === null || ((Array.isArray(obj) || record(obj)) && !Object.keys(obj).length)) continue;
    throw Error("This drawing includes additional marks. Only standard puzzles are supported.");
  }
}

// Penpa's corner at the top left of a center is one row and column
// earlier in the second plane of the padded square lattice.
export function areas(data: PenpaData, styles = [21]) {
  const { n, stride, plane, origin } = data;
  const corner = origin + plane - stride - 1;
  const walls = new Map<number, [number, number]>();
  const key = (i: number, j: number) => Math.min(i, j) * n * n + Math.max(i, j);
  for (const [edge, style] of entries(data, "lineE")) {
    if (style === 80) continue;
    if (!/^\d+,\d+$/.test(edge) || typeof style !== "number" || !styles.includes(style)) throw Error("Use ordinary region borders along grid edges.");
    const [u, v] = edge
      .split(",")
      .map(Number)
      .sort((a, b) => a - b);
    const x = (u - corner) % stride,
      y = Math.floor((u - corner) / stride);
    const vertical = v - u === stride;
    if (
      (!vertical && v - u !== 1) ||
      x < 0 ||
      y < 0 ||
      x > (vertical ? n : n - 1) ||
      y > (vertical ? n - 1 : n)
    )
      throw Error("A border does not follow a side of the active grid.");
    if (vertical ? x === 0 || x === n : y === 0 || y === n) continue;
    const j = y * n + x,
      i = j - (vertical ? 1 : n);
    walls.set(key(i, j), [i, j]);
  }
  const regions: number[] = Array(n * n).fill(-1);
  let count = 0;
  for (let i = 0; i < regions.length; i++) {
    if (regions[i] !== -1) continue;
    const queue = [i];
    regions[i] = count;
    for (const at of queue) {
      for (const next of [at - 1, at + 1, at - n, at + n]) {
        if (
          regions[next] !== -1 ||
          (Math.abs(at - next) === 1 && Math.floor(at / n) !== Math.floor(next / n)) ||
          walls.has(key(at, next))
        )
          continue;
        regions[next] = count;
        queue.push(next);
      }
    }
    count++;
  }
  for (const [a, b] of walls.values())
    if (regions[a] === regions[b])
      throw Error("A border ends inside a region. Close every region before importing.");
  return { regions, count };
}

export function hasTapaWildcards(data: PenpaData) {
  return entries(data, "number").some(
    ([, v]) => Array.isArray(v) && v[2] === "4" && String(v[0]).includes("?"),
  );
}
function tapaClues(data: PenpaData, p: Puzzle, positiveRuns: boolean) {
  guard(data, ["number"]);
  const f = p.field!;
  for (const [pos, raw] of entries(data, "number")) {
    const i = data.cell(Number(pos));
    if (!positiveRuns && Array.isArray(raw) && String(raw[0]).includes("?"))
      throw Error("Question-mark Tapa clues need a rule. Confirm that each ? stands for one positive run.");
    if (
      !/^\d+$/.test(pos) ||
      i < 0 ||
      f.clues[i] ||
      !Array.isArray(raw) ||
      raw[2] !== "4" ||
      raw[1] !== 1 ||
      typeof raw[0] !== "string" ||
      !/^(?:0|[1-8?]{1,4})$/.test(raw[0])
    )
      throw Error("Use standard Tapa numbers or positive run wildcards on cells.");
    const value = parseTapa(raw[0]);
    if (value === undefined) throw Error("A Tapa clue cannot fit in an eight-cell ring.");
    f.clues[i] = value;
  }
  if (!f.clues.some(Boolean)) throw Error("No standard Tapa numbers found in this drawing.");
}

// The legend is a drawing of one star regardless of its numeric quota.
// The number is on the right-edge plane, one row above the active grid.
export function penpaSettings(data: PenpaData): { kind: PenpaKind; quota?: number; roomsOnly?: boolean } {
  const numbers = entries(data, "number");
  const symbols = entries(data, "symbol");
  if (!entries(data, "lineE").length && !symbols.length) return { kind: "tapa" };
  // Borders alone can describe several games. Offer a choice without
  // reading the answer key to decide how to interpret the question.
  if (!numbers.length && !symbols.length) {
    const lits = /\blits\b/i.test(data.title + " " + data.instructions) || areas(data).count !== data.n;
    return { kind: lits ? "lits" : "stars", roomsOnly: true };
  }
  const { stride, plane, origin, n } = data;
  const legend = origin - stride + n - 1;
  if (symbols.length) {
    const [id, symbol] = symbols[0];
    if (symbols.length !== 1 || Number(id) !== legend || !Array.isArray(symbol) || symbol[1] !== "star")
      throw Error("Only a Star Battle quota legend is supported outside the grid.");
  }
  if (!numbers.length) return { kind: "stars" };
  const [id, num] = numbers[0];
  if (
    numbers.length !== 1 ||
    Number(id) !== 3 * plane + legend - 1 ||
    !Array.isArray(num) ||
    num[2] !== "1" ||
    !/^[1-8]$/.test(String(num[0]))
  )
    throw Error("The Star Battle quota must be a single number next to the star above the grid.");
  return { kind: "stars", quota: Number(num[0]) };
}

function starClues(data: PenpaData, p: Puzzle, stars?: number) {
  guard(data, ["lineE", "number", "symbol", "surface", "deletelineE"]);
  const f = p.field!;
  if (f.kind !== "stars") throw Error("Choose Star Battle.");
  const { regions, count } = areas(data);
  if (count !== data.n) throw Error(`Found ${count} regions. Star Battle on this grid needs ${data.n}.`);
  if (!stars || !Number.isInteger(stars) || stars < 1 || stars > Math.ceil(data.n / 2))
    throw Error("Choose a star count for each row, column and region.");
  p.regions = regions;
  f.count = stars;
}

function litsClues(data: PenpaData, p: Puzzle) {
  guard(data, ["lineE", "surface"]);
  const f = p.field!;
  if (f.kind !== "lits") throw Error("Choose LITS.");
  const { regions, count } = areas(data);
  const sizes = new Uint16Array(count);
  for (const id of regions) sizes[id]++;
  if (sizes.some((n) => n < 4)) throw Error("Each LITS room needs at least four cells.");
  const colored = new Uint16Array(count);
  for (const [pos, style] of entries(data, "surface")) {
    const i = data.cell(Number(pos));
    if (i < 0 || style !== 5) throw Error("Only decorative whole-room shading can be left out of LITS.");
    colored[regions[i]]++;
  }
  if (colored.some((n, i) => n !== 0 && n !== sizes[i]))
    throw Error("Partial room shading may be a clue. Remove it before importing standard LITS.");
  f.areas = regions;
}

// A solution key is only an independent check on the conversion. It does
// not supply givens, choose rules or prove that the solution is unique.
export function checkAnswer(data: PenpaData, p: Puzzle) {
  const { answer, n } = data;
  if (answer === undefined) return false;
  const field = p.field!;
  const star = field.kind === "stars";
  const mines = field.kind === "mines";
  const slot = star || mines ? 5 : 0;
  if (
    !Array.isArray(answer) ||
    answer.length !== 6 ||
    answer.some((a, j) => !Array.isArray(a) || (j !== slot && a.length)) ||
    (!mines && !answer[slot].length)
  )
    throw Error("This link uses additional or unsupported answer checks.");
  const b = new Uint16Array(n * n).fill(2);
  for (const value of answer[slot]) {
    const match = (mines ? /^(\d+),4I$/ : star ? /^(\d+),1E$/ : /^(\d+)$/).exec(String(value));
    const i = match ? data.cell(Number(match[1])) : -1;
    if (i < 0 || b[i] === 1) throw Error("The answer key has invalid or repeated cells.");
    b[i] = 1;
  }
  if (
    field.clues.some((v, i) => v && b[i] !== (v === 1 ? 1 : 2)) ||
    !fieldRules(p, field).every((rule) => rule.filter(b))
  )
    throw Error("The embedded answer fails these rules. Check the puzzle type and settings.");
  return true;
}

export function penpaLayout(
  data: PenpaData,
  stars?: number,
  roomsAs?: "stars" | "lits",
  positiveRuns = false,
) {
  const settings = penpaSettings(data);
  const kind = settings.roomsOnly && roomsAs ? roomsAs : settings.kind;
  const p = standalone(kind, data.n);
  if (data.title) p.title = data.title.slice(0, 100);
  p.author = data.author.slice(0, 100);
  const ignored: string[] = [];
  if (kind === "tapa") tapaClues(data, p, positiveRuns);
  else {
    if (kind === "lits") litsClues(data, p);
    else starClues(data, p, settings.quota ?? stars);
    if (entries(data, "surface").length) ignored.push("shading");
    if (entries(data, "lineE").some(([, style]) => style === 80)) ignored.push("decorative lines");
    if (entries(data, "deletelineE").length) ignored.push("frame overrides");
  }
  validate(p);
  const checked = checkAnswer(data, p);
  return { p, checked, ignored };
}
