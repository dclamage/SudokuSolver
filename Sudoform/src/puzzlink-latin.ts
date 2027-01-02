import { blank, enabled, negativeValues, range, validate, type Puzzle } from "./model.js";
import {
  absent,
  readCircles,
  readNumbers,
  writeCircles,
  writeLink,
  writeNumbers,
  writeSparse,
  type PlayerLink,
} from "./puzzlink-codec.js";

const names = { kropki: "Kropki", minarism: "Minarism", skyscrapers: "Skyscrapers" };
type LatinGenre = keyof typeof names;
export function latinGenre(id: string): LatinGenre | undefined {
  if (id === "skyscraper" || id === "building") return "skyscrapers";
  if (id === "kropki" || id === "minarism" || id === "skyscrapers") return id;
}

// Border streams visit all left/right pairs in row order, then all
// up/down pairs. Keep direction separate from the edge address.
function endpoints(n: number, i: number) {
  const split = n * (n - 1);
  if (i >= split) return [i - split, i - split + n];
  const a = i + Math.floor(i / (n - 1));
  return [a, a + 1];
}
function edgeIndex(n: number, a: number, b: number) {
  const first = Math.min(a, b);
  return Math.abs(a - b) === 1 ? first - Math.floor(first / n) : n * (n - 1) + first;
}
// Outside cells are ordered top, bottom, left, right. In each band
// the clue positions increase in reading order, even on the far side.
function sightLine(n: number, index: number) {
  const band = Math.floor(index / n),
    pos = index % n;
  const start = [pos, n * (n - 1) + pos, n * pos, n * pos + n - 1][band];
  const step = [n, -n, 1, -1][band];
  return range(n).map((i) => start + i * step);
}
function readViews(q: Puzzle, body: string) {
  const n = q.n;
  const { values, cursor } = readNumbers(body, 4 * n);
  if (!/^[0-9a-z-]+$/.test(body.slice(0, cursor)))
    throw Error("Use a numbered Skyscrapers clue or an empty margin.");
  values.forEach((value, i) => {
    if (value === absent) return;
    if (value < 1 || value > n) throw Error(`A view needs a height count from 1 to ${n}.`);
    q.elements.push({ kind: "sky", cells: sightLine(n, i), value });
  });
  if (cursor === body.length) return;
  const digits = readNumbers(body.slice(cursor), n * n);
  if (cursor + digits.cursor !== body.length) throw Error("Extra data after the Skyscrapers givens.");
  q.givens = digits.values.map((v) => {
    if (v === absent) return 0;
    if (v < 1 || v > n) throw Error(`Use a given height from 1 to ${n}.`);
    return v;
  });
}
function readComparisons(q: Puzzle, body: string) {
  const n = q.n,
    size = 2 * n * (n - 1);
  let i = 0;
  for (let j = 0; j < body.length; j++) {
    if (i >= size) throw Error("Extra data after the final edge.");
    const c = body[j];
    if (c >= "i" && c <= "z") {
      i += parseInt(c, 36) - 17;
      if (i > size) throw Error("A blank run goes past the last edge.");
      continue;
    }
    const cells = endpoints(n, i++);
    if (c === "g" || c === "h") {
      q.elements.push({ kind: "less", cells: c === "g" ? cells : cells.reverse() });
      continue;
    }
    const hex = c === "-" ? body.slice(j + 1, j + 3) : c;
    if (hex.length !== (c === "-" ? 2 : 1) || !/^[a-f0-9]+$/.test(hex))
      throw Error("Use a difference or inequality on each marked Minarism edge.");
    if (c === "-") j += 2;
    const value = parseInt(hex, 16);
    if (!value || value >= n) throw Error(`Use a difference from 1 to ${n - 1}.`);
    q.elements.push({ kind: "difference", cells, value });
  }
  if (i !== size) throw Error(`The link ends after ${i} of ${size} edges.`);
}

export function readLatinLink(link: PlayerLink, id: LatinGenre) {
  const { width: n, height, body } = link;
  if (link.flag) throw Error(`The ${id} option “${link.flag}” is not supported.`);
  if (n !== height || n < 4 || n > 16) throw Error("Choose a square Latin board of order 4–16.");
  const q = blank(n);
  q.houses = { rows: true, columns: true, regions: false };
  q.regions.fill(0);
  if (id === "skyscrapers") readViews(q, body);
  else if (id === "minarism") readComparisons(q, body);
  else {
    q.elements.push({ kind: "negativeRatio", cells: [] }, { kind: "negativeDifference", cells: [] });
    q.eitherDotColor = true;
    readCircles(body, 2 * n * (n - 1), "Kropki dot").forEach((value, i) => {
      if (value) q.elements.push({ kind: "dot", cells: endpoints(n, i), value });
    });
  }
  const name = names[id];
  q.title = `${name} · ${n}×${n}`;
  q.puzzLinkSource = writeLink({ ...link, id });
  return {
    kind: "puzzle" as const,
    puzzle: validate(q),
    name,
    width: n,
    height,
    latin: id,
    clues: q.elements.length - (id === "kropki" ? 2 : 0) + q.givens.filter(Boolean).length,
  };
}

function writeViews(q: Puzzle) {
  const n = q.n;
  const values = new Array<number>(4 * n).fill(absent);
  for (const e of q.elements) {
    if (e.kind !== "sky") throw Error("Skyscrapers supports only outside visibility clues and givens.");
    const [a, b] = e.cells,
      step = b - a;
    const i = step === n ? a % n : step === -n ? n + (a % n) : (step === 1 ? 2 : 3) * n + Math.floor(a / n);
    if (values[i] !== absent) throw Error("Use just one outside clue per view.");
    if (!e.value || e.value > n) throw Error(`A view needs a height count from 1 to ${n}.`);
    values[i] = e.value;
  }
  return (
    writeNumbers(values) + (q.givens.some(Boolean) ? writeNumbers(q.givens.map((v) => v || absent)) : "")
  );
}
function writeDots(q: Puzzle) {
  if (q.eitherDotColor === false)
    throw Error(
      "For Kropki, enable “Either dot color covers ratios and differences” in the negative rules. The player allows either color on 1–2.",
    );
  const dots = new Array<number>(2 * q.n * (q.n - 1)).fill(0);
  let ratio = 0,
    difference = 0;
  for (const e of q.elements) {
    if (e.kind === "negativeRatio" && negativeValues(e).join() === "2") ratio++;
    else if (e.kind === "negativeDifference" && negativeValues(e).join() === "1") difference++;
    else if (e.kind === "dot" && (e.value === 1 || e.value === 2)) {
      const i = edgeIndex(q.n, e.cells[0], e.cells[1]);
      if (dots[i]) throw Error("Use only one Kropki dot per edge.");
      dots[i] = e.value;
    } else throw Error("Kropki requires plain dots, a negative ratio of 2 and a negative difference of 1.");
  }
  if (ratio !== 1 || difference !== 1)
    throw Error(
      "Kropki requires both negative rules. Enable Negative ratio (2) and Negative difference (1).",
    );
  return writeCircles(dots);
}
function writeComparisons(q: Puzzle) {
  const codes = new Array<string>(2 * q.n * (q.n - 1)).fill("");
  for (const e of q.elements) {
    const [a, b] = e.cells,
      i = edgeIndex(q.n, a, b);
    if (codes[i]) throw Error("Minarism allows one clue per edge.");
    codes[i] = e.kind === "less" ? (a < b ? "g" : "h") : e.value!.toString(16);
  }
  return writeSparse(
    codes.length,
    18,
    (i) => codes[i],
    () => 0,
  );
}
export function latinBoard(q: Puzzle) {
  const h = enabled(q);
  return !q.field && h.rows && h.columns && !h.regions && new Set(q.regions).size === 1;
}
export function writeLatinLink(q: Puzzle) {
  const n = q.n;
  if (q.elements.some((e) => e.color || e.width || e.description || e.linked || e.library || e.label))
    throw Error("A player link cannot preserve custom clue styling or rules.");
  let id: LatinGenre;
  if (
    q.elements.some((e) => e.kind === "dot" || e.kind === "negativeRatio" || e.kind === "negativeDifference")
  )
    id = "kropki";
  else if (q.elements.length && q.elements.every((e) => e.kind === "difference" || e.kind === "less"))
    id = "minarism";
  else if (
    !q.elements.length &&
    !q.givens.some(Boolean) &&
    q.puzzLinkSource?.startsWith("https://puzz.link/p?minarism/")
  )
    id = "minarism";
  else if (q.elements.every((e) => e.kind === "sky")) id = "skyscrapers";
  else throw Error("This combination of Latin square constraints has no matching player format.");
  if (id !== "skyscrapers" && q.givens.some(Boolean))
    throw Error(`${names[id]} cannot carry given digits. Use private intentions or remove the givens.`);
  const body = id === "kropki" ? writeDots(q) : id === "minarism" ? writeComparisons(q) : writeViews(q);
  return writeLink({ id, width: n, height: n, body, flag: "" });
}
