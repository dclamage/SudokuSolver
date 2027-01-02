import { doppelganger, zeroOmissions } from "./doppelganger.js";
import { validPlayerSource } from "./puzzlink-codec.js";
import { groupedProblem } from "./answer-groups.js";
import { countRules } from "./field-rules.js";
import { checkTemplate, newTemplate, type PuzzleType, type Template } from "./puzzle-types.js";
import { rellik } from "./rellik.js";
import { lunchbox } from "./lunchbox.js";
import { emptyLoops, loopGeometry, loopProblem, publicLoops, type Loops, type Layer } from "./grid-loops.js";
import { coordKey, rowOf, colOf, gridName, lattice, runGeometry, type Segment } from "./grid-geometry.js";
import { pruneRunDigits } from "./wall-digits.js";
export { coordKey, rowOf, colOf, gridName } from "./grid-geometry.js";
import { sharedDigits } from "./shared-digits.js";
import { multiplicity } from "./multiplicity.js";
import { connectedValues } from "./connected.js";
import { boxProblem, optionalClue, packing, type Deconstruction } from "./deconstruction.js";
import { blank, range, type ElementSpec } from "./model.js";
import { binary, bit, compileElement, digits, distinct, equation, type Rule } from "./rules.js";
import { Engine } from "./engine.js";
import { numberRoomPlan, numberRoomRules, type NumberRooms } from "./number-rooms.js";
import { sumScopes, checkSums, crossSumRules, type CrossSums } from "./cross-sums.js";

export const presets = {
  doppelganger: "Doppelganger",
  deconstruction: "Deconstruction",
  samurai: "Samurai",
  overlap: "Two boards",
  hex: "Hexagon",
  square: "Cutout",
  rectangle: "Rectangle",
  rooms: "Number rooms",
  kakuro: "Kakuro",
  kakuru: "Kakuru",
  runs: "Masked One Up",
  loops: "Paired loops",
  masyu: "Masyu",
  yajilin: "Yajilin",
  slitherlink: "Slitherlink",
};
export type Preset = keyof typeof presets;
export const strokes = {
  thermo: "Thermometer",
  arrow: "Arrow",
  rellik: "Rellik cage",
  killer: "Killer cage",
  renban: "Renban",
  whispers: "Whispers",
  lockout: "Lockout line",
  lunchbox: "Lunchbox",
  palindrome: "Palindrome",
  dot: "White dot",
  ratio: "Black dot",
  unique: "Unique",
  sum: "Sum",
  quota: "Equal counts",
  variety: "Distinct digit count",
  room: "Suguru room",
  connected: "Connected values",
};
export type Stroke = keyof typeof strokes;
export interface GridClue {
  kind: Stroke;
  cells: number[];
  value?: number;
  // A connected value set reads all active cells when its scope is empty.
  values?: number[];
}
export interface CustomGrid {
  format:
    | "sudoform-grid-1"
    | "pencilshire-grid-2"
    | "pencilshire-grid-3"
    | "pencilshire-grid-4"
    | "pencilshire-grid-5"
    | "pencilshire-grid-6"
    | "pencilshire-grid-7"
    | "pencilshire-grid-8"
    | "pencilshire-grid-9";
  doppelganger?: true;
  sharedSet?: true;
  // Version two includes zero. Givens and value lists store one-based
  // slots. Clue totals and differences use the displayed numbers.
  firstDigit?: 0;
  title: string;
  author?: string;
  puzzLinkSource?: string;
  n: number;
  hex: boolean;
  symbols?: number;
  boardTypes?: number;
  paired?: boolean;
  antiKing?: boolean;
  deconstruction?: Deconstruction;
  frame?: { width: number; height: number };
  runs?: { walls: Segment[] };
  loops?: Loops;
  template?: Template;
  rooms?: NumberRooms;
  sums?: CrossSums;
  boards: number[];
  holes: number[];
  rows: boolean;
  columns: boolean;
  regions: boolean;
  givens: Record<number, number>;
  intentions: Record<number, number>;
  clues: GridClue[];
}

// Solver slots stay one-based. Slot zero remains the editor's clear
// command and an empty mask still means no possible digit.
export function gridSymbol(p: Pick<CustomGrid, "firstDigit">, slot: number) {
  return slot ? (slot - Number(p.firstDigit === 0)).toString(17).toUpperCase() : "";
}

function gridFormat(zero: boolean, shared?: boolean) {
  return shared ? "pencilshire-grid-3" : zero ? "pencilshire-grid-2" : "sudoform-grid-1";
}

export function shareDigits(p: CustomGrid, on: boolean) {
  const next: CustomGrid = { ...p, format: gridFormat(p.firstDigit === 0, on), sharedSet: on || undefined };
  checkGrid(next);
  Object.assign(p, next);
}

export function includeZero(p: CustomGrid, on: boolean) {
  if (on === (p.firstDigit === 0)) return;
  if (p.deconstruction || p.loops || p.runs) throw Error("This layout has its own value rules.");
  const delta = on ? 1 : -1;
  const symbols = Math.max(2, Math.min(16, (p.symbols ?? p.n) + delta));
  const shift = (d: number) => {
    if (d + delta < 1 || d + delta > symbols)
      throw Error(`Remove ${on ? "G (16)" : "0"} from givens, intentions and connected values first.`);
    return d + delta;
  };
  const givens = Object.fromEntries(Object.entries(p.givens).map(([i, d]) => [i, shift(d)]));
  const intentions = Object.fromEntries(
    Object.entries(p.intentions).map(([i, mask]) => {
      return [i, digits(mask).reduce((m, d) => m | bit(shift(d)), 0)];
    }),
  );
  const clues = p.clues.map((e) => (e.values ? { ...e, values: e.values.map(shift) } : e));
  // Validate the whole change before replacing any givens. Shrinking
  // the range can also invalidate totals, lengths or a board quota.
  const next: CustomGrid = {
    ...p,
    format: gridFormat(on, p.sharedSet),
    firstDigit: on ? 0 : undefined,
    symbols,
    givens,
    intentions,
    clues,
  };
  checkGrid(next);
  Object.assign(p, next);
}

export function box(n: number) {
  let h = Math.floor(Math.sqrt(n));
  while (n % h) h--;
  return [h, n / h];
}
type Framed = "runs" | "loops" | "masyu" | "yajilin" | "slitherlink" | "rectangle" | "rooms" | "kakuro" | "kakuru";
export function usesFrame(name: string): name is Framed {
  return (
    name === "runs" ||
    name === "rooms" ||
    name === "kakuro" || name === "kakuru" ||
    name === "loops" ||
    name === "masyu" ||
    name === "yajilin" ||
    name === "slitherlink" ||
    name === "rectangle"
  );
}
export function framedGrid(preset: Framed, width: number, height: number): CustomGrid {
  if (!integer(width, 2, 16) || !integer(height, 2, 16)) throw Error("Use a width and height from 2 to 16.");
  const n = Math.max(3, width, height);
  const p = newGrid("square", n);
  p.title = presets[preset] + " " + width + "×" + height;
  p.frame = { width, height };
  p.rows = p.columns = p.regions = false;
  if (preset === "kakuro" || preset === "kakuru") {
    p.format = "pencilshire-grid-9";
    p.sums = { kind: preset, totals: {} };
    p.symbols = 9;
  }
  if (preset === "rooms") {
    p.format = "pencilshire-grid-8";
    p.rooms = { areas: range(width * height).map(i => Math.floor(i / width)), apart: "sides", order: "down" };
  }
  if (preset === "runs") p.runs = { walls: [] };
  if (preset === "yajilin") {
    p.format = "pencilshire-grid-6";
    p.loops = { ...emptyLoops(), only: "cells", yajilin: { arrows: {}, marks: {}, intentions: {} } };
  }
  if (preset === "loops") p.loops = emptyLoops();
  if (preset === "masyu" || preset === "slitherlink") {
    p.format = "pencilshire-grid-5";
    p.loops = emptyLoops(preset === "masyu" ? "cells" : "borders");
  }
  return p;
}
export function countGrid(type: PuzzleType, width: number, height: number) {
  const p = framedGrid("rectangle", width, height);
  p.format = "pencilshire-grid-7";
  p.title = `${type.name} · ${width}×${height}`;
  p.symbols = 2;
  p.template = newTemplate(width, type, height);
  return p;
}

// Document addresses stay physical. A count stencil reads dense, row-major
// positions regardless of the larger dimension or vertex margins.
export function gridField(p: CustomGrid, entries?: Record<number, number>) {
  if (!p.template || !p.frame) throw Error("Choose a count grid.");
  const { width, height } = p.frame;
  const clues = Array.from({ length: width * height }, (_, i) => {
    const id = coordKey(Math.floor(i / width), i % width);
    return p.givens[id] || entries?.[id] || 0;
  });
  return { ...p.template, digits: false, clues };
}

export function newGrid(
  preset: Preset = "samurai",
  n = preset === "yajilin" || preset === "masyu" || preset === "slitherlink"
    ? 10
    : preset === "hex"
      ? 7
      : preset === "kakuro" || preset === "kakuru" ? 5
      : preset === "runs" || preset === "rooms"
        ? 4
        : preset === "loops"
          ? 3
          : 9,
  height = n,
): CustomGrid {
  if (usesFrame(preset)) return framedGrid(preset, n, height);
  if (!Number.isInteger(n) || n < 3 || n > 16 || (preset === "hex" && n % 2 !== 1))
    throw Error("Choose an odd size for hexagons and an order from 3 to 16.");
  const [h, w] = box(n);
  if (preset === "doppelganger" && n > 15) throw Error("Doppelganger needs room for the extra zero. Use order 3 to 15.");
  if (preset === "deconstruction" && ![4, 6, 9].includes(n))
    throw Error("Use order 4, 6 or 9 for deconstruction.");
  const jump = coordKey(n - (h === 1 ? 1 : h), n - (h === 1 ? 1 : w));
  const boards =
    preset === "samurai"
      ? [0, 2 * colOf(jump), jump, coordKey(2 * rowOf(jump), 0), 2 * jump]
      : preset === "overlap"
        ? [0, jump]
        : [0];
  return {
    format: preset === "doppelganger" ? "pencilshire-grid-4" : "sudoform-grid-1",
    ...(preset === "doppelganger" ? { doppelganger: true, firstDigit: 0, symbols: n + 1 } : {}),
    title: presets[preset] + " " + n,
    n,
    hex: preset === "hex",
    ...(preset === "deconstruction"
      ? { deconstruction: { extra: h - 1, fixed: [], excluded: [], goals: [] } }
      : {}),
    boards,
    holes: [],
    rows: true,
    columns: true,
    regions: preset === "hex" || h > 1,
    givens: {},
    intentions: {},
    clues: [],
  };
}

export function gridGeometry(p: CustomGrid) {
  const { n, hex } = p,
    m = (n - 1) / 2,
    [h, w] = box(n),
    side = n + (p.deconstruction?.extra ?? 0);
  const sets = new Map<number, number[]>(),
    walls = new Map<number, number>();
  const holes = new Set(p.holes);
  let omissions: ReturnType<typeof doppelganger> | undefined;
  const names = new Map<number, string>();
  const houses: number[][] = [];
  const dedup = new Set<string>();
  const add = (groups: number[][]) => {
    for (const line of groups) {
      if (line.length < 2) continue;
      const key = line.join(",");
      if (!dedup.has(key)) {
        dedup.add(key);
        houses.push(line);
      }
    }
  };
  p.boards.forEach((origin, k) => {
    const make = () => range(side).map(() => [] as number[]);
    const rows = make(),
      columns = make(),
      regions = make();
    for (let r = 0; r < (p.frame?.height ?? side); r++)
      for (let c = 0; c < (p.frame?.width ?? side); c++) {
        if (hex && (r + c < m || r + c > 3 * m)) continue;
        const id = origin + coordKey(r, c);
        const members = sets.get(id) ?? [];
        members.push(k);
        sets.set(id, members);
        if (holes.has(id)) continue;
        rows[r].push(id);
        columns[c].push(id);
        if (p.deconstruction || p.frame) continue;
        regions[hex ? r + c - m : Math.floor(r / h) * h + Math.floor(c / w)].push(id);
        if (!hex) {
          const a = p.regions ? h : n,
            b = p.regions ? w : n;
          const thick =
            +(r % a === 0) + 2 * +((c + 1) % b === 0) + 4 * +((r + 1) % a === 0) + 8 * +(c % b === 0);
          walls.set(id, (walls.get(id) ?? 0) | thick);
        }
      }
    if (p.doppelganger) {
      function strip(label: string, position: (i:number)=>number) {
        return range(n).map(i => {
          const id = position(i);
          names.set(id, label + " " + (i+1) + " missing");
          sets.set(id,[k]);
          return id;
        });
      }
      const missing = {
        rows: strip("Row", i => coordKey(i, n+1)),
        columns: strip("Column", i => coordKey(n+1, i)),
        boxes: p.regions ? strip("Box", i => coordKey(n+3+Math.floor(i/h), i%h)) : [],
      };
      omissions = doppelganger(n, rows.flat(), p.regions ? regions : [], missing);
      add(omissions.houses);
      return;
    }
    if (p.rows) add(rows);
    if (p.columns) add(columns);
    if (p.regions) add(regions);
  });
  const all = [...sets.keys()].sort((a, b) => a - b);
  const active = all.filter((i) => !holes.has(i));
  const index = new Map(active.map((id, i) => [id, i]));
  const width = p.doppelganger ? n + 1.35 : hex ? n : Math.max(...all.map(colOf)) + 1;
  const height = p.doppelganger ? width + (p.regions ? w + 0.35 : 0) : hex ? ((n - 1) * Math.sqrt(3)) / 2 + 2 / Math.sqrt(3) : Math.max(...all.map(rowOf)) + 1;
  // A spare row and column keep the clue strips out of the grid's
  // adjacency graph. Compress those gaps for display only.
  const point = (id: number): [number, number] =>
    p.doppelganger
      ? [colOf(id) + 0.5 - (colOf(id) > n ? 0.65 : 0),
         rowOf(id) + 0.5 - (rowOf(id) > n+1 ? 1.30 : rowOf(id) > n ? 0.65 : 0)]
    : hex
      ? [colOf(id) + 0.5 + (rowOf(id) - m) / 2, (rowOf(id) * Math.sqrt(3)) / 2 + 1 / Math.sqrt(3)]
      : [colOf(id) + 0.5, rowOf(id) + 0.5];
  const directions = hex ? [1, 64, 63, -1, -64, -63] : [1, 64, -1, -64];
  const neighbors = (id: number) => directions.map((d) => id + d).filter((i) => index.has(i));
  const mesh = p.frame ? lattice(active, index) : undefined;
  const runs = p.runs ? runGeometry(mesh!, p.runs.walls) : undefined;
  const rooms = p.rooms ? numberRoomPlan(p.rooms, width, height) : undefined;
  const sums = p.sums ? sumScopes(p.sums.kind, width, height, holes) : undefined;
  // A split can leave an oversized given or intention. Keep the mark
  // editable and let the solver report the conflict.
  let roomSize = 0;
  if (rooms) {
    roomSize = Math.max(2, ...rooms.groups.map(group => group.length));
    for (const i of active)
      roomSize = Math.max(roomSize, p.givens?.[i] ?? 0, 32 - Math.clz32(p.intentions?.[i] ?? 0));
    roomSize = Math.min(16, roomSize);
  }
  return {
    mesh,
    rooms,
    sums,
    lead: p.sums?.kind === "kakuro" ? 1 : 0,
    margin: p.template && [p.template.definition.tool, p.template.definition.extra?.[0]].some(t=>t?.anchor === "vertex") ? 0.34 : 0.07,
    runs,
    omissions,
    name: (id: number) => names.get(id) ?? gridName(id),
    isOmission: (id: number) => names.has(id),
    loops: p.loops ? loopGeometry(mesh!, p.loops) : undefined,
    symbols: p.symbols ?? (roomSize || p.n),
    firstDigit: p.firstDigit ?? 1,
    sets,
    walls,
    all,
    active,
    holes,
    index,
    houses,
    width,
    height,
    point,
    directions,
    neighbors,
    packing: p.deconstruction ? packing(n, h, w, p.deconstruction.extra) : undefined,
  };
}
export type GridGeometry = ReturnType<typeof gridGeometry>;

function integer(x: number, min: number, max: number) {
  return Number.isInteger(x) && x >= min && x <= max;
}
function ids(xs: number[], limit: number) {
  return (
    Array.isArray(xs) &&
    xs.length <= limit &&
    new Set(xs).size === xs.length &&
    xs.every((x) => integer(x, 0, 4095))
  );
}
export function checkClue(p: CustomGrid, g: GridGeometry, e: GridClue) {
  if (
    !e ||
    typeof e.kind !== "string" ||
    !Object.hasOwn(strokes, e.kind) ||
    !(e.kind === "whispers" && Array.isArray(e.cells) && e.cells.length >= 4 && e.cells[0] === e.cells.at(-1)
      ? ids(e.cells.slice(0,-1), 32)
      : ids(e.cells, e.kind === "connected" ? 1200 : e.kind === "quota" || e.kind === "variety" ? 256 : 32)) ||
    e.cells.some((i) => !g.index.has(i))
  )
    throw Error("Choose active cells without repeats.");
  const { kind, cells } = e;
  if (kind === "connected") {
    if (g.packing || g.loops) throw Error("Connectivity needs a digit in each active cell.");
    if (!e.values?.length || !ids(e.values, g.symbols) || e.values.some((d) => !integer(d, 1, g.symbols)))
      throw Error("Choose one or more different digits in range.");
    if (e.value !== undefined && !integer(e.value, 1, cells.length || g.active.length))
      throw Error("Choose an area size that fits the selected cells.");
    return;
  }
  if (e.values !== undefined) throw Error("Unexpected value set.");
  if (["quota", "variety", "room"].includes(kind)) {
    if (g.packing) throw Error("This group needs cells with mandatory digits.");
    if (!cells.length) throw Error("Select cells for the group.");
    if (kind === "room") {
      if (cells.length > g.symbols - Number(g.firstDigit === 0))
        throw Error("Use a smaller room or increase the highest digit.");
    } else if (
      !integer(e.value!, 1, Math.min(g.symbols, cells.length)) ||
      (kind === "quota" && cells.length % e.value! !== 0)
    )
      throw Error("Choose a possible number of different digits. Equal counts must divide the group size.");
    return;
  }
  if (kind === "rellik" && !cells.length) throw Error("Select cells for the cage.");
  if (kind !== "rellik" && cells.length < 2) throw Error("Select at least two cells.");
  if (
    (kind === "dot" || kind === "ratio") &&
    (cells.length !== 2 || !g.neighbors(cells[0]).includes(cells[1]))
  )
    throw Error("Choose two neighbors for a dot.");
  if (
    !p.deconstruction &&
    ["unique", "renban", "thermo", "killer", "rellik", "lunchbox"].includes(kind) &&
    cells.length > g.symbols
  )
    throw Error("This clue is longer than the digit range.");
  if (kind === "rellik") {
    if (!integer(e.value!, g.firstDigit, 4096)) throw Error("Choose a forbidden sum in range.");
    return;
  }
  if (kind === "lunchbox") {
    if (g.packing) throw Error("A Lunchbox needs a digit in every cell.");
    if (!integer(e.value!, 0, g.symbols ** 2)) throw Error("Choose a nonnegative sum.");
    return;
  }
  if (kind === "killer" || kind === "sum") {
    if (!integer(e.value!, g.firstDigit, (g.symbols + g.firstDigit - 1) * cells.length))
      throw Error("Enter a sum within the digit range.");
    return;
  }
  if ((kind === "whispers" || kind === "lockout") && !integer(e.value!, 1, g.symbols - 1))
    throw Error("Choose a positive difference smaller than the number of symbols.");
  if (e.value !== undefined && !integer(e.value, 1, 512)) throw Error("Invalid clue parameter.");
}
export function largestHouses(houses: number[][]) {
  const longest = houses.reduce((k, h) => Math.max(k, h.length), 0);
  return houses.filter((h) => h.length === longest);
}

export function checkGrid(p: CustomGrid) {
  if (
    !p ||
    p.format !==
      (p.sums ? "pencilshire-grid-9" : p.rooms ? "pencilshire-grid-8" : p.template ? "pencilshire-grid-7" : p.loops?.yajilin
        ? "pencilshire-grid-6"
        : p.loops?.only
          ? "pencilshire-grid-5"
          : p.doppelganger
            ? "pencilshire-grid-4"
            : gridFormat(p.firstDigit === 0, p.sharedSet)) ||
    (p.doppelganger !== undefined && p.doppelganger !== true) ||
    (p.firstDigit !== undefined && p.firstDigit !== 0) ||
    (p.sharedSet !== undefined && p.sharedSet !== true) ||
    ((p.firstDigit === 0 || p.sharedSet) && (p.runs || p.loops || p.deconstruction || p.template)) ||
    typeof p.title !== "string" ||
    (p.author !== undefined && (typeof p.author !== "string" || p.author.length > 100)) ||
    (p.puzzLinkSource !== undefined && !validPlayerSource(p.puzzLinkSource)) ||
    p.title.length > 100 ||
    !integer(p.n, 3, 16) ||
    (p.symbols !== undefined && !integer(p.symbols, 2, 16)) ||
    (p.boardTypes !== undefined && !integer(p.boardTypes, 1, p.symbols ?? p.n)) ||
    [p.paired, p.antiKing].some((v) => v !== undefined && typeof v !== "boolean") ||
    (p.hex && (p.paired || p.antiKing)) ||
    ![p.rows, p.columns, p.regions, p.hex].every((x) => typeof x === "boolean") ||
    !ids(p.boards, 9) ||
    !p.boards.length ||
    p.boards.some((x) => rowOf(x) + p.n > 48 || colOf(x) + p.n > 48) ||
    (p.hex && (p.n % 2 !== 1 || p.boards.length !== 1 || p.boards[0] !== 0)) ||
    !ids(p.holes, 2304)
  )
    throw Error("Invalid custom grid geometry.");
  if (p.doppelganger && (p.firstDigit !== 0 || p.symbols !== p.n + 1 ||
    p.boards.length !== 1 || p.boards[0] !== 0 || p.holes.length || !p.rows || !p.columns ||
    p.frame || p.hex || p.antiKing || p.paired || p.sharedSet || p.boardTypes || (p.regions && box(p.n)[0]===1)))
    throw Error("Doppelganger needs one uncut square with all rows, columns and digits from 0 to its order.");
  if (p.frame !== undefined) {
    const f = p.frame;
    if (
      !f ||
      !integer(f.width, 2, 16) ||
      !integer(f.height, 2, 16) ||
      p.n !== Math.max(3, f.width, f.height) ||
      p.hex ||
      p.deconstruction ||
      p.boards.length !== 1 ||
      p.boards[0] !== 0 ||
      p.regions ||
      p.paired ||
      ((p.runs || p.loops) && p.symbols !== undefined)
    )
      throw Error("Use a single rectangular grid from 2 to 16 cells per side.");
  }
  if (p.runs !== undefined && (!p.frame || !p.runs)) throw Error("One Up needs a rectangular grid.");
  if (p.sums !== undefined && (!p.sums || !p.frame || p.rooms || p.loops || p.runs ||
      p.template || p.rows || p.columns || p.antiKing || p.boardTypes || p.firstDigit !== undefined ||
      p.sharedSet || p.doppelganger || p.symbols !== 9))
    throw Error("Sum grids need a rectangle with digits 1 to 9 and no house rules.");
  if (p.rooms !== undefined && (!p.rooms || !p.frame || p.holes.length || p.loops || p.runs ||
      p.template || p.rows || p.columns || p.antiKing || p.boardTypes || p.firstDigit !== undefined ||
      p.sharedSet || p.doppelganger || p.symbols !== undefined))
    throw Error("Number rooms need a full rectangular grid without other house rules.");
  if (p.template !== undefined) {
    const f = p.template;
    if (!f || f.kind !== "template" || !p.frame || p.symbols !== 2 || p.holes.length ||
        p.loops || p.runs || p.rows || p.columns || p.antiKing || p.boardTypes || p.clues?.length ||
        !Array.isArray(f.allowed) || f.allowed.length !== p.frame.width || !f.allowed.every((v, i) => v === i + 1))
      throw Error("A standalone count grid needs a full rectangle with two colors and no digit rules.");
    checkTemplate(p.frame.width, f, p.frame.height);
  }
  if (
    p.loops !== undefined &&
    (!p.frame ||
      !p.loops ||
      p.runs ||
      p.rows ||
      p.columns ||
      p.boardTypes ||
      p.antiKing ||
      p.clues?.length ||
      Object.keys(p.intentions ?? {}).length ||
      Object.keys(p.givens ?? {}).length)
  )
    throw Error("Loops use their own edge marks and clues.");
  const d = p.deconstruction;
  if (
    d !== undefined &&
    (!d ||
      p.symbols !== undefined ||
      p.boardTypes !== undefined ||
      p.paired ||
      p.antiKing ||
      ![4, 6, 9].includes(p.n) ||
      p.hex ||
      p.boards.length !== 1 ||
      p.boards[0] !== 0 ||
      !p.regions ||
      p.holes.length ||
      !integer(d.extra, 1, box(p.n)[0] - 1) ||
      ![d.fixed, d.excluded, d.goals].every((a) => ids(a, 81)))
  )
    throw Error("Invalid deconstruction setup.");
  const g = gridGeometry(p);
  if (p.sums) checkSums(p.sums, g.sums!, g.holes);
  if (g.loops && p.loops?.only !== "borders" && !g.loops.cells.length)
    throw Error("Keep at least two neighboring cells.");
  if (
    d &&
    ([...d.fixed, ...d.excluded, ...d.goals].some((i) => !g.packing!.byStart.has(i)) ||
      d.fixed.some((i) => d.excluded.includes(i)))
  )
    throw Error("Choose an available box position.");
  if (
    p.boardTypes &&
    p.boards.some((_, k) => {
      const count = g.active.filter((i) => g.sets.get(i)!.includes(k)).length;
      return !count || count % p.boardTypes! !== 0;
    })
  )
    throw Error("The selected digit count must divide each board’s active cell count.");
  if (!g.active.length || g.active.length > 1200 || p.holes.some((i) => !g.sets.has(i)))
    throw Error("Keep between 1 and 1,200 active cells.");
  for (const map of [p.givens, p.intentions]) {
    if (
      !map ||
      typeof map !== "object" ||
      Array.isArray(map) ||
      Object.entries(map).some(
        ([k, d]) =>
          String(+k) !== k ||
          !g.index.has(+k) ||
          !integer(
            d,
            1,
            map === p.givens
              ? g.symbols + (p.deconstruction ? 2 : 0)
              : (1 << (g.symbols + Number(!!p.deconstruction))) - 1,
          ),
      )
    )
      throw Error("A digit or intention lies outside the active grid.");
  }
  if (g.omissions)
    for (const group of Object.values(g.omissions.missing))
      if (group.some(i => p.givens[i] === 1 || (p.intentions[i] & 1)))
        throw Error("A missing digit cannot be zero.");
  if (!Array.isArray(p.clues) || p.clues.length > 512) throw Error("Use at most 512 clues.");
  for (const e of p.clues) checkClue(p, g, e);
  return g;
}

export function gridRule(e: GridClue, g: GridGeometry, n: number) {
  if (e.kind === "connected") {
    const ids = e.cells.length ? e.cells : g.active;
    return [
      connectedValues(
        ids.map((i) => g.index.get(i)!),
        ids,
        g.neighbors,
        e.values!.reduce((m, d) => m | bit(d), 0),
        e.value,
      ),
    ];
  }
  const cells = e.cells.map((i) => g.index.get(i)!);
  if (e.kind === "quota" || e.kind === "variety")
    return [multiplicity(cells, n, e.value!, e.kind === "quota")];
  const zero = g.firstDigit === 0;
  if (e.kind === "room")
    return [
      {
        cells,
        filter(b: Uint16Array) {
          for (const i of cells) if (!(b[i] &= ((1 << cells.length) - 1) << Number(zero))) return false;
          return true;
        },
      },
      distinct(cells, zero ? n : cells.length),
    ];
  if (g.packing) return optionalClue(e, cells, n);
  // With zero, each slot contributes one more than its displayed
  // digit. An arrow subtracts the bulb, canceling one shaft offset.
  if (e.kind === "rellik") return [distinct(cells, n), rellik(cells, n, e.value!, g.firstDigit)];
  if (e.kind === "lunchbox")
    return [distinct(cells, n), lunchbox(cells, n, e.value!, zero ? 0 : 1)];
  if (zero && e.kind === "arrow") return [equation(cells.slice(1), [cells[0]], cells.length - 2)];
  if (zero && e.kind === "ratio")
    return [binary(n, (a, b) => a - 1 === 2 * (b - 1) || b - 1 === 2 * (a - 1))(cells[0], cells[1])];
  const data: ElementSpec = {
    kind: e.kind === "ratio" ? "dot" : e.kind,
    cells,
    value: e.kind === "ratio" ? 2 : e.kind === "dot" ? 1 : e.value,
  };
  if (zero && (e.kind === "sum" || e.kind === "killer")) data.value = e.value! + cells.length;
  // These are geometry-independent relations on explicit cells. House
  // inference from square indices must remain off for runs crossing boards.
  return compileElement(blank(n), data, false);
}
export function gridEngine(
  p: CustomGrid,
  g = checkGrid(p),
  honor = false,
  extra: Rule[] = [],
  layer?: Layer,
) {
  if (p.template) {
    if (layer || extra.length) throw Error("Choose a standalone shading grid without extra digit rules.");
    const field = gridField(p);
    const domains = g.active.map((id, i) => (field.clues[i] || 3) & (honor ? p.intentions[id] ?? 3 : 3));
    return new Engine(groupedProblem(
      [{ id: "layout", role: "answer", domains }],
      () => countRules(g.width, field),
    ));
  }
  if (p.loops && g.loops) {
    if (extra.length) throw Error("Digit clues need digit positions.");
    return new Engine(loopProblem(p.loops, g.loops, honor), undefined, layer ? [layer] : undefined);
  }
  if (g.packing) {
    const problem = boxProblem(p, g, honor);
    for (const e of p.clues) problem.filters.push(...gridRule(e, g, p.n));
    return new Engine({ ...problem, filters: [...extra, ...problem.filters], symbols: p.n + 1 });
  }
  const full = (1 << g.symbols) - 1;
  let free = full;
  const domains = Uint16Array.from(g.active, (i) => {
    const d = p.givens[i];
    if (d) free &= ~bit(d);
    return (d ? bit(d) : full) & (honor ? (p.intentions[i] ?? full) : full);
  });
  const houses = g.houses.map((h) => h.map((i) => g.index.get(i)!));
  const filters: Rule[] = houses.map((h) => distinct(h, g.symbols));
  if (p.sums) {
    free = 0;
    filters.push(...crossSumRules(p.sums,g.sums!,g.index,domains));
  }
  if (p.rooms) {
    free = 0;
    filters.push(...numberRoomRules(p.rooms, g.rooms!.groups, g.width, g.symbols, domains));
  }
  if (g.omissions) {
    free = 0;
    for (const group of Object.values(g.omissions.missing))
      for (const id of group) domains[g.index.get(id)!] &= ~1;
    for (const ids of g.omissions.zeroes)
      filters.push(zeroOmissions(ids.map(i => g.index.get(i)!)));
  }
  if (p.sharedSet) {
    const largest = largestHouses(houses);
    if (largest.length >= 2 && largest[0].length < g.symbols) filters.push(sharedDigits(largest));
  }
  if (g.runs) {
    free = 0;
    if (!g.runs.balanced) domains[0] = 0;
    for (let i = 0; i < domains.length; i++) domains[i] &= g.runs.masks[i];
    for (const axis of [g.runs.horizontal, g.runs.vertical])
      for (const line of axis.lines) if (line.length > 1) filters.push(distinct(line, line.length));
  }
  if (p.boardTypes)
    p.boards.forEach((_, k) => {
      const cells = g.active.flatMap((id, i) => (g.sets.get(id)!.includes(k) ? [i] : []));
      filters.push(multiplicity(cells, g.symbols, p.boardTypes!, true));
    });
  if (p.paired)
    for (let r = 0; r < p.n; r++)
      for (let c = 0; c < p.n; c++) {
        const cells = p.boards
          .map((i) => g.index.get(i + coordKey(r, c)))
          .filter((i): i is number => i !== undefined);
        if (cells.length > 1) filters.push(distinct(cells, g.symbols));
      }
  if (p.antiKing) {
    const apart = binary(g.symbols, (x, y) => x !== y);
    for (const [id, i] of g.index)
      for (const delta of [1, 63, 64, 65]) {
        const j = g.index.get(id + delta);
        if (j !== undefined) filters.push(apart(i, j));
      }
  }
  for (const e of p.clues) {
    filters.push(...gridRule(e, g, g.symbols));
    if (e.kind !== "unique" && e.kind !== "palindrome") free = 0;
  }
  const engine = new Engine({
    domains,
    filters: [...extra, ...filters],
    symbols: g.symbols,
    uniformDigits: !g.runs && !p.rooms && !p.sums && !extra.length,
    interchangeable: honor || extra.length ? 0 : free,
  });
  if (g.runs?.balanced && g.active.length >= 36)
    pruneRunDigits(engine, p.n, g.runs.horizontal.lines, g.runs.vertical.lines);
  return engine;
}

export function publicGrid(p: CustomGrid): CustomGrid {
  checkGrid(p);
  // Whitelist public fields. Do not leak private annotations in a download.
  const { format, title, n, hex, boards, holes, rows, columns, regions, givens } = p;
  return {
    format,
    ...(p.doppelganger ? { doppelganger: true as const } : {}),
    ...(p.sharedSet ? { sharedSet: true as const } : {}),
    ...(p.author ? { author: p.author } : {}),
    ...(p.firstDigit === 0 ? { firstDigit: 0 as const } : {}),
    title,
    n,
    hex,
    boards,
    holes,
    rows,
    columns,
    regions,
    givens,
    intentions: {},
    ...(p.loops ? { loops: publicLoops(p.loops) } : {}),
    ...(p.rooms ? { rooms: { areas: p.rooms.areas.slice(), apart: p.rooms.apart, order: p.rooms.order } } : {}),
    ...(p.sums ? { sums: { kind: p.sums.kind, totals: { ...p.sums.totals } } } : {}),
    ...(p.template ? { template: {
      ...newTemplate(p.frame!.width, p.template.definition, p.frame!.height),
      counts: p.template.counts.slice(),
    } } : {}),
    ...(p.frame ? { frame: { width: p.frame.width, height: p.frame.height } } : {}),
    ...(p.runs ? { runs: { walls: p.runs.walls.map(([a, b]): Segment => [a, b]) } } : {}),
    symbols: p.symbols,
    boardTypes: p.boardTypes,
    paired: p.paired,
    antiKing: p.antiKing,
    ...(p.deconstruction
      ? {
          deconstruction: {
            extra: p.deconstruction.extra,
            fixed: p.deconstruction.fixed,
            excluded: p.deconstruction.excluded,
            goals: [],
          },
        }
      : {}),
    clues: p.clues.map(({ kind, cells, value, values }) => ({
      kind,
      cells,
      value,
      ...(values ? { values: values.slice() } : {}),
    })),
  };
}
