import {
  defaultFleet,
  partMarks,
  partNames,
  piecePattern,
  pieceSize,
  pentominoes,
  tetrominoes,
} from "./pieces.js";
import { readRuns, runTitle, setRunPreset } from "./streams.js";
import { rooms } from "./lits.js";
import { hasSight } from "./sight-lines.js";
import { mineBase } from "./mines.js";
import { blankCircle, circleBase } from "./kurotto.js";
import { tapaBase, tapaLabel, allTapaValues, tapaWildcards, parseTapa } from "./tapa.js";
import { blank, type Puzzle } from "./model.js";
import { checkTemplate, checkTips, creek, linkDescription, newTemplate, templateRules, type Template, type CountTip } from "./puzzle-types.js";

interface Layer {
  // 0 unknown, 1 occupied, 2 unoccupied. A snake endpoint is 3.
  // Values 4 and above mark a genre-specific clue on a light cell.
  clues: number[];
  digits: boolean;
}
export type Field = Layer &
  (
    | Template
    | { kind: "ships"; pieces: string[]; totals: number[]; allowed: number[] }
    | { kind: "park"; pieces: string[]; allowed: number[]; allowFull?: boolean }
    | { kind: "streams"; runs: string[]; allowed: number[]; allowEmpty?: boolean; connected?: number; noSquare?: number; tips?: CountTip[] }
    | { kind: "aqre"; areas: number[]; counts: number[]; allowed: number[] }
    | { kind: "lits"; areas: number[]; allowed: number[] }
    | { kind: "snake"; sizes: number[] }
    | { kind: "stars"; count: number; regions: boolean; allowed: number[] }
    | { kind: "cave"; allowed: number[]; circled?: boolean; requiredColors?: number }
    | { kind: "kuromasu"; allowed: number[]; circled?: boolean; requiredColors?: number }
    | { kind: "mines"; total?: number; allowed: number[] }
    | { kind: "kurotto"; allowed: number[]; requiredColors?: number }
    | { kind: "nurikabe"; allowed: number[]; emptySea?: boolean }
    | { kind: "tapa"; allowed: number[]; emptyWildcard?: boolean; printOrder?: string[] }
    | { kind: "yin"; connected: number; noSquare: number; allowed: number[]; tips?: CountTip[] }
  );
export const fieldTitles = {
  template: "Puzzle types",
  ships: "Battleships",
  park: "Statue Park",
  streams: "Cross the Streams",
  aqre: "Aqre",
  lits: "LITS",
  snake: "Snake Egg",
  stars: "Star Battle",
  cave: "Cave",
  kuromasu: "Kuromasu",
  mines: "Minesweeper",
  kurotto: "Kurotto",
  nurikabe: "Nurikabe",
  tapa: "Tapa",
  yin: "Yin-Yang",
};
export type Genre = keyof typeof fieldTitles;
export function fieldTitle(f: Field) {
  return f.kind === "streams" ? runTitle(f) : fieldTitles[f.kind];
}
export const fieldNames = {
  template: ["Unknown", "Dark", "Light"],
  ships: partNames,
  park: ["Unknown", "Shape", "Clear"],
  streams: ["Unknown", "Dark", "Light"],
  aqre: ["Unknown", "Dark", "Light"],
  lits: ["Unknown", "Dark", "Light"],
  snake: ["Unknown", "Snake", "Egg", "End"],
  stars: ["Unknown", "Star", "No star"],
  cave: ["Unknown", "Wall", "Cave"],
  kuromasu: ["Unknown", "Dark", "Light"],
  mines: ["Unknown", "Mine", "Clear"],
  kurotto: ["Unknown", "Dark", "Light"],
  nurikabe: ["Unknown", "Sea", "Land"],
  tapa: ["Unknown", "Dark", "Light"],
  yin: ["Unknown", "Dark", "Light"],
};
export function fieldName(f: Field, v: number) {
  if (f.kind === "ships") return v ? partNames[v] : "Unknown";
  if (f.kind === "mines" && v >= mineBase) return "Nearby mines " + (v - mineBase);
  if (hasSight(f.kind) && v > 3) return "Sees " + (v - 3);
  if (f.kind === "kurotto" && v >= blankCircle)
    return v === blankCircle ? "Blank circle" : "Circle " + (v - circleBase);
  if (f.kind === "tapa" && v >= tapaBase) return "Tapa " + tapaLabel(v);
  return v > 3 ? "Size " + (v - 3) : fieldNames[f.kind][v];
}
export function fieldSymbol(f: Field, v: number, printed = false) {
  if (!v) return "";
  if (printed && v === 2 && f.kind === "cave" && !f.circled && numberColors(f) === 1) return "?";
  if (f.kind === "mines" && v >= mineBase) return String(v - mineBase);
  if (f.kind === "ships") return partMarks[v];
  if (f.kind === "kurotto" && v >= blankCircle) return v === blankCircle ? "" : String(v - circleBase);
  if (f.kind === "tapa" && v >= tapaBase) return tapaLabel(v);
  if (f.kind === "stars") return v === 1 ? "★" : "×";
  if (f.kind === "yin") return v === 1 ? "●" : "○";
  return v > 3 ? String(v - 3) : ["", "●", "○", "◎"][v];
}
export function defaultAreas(n: number) {
  const area = Array(n * n);
  const span = n <= 5 ? n : n % 3 === 0 ? 3 : Math.min(4, Math.ceil(n / 2)),
    height = 2;
  for (let i = 0; i < n * n; i++) {
    const x = Math.min(Math.floor((i % n) / span), Math.floor((n - 2) / span));
    const y = Math.min(Math.floor(i / n / height), Math.floor(n / height) - 1);
    area[i] = y * n + x;
  }
  return area as number[];
}
export function newField(n: number, kind: Genre, digits = false): Field {
  const clues = Array(n * n).fill(0);
  if (kind === "template") return { ...newTemplate(n, creek), clues, digits };
  const all = Array.from({ length: n }, (_, i) => i + 1);
  if (kind === "ships")
    return { kind, clues, digits, pieces: defaultFleet(n), totals: Array(2 * n).fill(-1), allowed: all };
  if (kind === "park") {
    const pieces =
      n < 6
        ? ["I3", "L3"]
        : n === 6
          ? ["I4", "O4", "S4"]
          : n < 10
            ? tetrominoes
            : n < 12
              ? [...tetrominoes, ...tetrominoes]
              : pentominoes;
    return { kind, clues, digits, pieces: pieces.slice(), allowed: all };
  }
  if (kind === "cave" || kind === "kuromasu") return { kind, clues, digits, allowed: all };
  if (kind === "mines") return { kind, clues, digits, allowed: all };
  if (kind === "kurotto") return { kind, clues, digits, allowed: all };
  if (kind === "nurikabe") return { kind, clues, digits, allowed: all };
  if (kind === "tapa") return { kind, clues, digits, allowed: all };
  if (kind === "streams") return { kind, clues, digits, runs: Array(2 * n).fill(""), allowed: all };
  if (kind === "aqre")
    return { kind, clues, digits, allowed: all, areas: defaultAreas(n), counts: Array(n * n).fill(-1) };
  if (kind === "lits") return { kind, clues, digits, allowed: all, areas: defaultAreas(n) };
  if (kind === "snake") return { kind, clues, digits, sizes: n === 4 ? [1, 2, 4] : all.slice(0, n - 1) };
  if (kind === "stars") return { kind, clues, digits, count: n >= 9 ? 2 : 1, regions: true, allowed: all };
  return { kind, clues, digits, connected: 3, noSquare: 3, allowed: all };
}
// A layout-only draft always creates a separate document. Attaching one
// to a digit grid preserves the existing constraints and region geometry.
export function standalone(kind: Genre | "nonogram", n: number): Puzzle {
  const q = blank(n);
  q.houses = { rows: false, columns: false, regions: false };
  if (kind !== "stars") q.regions.fill(0);
  q.field = newField(n, kind === "nonogram" ? "streams" : kind);
  if (kind === "nonogram" && q.field.kind === "streams") setRunPreset(q.field, kind);
  q.title = fieldTitle(q.field);
  return q;
}
export function validateField(p: Puzzle, f: Field) {
  const { n } = p;
  const within = (v: number, lo: number, hi: number) => Number.isInteger(v) && v >= lo && v <= hi;
  const list = (a: number[], max: number) =>
    Array.isArray(a) && within(a.length, 1, max) && a.every((v) => within(v, 1, n));
  if (
    !f ||
    typeof f.digits !== "boolean" ||
    !Array.isArray(f.clues) ||
    f.clues.length !== n * n ||
    !f.clues.every(
      (v) =>
        within(v, 0, f.kind === "snake" ? n + 3 : 2) ||
        (f.kind === "ships" && within(v, 3, 8)) ||
        (f.kind === "mines" && within(v, mineBase, mineBase + 8)) ||
        (f.kind === "tapa" && allTapaValues.includes(v)) ||
        (f.kind === "kurotto" && within(v, blankCircle, n * n - 1 + circleBase)) ||
        (hasSight(f.kind) && within(v, 4, 2 * n + 2)) ||
        (f.kind === "nurikabe" && within(v, 4, n * n + 3)),
    )
  )
    throw Error("Invalid layout clues.");
  if (f.kind === "nurikabe" && f.emptySea !== undefined && typeof f.emptySea !== "boolean")
    throw Error("Choose whether the sea may be empty.");
  if (
    (f.kind === "cave" || f.kind === "kuromasu" || f.kind === "kurotto") &&
    f.requiredColors !== undefined &&
    !within(f.requiredColors, 0, 3)
  )
    throw Error("Choose which colors must appear.");
  if (
    (f.kind === "cave" || f.kind === "kuromasu") &&
    f.circled !== undefined &&
    typeof f.circled !== "boolean"
  )
    throw Error("Choose plain or circled numbers.");
  if (f.kind === "snake") {
    if (!list(f.sizes, n * n) || f.sizes.reduce((a, b) => a + b, 0) > n * n - 2)
      throw Error(`Use egg sizes from 1 to ${n} and leave at least two cells for the snake.`);
    if (f.clues.some((v) => v > 3 && !f.sizes.includes(v - 3)))
      throw Error("An egg clue is missing from the size list.");
    if (f.clues.filter((v) => v === 3).length > 2) throw Error("A snake can have at most two ends.");
    return;
  }
  if (f.kind === "template" && !Array.isArray(f.allowed)) {
    const map = f.allowed;
    if (!f.digits || !map ||
        ![map.dark, map.light].every((ds) => list(ds, n) && new Set(ds).size === ds.length) ||
        new Set([...map.dark, ...map.light]).size !== n)
      throw Error("Choose at least one color for each digit and one digit for each color.");
    return checkTemplate(n, f);
  }
  if (!Array.isArray(f.allowed) || !list(f.allowed, n) || new Set(f.allowed).size !== f.allowed.length)
    throw Error("Choose allowed digits.");
  if (f.kind === "streams") {
    if (f.tips !== undefined) checkTips(f.tips, (i) => i >= 0 && i < 2 * n, true);
    for (const mask of [f.connected, f.noSquare])
      if (mask !== undefined && !within(mask, 0, 3)) throw Error("Choose a color rule for the run layout.");
    if (f.allowEmpty !== undefined && typeof f.allowEmpty !== "boolean")
      throw Error("Choose whether an all-light grid is allowed.");
    if (!Array.isArray(f.runs) || f.runs.length !== n * 2 || f.runs.some((s) => readRuns(s, n) !== s))
      throw Error("Use one space-separated clue or blank for every row and column.");
    return;
  }
  if (
    (f.kind === "aqre" || f.kind === "lits") &&
    Array.isArray(f.areas) &&
    f.areas.length === n * n &&
    f.areas.every((i) => within(i, 0, n * n - 1))
  ) {
    if (f.kind === "aqre") {
      if (
        !Array.isArray(f.counts) ||
        f.counts.length !== n * n ||
        !f.counts.every((v) => within(v, -1, n * n))
      )
        throw Error("Use a blank or whole number for each Aqre room.");
      for (const area of rooms(n, f.areas)) {
        const marked = area.filter((i) => f.counts[i] >= 0);
        if (marked.length > 1)
          throw Error("Two counts share a room. Select it with Count and choose one number.");
        if (f.counts[marked[0]] > area.length)
          throw Error("A room count exceeds its area. Extend the room or change the count.");
      }
    }
    return;
  }
  if (f.kind === "ships" || f.kind === "park") {
    if (f.kind === "park" && f.allowFull !== undefined && typeof f.allowFull !== "boolean")
      throw Error("Choose whether all cells may be covered.");
    if (
      !Array.isArray(f.pieces) ||
      !within(f.pieces.length, 1, n * n) ||
      !f.pieces.every(
        (x) =>
          typeof x === "string" &&
          !!piecePattern(x) &&
          (f.kind === "park" || (x.startsWith("I") && pieceSize(x) <= n)),
      ) ||
      f.pieces.reduce((s, x) => s + pieceSize(x), 0) > n * n
    )
      throw Error("Choose an inventory that fits the board.");
    if (
      f.kind === "ships" &&
      (!Array.isArray(f.totals) || f.totals.length !== 2 * n || !f.totals.every((v) => within(v, -1, n)))
    )
      throw Error("Give one total or blank for each row and column.");
    return;
  }
  if (f.kind === "mines") {
    if (f.total !== undefined && !within(f.total, 0, n * n))
      throw Error("Enter a mine total up to the grid area or leave it blank.");
    return;
  }
  if (f.kind === "template") return checkTemplate(n, f);
  if (f.kind === "tapa") {
    if (f.emptyWildcard !== undefined && typeof f.emptyWildcard !== "boolean")
      throw Error("Choose whether a lone Tapa wildcard allows zero.");
    if (f.printOrder !== undefined && (!Array.isArray(f.printOrder) || f.printOrder.length !== n*n ||
      !f.printOrder.every((s,i) => typeof s === "string" && (!s || parseTapa(s) === f.clues[i]))))
      throw Error("The printed run order must match the Tapa clue.");
    return;
  }
  if (hasSight(f.kind) || f.kind === "nurikabe" || f.kind === "kurotto") return;
  if (f.kind === "stars" && typeof f.regions === "boolean" && within(f.count, 1, Math.ceil(n / 2))) return;
  if (f.kind === "yin" && within(f.connected, 0, 3) && within(f.noSquare, 0, 3)) {
    if (f.tips !== undefined) checkTips(f.tips, () => false);
    return;
  }
  throw Error("Invalid layout rules.");
}

export function numberColors(f: Field & { kind: "cave" | "kuromasu" | "kurotto" }) {
  return f.requiredColors ?? (f.kind === "kurotto" ? 0 : 2);
}
const colorRule = [
  "Neither color is required.",
  "Shade at least one cell.",
  "Leave at least one cell light.",
  "Use both dark and light cells.",
];
export function fieldDescription(f: Field, n: number) {
  if (f.kind === "snake")
    return [
      "Draw one orthogonal snake without branches, cycles or orthogonal self-contact. Diagonal contact is allowed.",
      "The remaining orthogonally connected areas are eggs, one for each size in this list, including repeats. Sizes " +
        f.sizes.join(", ") +
        ".",
      "Double rings mark ends. Filled circles mark snake cells, hollow circles mark egg cells and numbers give egg sizes.",
      f.digits ? "Each egg of size k contains the digits 1 through k once each." : "",
    ]
      .filter(Boolean)
      .join(" ");
  if (f.kind === "template")
    return [templateRules(f.definition), "Filled circles are dark and hollow circles are light.", f.digits && linkDescription(n, f.allowed)].filter(Boolean).join(" ");
  const link =
    f.digits && f.allowed.length < n
      ? (f.kind === "stars" ? "Stars" : f.kind === "mines" ? "Mines" : "Dark cells") +
        " may only occupy digits " +
        f.allowed.join(", ") +
        ". Other cells may contain any digit."
      : "";
  if (f.kind === "ships" || f.kind === "park") {
    const ships = f.kind === "ships";
    const bank = [...new Set(f.pieces)]
      .map((name) => {
        const count = f.pieces.filter((x) => x === name).length;
        return count + " × " + (ships ? "length " + pieceSize(name) : name);
      })
      .join(", ");
    return (
      (ships
        ? "Place straight ships horizontally or vertically. Ships cannot touch, even diagonally. The fleet has " +
          bank +
          ". Totals count occupied cells. Waves mark water, large circles are submarines, triangles point out from ends, squares mark middles and small dots mark any ship cell. "
        : "Place the following pieces, allowing rotations and reflections. " +
          bank +
          ". Different pieces may only touch diagonally. " +
          (f.allowFull ? "Any clear cells must connect by sides. " : "Leave at least one clear cell. All clear cells must connect by sides. ") +
          "Filled circles must be covered and hollow circles must be clear. ") +
      link
    );
  }
  if (f.kind === "stars")
    return `Place ${f.count} star${f.count === 1 ? "" : "s"} per row and column${f.regions ? " and in each outlined region" : ""}. Stars cannot touch, even diagonally. A cross excludes a star. ${link}`.trim();
  if (f.kind === "cave" || f.kind === "kuromasu")
    return [
      colorRule[numberColors(f)],
      "Keep any light cells connected through shared sides. Each number counts itself and all light cells visible straight up, down, left and right. Dark cells block the view.",
      f.kind === "cave"
        ? "Every dark wall must reach the edge through dark cells joined by sides."
        : "Dark cells cannot share a side.",
      f.kind === "cave" && !f.circled && numberColors(f) === 1
        ? "Filled dots mark dark cells. A question mark is a light cell without a count."
        : "Filled dots mark dark cells and hollow dots mark light cells.",
      link,
    ]
      .join(" ")
      .trim();
  if (f.kind === "mines")
    return (
      (f.total === undefined
        ? "Place mines in empty cells. "
        : `Place exactly ${f.total} mine${f.total === 1 ? "" : "s"}. `) +
      "Each number counts mines in neighboring cells, including diagonals. Numbered cells are safe. Filled dots mark mines and hollow dots mark safe cells. " +
      link
    ).trim();
  if (f.kind === "streams") {
    const connected = f.connected ?? 1, square = f.noSquare ?? 1;
    return [
      "Read each clue from left to right or top to bottom. It gives the lengths of dark runs in order, separated by at least one light cell.",
      connected & 1 ? "Connect all dark cells through shared sides." : "",
      connected & 2 ? "Connect all light cells through shared sides." : "",
      square & 1 ? "No 2×2 area may be entirely dark." : "",
      square & 2 ? "No 2×2 area may be entirely light." : "",
      !f.allowEmpty ? "Shade at least one cell." : !(square & 2) ? "The grid may be all light if the run clues permit it." : "",
      f.runs.some((s) => /[?*]/.test(s)) ? "? means one run of any positive length. * means any number of runs, including none." : "",
      f.runs.includes("") ? "A blank gives no restriction." : "",
      f.runs.includes("0") ? "A 0 means no dark cells." : "",
      f.clues.some(Boolean) ? "Filled circles are dark and hollow circles are light." : "",
      link,
    ].filter(Boolean).join(" ");
  }
  if (f.kind === "aqre")
    return (
      "Connect all dark cells through shared sides. Shade at least one cell. Each numbered room contains exactly that many dark cells. The numbered cell may be dark. No four consecutive cells in a row or column may have the same color, even across room borders. Filled dots mark dark cells and hollow dots mark light cells. " +
      link
    ).trim();
  if (f.kind === "kurotto")
    return (
      (numberColors(f) ? colorRule[numberColors(f)] + " " : "") +
      "Keep circles light. Each number counts all cells in the orthogonally connected dark groups touching its circle on a side. Count each group once. Blank circles have no count. Filled dots mark dark cells and hollow dots mark light cells. " +
      link
    ).trim();
  if (f.kind === "nurikabe")
    return (
      (f.emptySea ? "Any sea cells must be orthogonally connected with no solid 2×2. The sea may be empty. " :
        "Shade one orthogonally connected sea with no solid 2×2. ") +
      "Each island of unshaded cells contains exactly one number giving its size. Islands may touch diagonally. Filled dots mark sea and hollow dots mark land. " +
      link
    ).trim();
  if (f.kind === "tapa")
    return (
      "Shade one nonempty orthogonally connected area with no fully shaded 2×2. Clue cells stay light. " +
      "Read the eight neighbors of each clue in a circle. Its numbers give the lengths of all runs of shaded neighbors, in any order. " +
      "Separate runs with at least one unshaded space. Zero means no shaded neighbors. " +
      (f.clues.some((v) => tapaWildcards.includes(v))
        ? f.emptyWildcard
          ? "A lone ? means zero or one shaded run. In a group each ? is one positive run. Run lengths may repeat. "
          : "Each ? represents one run of any positive length. Run lengths may repeat. "
        : "") +
      (f.clues.some((v) => v === 1 || v === 2)
        ? "Filled and hollow circles mark dark and light cells. "
        : "") +
      link
    ).trim();
  if (f.kind === "lits")
    return (
      "Shade four orthogonally connected cells in each purple room to form L, I, T or S. All shaded cells are connected and no 2×2 can be fully shaded. Equal shapes, including rotations and reflections, cannot share an edge. Filled and hollow circles mark shaded and unshaded cells. " +
      link
    ).trim();
  const colors = ["", "dark", "light", "each"];
  return [
    "Shade each cell dark or light. Filled and hollow circles mark dark and light cells.",
    f.connected ? `All cells of ${colors[f.connected]} color form one orthogonally connected area.` : "",
    f.noSquare ? `No 2×2 block may be entirely ${f.noSquare === 3 ? "one color" : colors[f.noSquare]}.` : "",
    link,
  ]
    .filter(Boolean)
    .join(" ");
}
