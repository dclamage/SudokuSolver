import { boxProblem, optionalClue, packing, type Deconstruction } from "./deconstruction.js";
import { blank, range, type ElementSpec } from "./model.js";
import { bit, compileElement, distinct, type Rule } from "./rules.js";
import { Engine } from "./engine.js";

export const presets = {
  deconstruction: "Deconstruction",
  samurai: "Samurai",
  overlap: "Two boards",
  hex: "Hexagon",
  square: "Cutout",
};
export type Preset = keyof typeof presets;
export const strokes = {
  thermo: "Thermometer",
  arrow: "Arrow",
  killer: "Killer cage",
  renban: "Renban",
  whispers: "Whispers",
  palindrome: "Palindrome",
  dot: "White dot",
  ratio: "Black dot",
  unique: "Unique",
  sum: "Sum",
};
export type Stroke = keyof typeof strokes;
export interface GridClue {
  kind: Stroke;
  cells: number[];
  value?: number;
}
export interface CustomGrid {
  format: "sudoform-grid-1";
  title: string;
  n: number;
  hex: boolean;
  deconstruction?: Deconstruction;
  boards: number[];
  holes: number[];
  rows: boolean;
  columns: boolean;
  regions: boolean;
  givens: Record<number, number>;
  intentions: Record<number, number>;
  clues: GridClue[];
}

// Coordinates are stable across board additions and cutouts. The engine
// indexes only active coordinates, in reading order, once per shared cell.
export const coordKey = (row: number, col: number) => 64 * row + col;
export const rowOf = (k: number) => Math.floor(k / 64);
export const colOf = (k: number) => k % 64;
export const gridName = (k: number) => `R${rowOf(k) + 1}C${colOf(k) + 1}`;
export function box(n: number) {
  let h = Math.floor(Math.sqrt(n));
  while (n % h) h--;
  return [h, n / h];
}
export function newGrid(preset: Preset = "samurai", n = preset === "hex" ? 7 : 9): CustomGrid {
  if (!Number.isInteger(n) || n < 4 || n > 16 || (preset === "hex" && n % 2 !== 1))
    throw Error("Choose an odd size for hexagons and an order from 4 to 16.");
  const [h, w] = box(n);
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
    format: "sudoform-grid-1",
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
    for (let r = 0; r < side; r++)
      for (let c = 0; c < side; c++) {
        if (hex && (r + c < m || r + c > 3 * m)) continue;
        const id = origin + coordKey(r, c);
        const members = sets.get(id) ?? [];
        members.push(k);
        sets.set(id, members);
        if (holes.has(id)) continue;
        rows[r].push(id);
        columns[c].push(id);
        if (p.deconstruction) continue;
        regions[hex ? r + c - m : Math.floor(r / h) * h + Math.floor(c / w)].push(id);
        if (!hex) {
          const a = p.regions ? h : n,
            b = p.regions ? w : n;
          const thick =
            +(r % a === 0) + 2 * +((c + 1) % b === 0) + 4 * +((r + 1) % a === 0) + 8 * +(c % b === 0);
          walls.set(id, (walls.get(id) ?? 0) | thick);
        }
      }
    if (p.rows) add(rows);
    if (p.columns) add(columns);
    if (p.regions) add(regions);
  });
  const all = [...sets.keys()].sort((a, b) => a - b);
  const active = all.filter((i) => !holes.has(i));
  const index = new Map(active.map((id, i) => [id, i]));
  const width = hex ? n : Math.max(...all.map(colOf)) + 1;
  const height = hex ? ((n - 1) * Math.sqrt(3)) / 2 + 2 / Math.sqrt(3) : Math.max(...all.map(rowOf)) + 1;
  const point = (id: number): [number, number] =>
    hex
      ? [colOf(id) + 0.5 + (rowOf(id) - m) / 2, (rowOf(id) * Math.sqrt(3)) / 2 + 1 / Math.sqrt(3)]
      : [colOf(id) + 0.5, rowOf(id) + 0.5];
  const directions = hex ? [1, 64, 63, -1, -64, -63] : [1, 64, -1, -64];
  const neighbors = (id: number) => directions.map((d) => id + d).filter((i) => index.has(i));
  return {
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
    !ids(e.cells, 32) ||
    e.cells.some((i) => !g.index.has(i))
  )
    throw Error("Choose active cells without repeats.");
  const { kind, cells } = e;
  if (cells.length < 2) throw Error("Select at least two cells.");
  if (
    (kind === "dot" || kind === "ratio") &&
    (cells.length !== 2 || !g.neighbors(cells[0]).includes(cells[1]))
  )
    throw Error("Choose two neighbors for a dot.");
  if (!p.deconstruction && ["unique", "renban", "thermo", "killer"].includes(kind) && cells.length > p.n)
    throw Error("This clue is longer than the digit range.");
  if ((kind === "killer" || kind === "sum") && !integer(e.value!, 1, p.n * cells.length))
    throw Error("Enter a positive sum within the digit range.");
  if (kind === "whispers" && !integer(e.value!, 1, p.n - 1))
    throw Error("Choose a positive difference smaller than the grid order.");
  if (e.value !== undefined && !integer(e.value, 1, 512)) throw Error("Invalid clue parameter.");
}
export function checkGrid(p: CustomGrid) {
  if (
    !p ||
    p.format !== "sudoform-grid-1" ||
    typeof p.title !== "string" ||
    p.title.length > 100 ||
    !integer(p.n, 4, 16) ||
    ![p.rows, p.columns, p.regions, p.hex].every((x) => typeof x === "boolean") ||
    !ids(p.boards, 9) ||
    !p.boards.length ||
    p.boards.some((x) => rowOf(x) + p.n > 48 || colOf(x) + p.n > 48) ||
    (p.hex && (p.n % 2 !== 1 || p.boards.length !== 1 || p.boards[0] !== 0)) ||
    !ids(p.holes, 2304)
  )
    throw Error("Invalid custom grid geometry.");
  const d = p.deconstruction;
  if (
    d !== undefined &&
    (!d ||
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
  if (
    d &&
    ([...d.fixed, ...d.excluded, ...d.goals].some((i) => !g.packing!.byStart.has(i)) ||
      d.fixed.some((i) => d.excluded.includes(i)))
  )
    throw Error("Choose an available box position.");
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
              ? p.n + (p.deconstruction ? 2 : 0)
              : (1 << (p.n + Number(!!p.deconstruction))) - 1,
          ),
      )
    )
      throw Error("A digit or intention lies outside the active grid.");
  }
  if (!Array.isArray(p.clues) || p.clues.length > 512) throw Error("Use at most 512 clues.");
  for (const e of p.clues) checkClue(p, g, e);
  return g;
}

export function gridRule(e: GridClue, g: GridGeometry, n: number) {
  const data: ElementSpec = {
    kind: e.kind === "ratio" ? "dot" : e.kind,
    cells: e.cells.map((i) => g.index.get(i)!),
    value: e.kind === "ratio" ? 2 : e.kind === "dot" ? 1 : e.value,
  };
  if (g.packing) return optionalClue(e, data.cells, n);
  // These are geometry-independent relations on explicit cells. House
  // inference from square indices must remain off for runs crossing boards.
  return compileElement(blank(n), data, false);
}
export function gridEngine(p: CustomGrid, g = checkGrid(p), honor = false, extra: Rule[] = []) {
  if (g.packing) {
    const problem = boxProblem(p, g, honor);
    for (const e of p.clues) problem.filters.push(...gridRule(e, g, p.n));
    return new Engine({ ...problem, filters: [...extra, ...problem.filters], symbols: p.n + 1 });
  }
  const full = (1 << p.n) - 1;
  let free = full;
  const domains = Uint16Array.from(g.active, (i) => {
    const d = p.givens[i];
    if (d) free &= ~bit(d);
    return (d ? bit(d) : full) & (honor ? (p.intentions[i] ?? full) : full);
  });
  const filters: Rule[] = g.houses.map((h) =>
    distinct(
      h.map((i) => g.index.get(i)!),
      p.n,
    ),
  );
  for (const e of p.clues) {
    filters.push(...gridRule(e, g, p.n));
    if (e.kind !== "unique" && e.kind !== "palindrome") free = 0;
  }
  return new Engine({
    domains,
    filters: [...extra, ...filters],
    symbols: p.n,
    interchangeable: honor || extra.length ? 0 : free,
  });
}

export function publicGrid(p: CustomGrid): CustomGrid {
  checkGrid(p);
  // Whitelist public fields. Do not leak private annotations in a download.
  const { format, title, n, hex, boards, holes, rows, columns, regions, givens } = p;
  return {
    format,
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
    clues: p.clues.map(({ kind, cells, value }) => ({ kind, cells, value })),
  };
}
