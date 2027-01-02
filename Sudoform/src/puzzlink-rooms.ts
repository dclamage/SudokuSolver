import { standalone, fieldTitles, type Field } from "./fields.js";
import { rooms } from "./lits.js";
import { blank, enabled, validate, type Puzzle } from "./model.js";
import { absent, question, readNumbers, writeLink, writeNumbers, type PlayerLink } from "./puzzlink-codec.js";

export const roomGenres = ["starbattle", "lits", "aqre", "factors"] as const;
type RoomGenre = (typeof roomGenres)[number];
export function roomGenre(id: string): id is RoomGenre {
  return roomGenres.some((g) => g === id);
}

// The two axes have independent padding. A room is discovered in row
// order, but its printed number goes at the top of its leftmost column.
export function roomAnchor(width: number, cells: number[]) {
  let first = cells[0];
  for (const i of cells)
    if (i % width < first % width || (i % width === first % width && i < first)) first = i;
  return first;
}

function checkSize(width: number, height: number) {
  if (![width, height].every((n) => Number.isInteger(n) && n >= 2 && n <= 16))
    throw Error("Use room dimensions between 2 and 16.");
}
export function writeBorders(width: number, height: number, labels: number[]) {
  if (labels.length !== width * height) throw Error("Use one room label per cell.");
  return writeWalls(width, height, (i, j) => labels[i] !== labels[j]);
}

// Fillomino permits individual wall segments. Room puzzles add a
// consistency check that every wall separates two distinct components.
export function writeWalls(width: number, height: number, wall: (i: number, j: number) => boolean) {
  checkSize(width, height);
  let text = "";
  for (const step of [1, width]) {
    let bits = 0,
      weight = 16;
    for (let i = 0; i < width * height - step; i++) {
      if (step === 1 && i % width === width - 1) continue;
      if (wall(i, i + step)) bits |= weight;
      weight >>= 1;
      if (!weight) {
        text += bits.toString(32);
        bits = 0;
        weight = 16;
      }
    }
    if (weight !== 16) text += bits.toString(32);
  }
  return text;
}

export function readWalls(body: string, width: number, height: number) {
  checkSize(width, height);
  const count = width * height;
  const right = new Uint8Array(count),
    down = new Uint8Array(count);
  let cursor = 0;
  for (const step of [1, width]) {
    let bits = 0,
      weight = 0;
    for (let i = 0; i < count - step; i++) {
      if (step === 1 && i % width === width - 1) continue;
      if (!weight) {
        const c = body[cursor++];
        if (!c || !/^[0-9a-v]$/.test(c)) throw Error("Missing or invalid room borders.");
        bits = parseInt(c, 32);
        weight = 16;
      }
      (step === 1 ? right : down)[i] = bits & weight;
      weight >>= 1;
    }
    if (weight && bits & ((weight << 1) - 1)) throw Error("Unexpected marks past the room borders.");
  }
  return { right, down, cursor };
}
export function readBorders(body: string, width: number, height: number) {
  const { right, down, cursor } = readWalls(body, width, height);
  const count = width * height;
  const labels = new Array<number>(count).fill(-1);
  const groups: number[][] = [];
  for (let i = 0; i < count; i++) {
    if (labels[i] >= 0) continue;
    const id = groups.length;
    const queue = [i];
    labels[i] = id;
    const add = (j: number) => {
      if (labels[j] < 0) {
        labels[j] = id;
        queue.push(j);
      }
    };
    for (const k of queue) {
      if (k % width && !right[k - 1]) add(k - 1);
      if (k % width !== width - 1 && !right[k]) add(k + 1);
      if (k >= width && !down[k - width]) add(k - width);
      if (k + width < count && !down[k]) add(k + width);
    }
    groups.push(queue.sort((a, b) => a - b));
  }
  if (writeBorders(width, height, labels) !== body.slice(0, cursor))
    throw Error("A wall ends inside a room. Close or remove the partial wall before importing.");
  return { labels, groups, cursor };
}

export function readRoomLink(link: PlayerLink, id: RoomGenre) {
  const { width: n, height, body } = link;
  if (n !== height || n < 4 || n > 16) throw Error("Choose a square room puzzle from 4×4 to 16×16.");
  const prefix = id === "starbattle" ? /^(\d{1,2})\//.exec(body) : undefined;
  const stars = Number(prefix?.[1]);
  if (id === "starbattle" && (!stars || stars > Math.ceil(n / 2)))
    throw Error("Choose a valid number of stars per room.");
  const data = body.slice(prefix?.[0].length ?? 0);
  const { labels, groups, cursor } = readBorders(data, n, n);
  const numeric = id === "aqre" || id === "factors";
  const read = numeric ? readNumbers(data.slice(cursor), groups.length) : undefined;
  if (cursor + (read?.cursor ?? 0) !== data.length) throw Error("Extra data after the room puzzle.");
  if (read?.values.includes(question))
    throw Error("An unnumbered question mark cannot be represented by a blank room.");
  const kind = id === "starbattle" ? "stars" : id;
  const q = kind === "factors" ? blank(n) : standalone(kind, n);
  const f = q.field;
  if (f?.kind === "stars") {
    if (groups.length !== n)
      throw Error(`A ${n}×${n} Star Battle needs ${n} regions. This link has ${groups.length}.`);
    q.regions = labels;
    f.count = stars;
  } else if (f?.kind === "lits" || f?.kind === "aqre") {
    f.areas = labels;
    if (f.kind === "aqre") groups.forEach((cells, i) => (f.counts[roomAnchor(n, cells)] = read!.values[i]));
  } else {
    q.houses = { rows: true, columns: true, regions: false };
    q.regions.fill(0);
    q.elements = groups.map((cells, i) => {
      const value = read!.values[i];
      if (value === 0) throw Error("A numbered factor room needs a positive product.");
      return value === absent
        ? { kind: "tomtom", cells, label: "" }
        : { kind: "tomtom", cells, operation: "*", value };
    });
  }
  const name = kind === "factors" ? "Rooms of Factors" : fieldTitles[kind];
  q.title = `${name} · ${n}×${n}`;
  q.puzzLinkSource = writeLink(link);
  return {
    kind: "puzzle" as const,
    puzzle: validate(q),
    name,
    width: n,
    height,
    rooms: groups.length,
    clues: read ? read.values.filter((v) => v !== absent).length : 0,
  };
}

export function alignedAqre(n: number, f: Field & { kind: "aqre" }, groups = rooms(n, f.areas)) {
  const counts = f.counts.slice();
  let moved = 0;
  for (const cells of groups) {
    const marked = cells.filter((i) => f.counts[i] >= 0);
    if (marked.length !== 1) continue;
    const at = marked[0];
    const to = roomAnchor(n, cells);
    if (at === to) continue;
    moved++;
    counts[to] = counts[at];
    counts[at] = -1;
  }
  return { counts, moved };
}

function roomLink(id: RoomGenre, n: number, labels: number[], numbers?: number[], stars?: number) {
  const body =
    (stars ? stars + "/" : "") + writeBorders(n, n, labels) + (numbers ? writeNumbers(numbers) : "");
  return writeLink({ id, width: n, height: n, body, flag: "" });
}

export function writeRoomLink(q: Puzzle, f: Field & { kind: "stars" | "lits" | "aqre" }) {
  const n = q.n;
  if (f.clues.some(Boolean)) throw Error("Remove fixed layout marks or make them private intentions.");
  if (f.kind === "stars") {
    if (!f.regions) throw Error("Turn on the star count in each region.");
    if (rooms(n, q.regions).length !== n || new Set(q.regions).size !== n)
      throw Error("Every Star Battle region must be connected through shared sides.");
    return roomLink("starbattle", n, q.regions, undefined, f.count);
  }
  if (new Set(q.regions).size !== 1) throw Error("The player link would omit extra region boundaries.");
  if (f.kind === "lits") return roomLink("lits", n, f.areas);
  const numbers = rooms(n, f.areas).map((cells) => {
    const at = cells.find((i) => f.counts[i] >= 0);
    return at === undefined ? absent : f.counts[at];
  });
  return roomLink("aqre", n, f.areas, numbers);
}

export function writeFactors(q: Puzzle) {
  const { n } = q,
    h = enabled(q);
  if (!h.rows || !h.columns || h.regions || new Set(q.regions).size !== 1 || q.givens.some(Boolean))
    throw Error("Use rows and columns only, without extra regions or given digits, for Rooms of Factors.");
  const labels = new Array<number>(n * n).fill(-1);
  for (const [id, e] of q.elements.entries()) {
    if (e.kind !== "tomtom" || (e.value === undefined ? e.label !== "" : e.operation !== "*" || e.value < 1))
      throw Error("Use only multiplication cages or blank TomTom outlines.");
    if (e.color || e.width || e.description || e.linked || e.library || e.label)
      throw Error("A player link cannot preserve custom cage styling or rules.");
    for (const i of e.cells) {
      if (labels[i] !== -1) throw Error("Factor rooms cannot overlap.");
      labels[i] = id;
    }
  }
  if (labels.includes(-1)) throw Error("Cover every cell with a product or blank room.");
  const groups = rooms(n, labels);
  if (groups.length !== q.elements.length)
    throw Error("Every factor room must be connected through shared sides.");
  return roomLink(
    "factors",
    n,
    labels,
    groups.map((cells) => q.elements[labels[cells[0]]].value ?? absent),
  );
}
