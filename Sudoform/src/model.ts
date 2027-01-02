import { squareName, validateExterior, type Exterior } from "./exterior.js";
import { validPlayerSource } from "./puzzlink-codec.js";
import { validateLogicalHints, type LogicalHint } from "./logical-hints.js";
import { validateMethods, type Method } from "./method-model.js";
import { validOrigin, type RuleOrigin } from "./library-item.js";
import { validateDrafts, type Undecided } from "./undecided.js";
import { parameterGroups, sharesParameters } from "./link-parameters.js";
import { brokenRule, checkLinked, letter, readings, sameValueRule, valueCheck, type Linked } from "./linked.js";
import { hasDigits, validateRoute, type Route } from "./route.js";
import type { Fillomino } from "./fillomino.js";
import { valueCount, markLimit, validLargeSizes, wideFill } from "./values.js";
import { validateBoundaries, validateChaos, type Chaos } from "./chaos.js";
import { validIntentions, type Intention } from "./intention-model.js";
import { type Field, validateField } from "./fields.js";
import {
  type Recipe,
  type Edge,
  describeRecipe,
  validateRecipe,
  needsDots,
  outsideRecipe,
  isStamp,
} from "./recipe.js";
import { validateCuts } from "./segments.js";
import { compileMachine, maxVisits, type Machine } from "./machine.js";
import { patternRule } from "./pattern.js";
import { type Join, joins, comparisons, branchLabel } from "./blocks.js";
export const tools = {
  shading: ["Shading", "Paint Yin-Yang clues, test connectivity and link colors to digits.", "#29304a"],
  group: [
    "Rule group",
    "Combine whole clues with AND, OR or a count. Each clue can use its own cells.",
    "#5841b4",
  ],
  values: ["Allowed digits", "Each marked cell contains one of the listed digits.", "#5841b4"],
  thermo: ["Thermometer", "Digits strictly increase from the bulb.", "#b8b8c0", "T"],
  arrow: ["Arrow", "The circle is the sum of the digits on the arrow.", "#909099", "A"],
  rellik: [
    "Rellik cage",
    "Digits in a ≠ cage are distinct. No nonempty subset may add to its clue, including one digit or the whole cage.",
    "#292931",
  ],
  tomtom: ["TomTom cage", "Use the indicated operation, or any one of +, −, × and ÷ if hidden. Start with the largest digit for subtraction and division. Digits may repeat where other rules allow.", "#292931"],
  killer: ["Killer cage", "Digits in each cage are distinct and add to the clue.", "#292931", "K"],
  renban: ["Renban", "Each line contains a set of consecutive digits in any order.", "#e397ed", "R"],
  whispers: ["Whispers", "Neighbors differ by at least the specified amount.", "#74d47c", "W"],
  palindrome: ["Palindrome", "The line reads the same from either end.", "#999aa3", "P"],
  dot: [
    "Kropki dots",
    "White dots join consecutive digits. Black dots join digits in a 1:2 ratio.",
    "#181820",
    "O",
  ],
  clone: ["Clone", "Matching labels mark cells that must contain the same digit.", "#7859bb"],
  quad: [
    "Quadruple",
    "The four cells around a circle include every digit shown, counting repetitions.",
    "#363240",
  ],
  multi: ["Multi-sum killer", "Digits are distinct and total one of the listed sums.", "#292931"],
  ratio: ["Ratio", "The larger digit is the smaller digit times the number on the dark dot.", "#292931"],
  difference: ["Difference", "The digits differ by the number on the white dot.", "#292931"],
  rowIndex: ["Row indexer", "An R cell in row Y containing X places Y in row X of its column.", "#1547aa"],
  colIndex: [
    "Column indexer",
    "A C cell in column Y containing X places Y in column X of its row.",
    "#ad2150",
  ],
  boxIndex: [
    "Region indexer",
    "A B cell in position Y containing X places Y in position X of its region, in reading order.",
    "#11815b",
  ],
  slow: ["Slow thermometer", "Digits never decrease from the bulb.", "#afc2ca"],
  lunchbox: [
    "Lunchbox",
    "Digits on each Lunchbox line are distinct. In path order, the digits between the smallest and largest sum to the clue.",
    "#e9a65f",
  ],
  lockout: ["Lockout line", "Digits on the line are strictly outside the range of the two diamonds.", "#9679cd"],
  between: ["Between line", "Interior digits lie strictly between the two endpoints.", "#9999a1"],
  double: ["Double arrow", "The endpoints add to the sum of the interior.", "#888892"],
  segmentSum: [
    "Segment sum line",
    "Dots split the line into segments with equal sums. Region borders do not split it.",
    "#3786cc",
  ],
  regionSum: ["Region sum line", "Each visit to a region has the same sum.", "#74b8ee"],
  zipper: [
    "Zipper",
    "Pairs equidistant from the ends have equal sums, equal to the center if present.",
    "#b994c5",
  ],
  modular: ["Modular line", "Any three consecutive digits have distinct remainders modulo three.", "#f2ac53"],
  entropy: [
    "Entropic line",
    "Any three consecutive digits come from three different bands (1–3, 4–6, 7–9).",
    "#db9677",
  ],
  nabner: ["Nabner", "No two digits anywhere on the line are equal or consecutive.", "#d8b156"],
  counting: ["Counting circles", "Each digit in a set of counting circles occurs exactly that many times in that set.", "#a5540c"],
  unique: ["Extra region", "Digits do not repeat in the outlined region.", "#8652de"],
  sum: ["Sum cage", "Digits add to the clue. Repeats are allowed.", "#5e6e97"],
  xv: ["XV", "Digits across X sum to 10 and across V sum to 5.", "#181820"],
  less: ["Less than", "The smaller digit is at the pointed end.", "#181820"],
  even: ["Even", "Squares contain even digits.", "#d3d4dc"],
  odd: ["Odd", "Circles contain odd digits.", "#d3d4dc"],
  min: ["Minimum", "Each marked digit is below all unmarked orthogonal neighbors.", "#9bcfef"],
  max: ["Maximum", "Each marked digit exceeds all unmarked orthogonal neighbors.", "#f3a6a6"],
  sandwich: [
    "Sandwich",
    "The clue is the sum between 1 and the highest digit in the indicated row or column.",
    "#14141c",
  ],
  xsum: [
    "X-sum",
    "The first digit X gives the length of the run starting at the clue. Its sum is the clue.",
    "#14141c",
  ],
  sky: ["Skyscraper", "The clue counts the record highs seen looking along the row or column.", "#14141c"],
  hiddenSky: [
    "Hidden Skyscraper",
    "A clue between bars gives the first hidden height looking inward. A taller or equal building blocks the view.",
    "#14141c",
  ],
  fullRank: [
    "Full Rank",
    "Read every row and column from both ends. Rank the sequences from smallest to largest, starting at 1. Each # clue gives the rank seen from that side. A clued sequence cannot tie.",
    "#14141c",
  ],
  noRankTies: [
    "No Full Rank ties",
    "All rows and columns read from both ends must give different sequences, including unclued entries.",
    "#6253ad",
  ],
  little: ["Little killer", "The indicated diagonal sums to the clue. Digits may repeat.", "#14141c"],
  knightmare: ["Knightmare", "Cells a knight’s move apart cannot sum to 5 or 15.", "#6253ad"],
  diagonalNC: ["Diagonal nonconsecutive", "Diagonally touching digits cannot be consecutive.", "#6253ad"],
  distance: ["Fixed taxicab", "Equal digits cannot be the specified Manhattan distance apart.", "#6253ad"],
  taxicab: ["Anti-taxicab", "Equal digits cannot be their own value apart in Manhattan distance.", "#6253ad"],
  diag: ["Main diagonal", "Digits do not repeat along the descending diagonal.", "#91bbf0"],
  antiDiag: ["Other diagonal", "Digits do not repeat along the ascending diagonal.", "#91bbf0"],
  knight: ["Anti-knight", "Equal digits cannot be a knight’s move apart.", "#6253ad"],
  king: ["Anti-king", "Equal digits cannot touch diagonally.", "#6253ad"],
  nc: ["Nonconsecutive", "Orthogonal neighbors cannot be consecutive.", "#6253ad"],
  negativeRatio: ["Negative ratio", "An edge without a dot cannot have a 1:2 ratio.", "#6253ad"],
  negativeDifference: [
    "Negative difference",
    "Digits across an edge without a dot cannot be consecutive.",
    "#6253ad",
  ],
  negativeXV: ["Negative XV", "Digits across an edge without X or V cannot sum to 5 or 10.", "#6253ad"],
  linked: ["Linked clues", "Tie input groups to the same unknowns, formulas and visuals.", "#6546cd"],
  machine: [
    "State machine",
    "Follow transitions along the line from the bulb. Finish in an accepting state.",
    "#188483",
  ],
  disjoint: ["Disjoint groups", "Digits in corresponding positions in the regions are distinct.", "#6253ad"],
  pattern: ["Pattern line", "Match the whole line from the bulb using a sequence of digit tests.", "#439fa6"],
  recipe: [
    "Rule builder",
    "Design global rules, pair graphs, segment comparisons and indexed cells.",
    "#6546cd",
  ],
  custom: ["Custom line", "Define which pairs of neighboring digits are allowed along a path.", "#5a9fe4"],
  shade: ["Cell color", "Paint the selected cells.", "#ffe395"],
  line: ["Decorative line", "Draw a path through cell centers.", "#a599ef"],
  circle: ["Circle", "Draw a circle around each digit.", "#e37786"],
  square: ["Rectangle", "Outline a rectangle between opposite cells.", "#5e8eda"],
  text: ["Text", "Add a label to a cell.", "#342354"],
  light: ["Initial light", "Select cells that start visible.", "#ffd86d"],
  reveal: ["Dynamic reveal", "Start with the trigger, then select the cells it reveals.", "#6957df"],
} satisfies Record<string, [string, string, string, string?]>;

export type Kind = keyof typeof tools;
export type Tool = Kind | "given" | "select" | "erase" | "region";
export const kinds = Object.keys(tools) as Kind[];
export const globals: Kind[] = [
  "diag",
  "antiDiag",
  "king",
  "knight",
  "nc",
  "negativeRatio",
  "negativeDifference",
  "negativeXV",
  "disjoint",
  "taxicab",
  "distance",
  "knightmare",
  "diagonalNC",
  "noRankTies",
];
export const negatives: Kind[] = ["negativeRatio", "negativeDifference", "negativeXV"];
export const negativeValues = (e: ElementSpec) =>
  e.numbers ?? (e.kind === "negativeRatio" ? [2] : e.kind === "negativeDifference" ? [1] : [5, 10]);
// Older documents and the C# solver treat either Kropki color as a mark.
export function coversNegative(p: Puzzle, kind: Kind, mark: ElementSpec) {
  if (kind === "negativeXV") return mark.kind === "xv";
  if (kind !== "negativeRatio" && kind !== "negativeDifference") return false;
  if (mark.kind !== "dot" && mark.kind !== "ratio" && mark.kind !== "difference") return false;
  if (p.eitherDotColor !== false) return true;
  const black = mark.kind === "ratio" || (mark.kind === "dot" && mark.value === 2);
  return black === (kind === "negativeRatio");
}
export const isLineDefinition = (k: string) => k === "machine" || k === "custom" || k === "pattern";
export const cosmetics: Kind[] = ["shade", "line", "circle", "square", "text"];
export const fog: Kind[] = ["light", "reveal"];
export const physical = (k: Kind) => !cosmetics.includes(k) && !fog.includes(k);
export const outside: Kind[] = ["sandwich", "xsum", "sky", "hiddenSky", "little", "fullRank"];
export const edges: Kind[] = ["dot", "xv", "less", "difference", "ratio"];
export const singles: Kind[] = [
  "values",
  "even",
  "odd",
  "min",
  "max",
  "rowIndex",
  "colIndex",
  "boxIndex",
  "light",
  "shade",
  "circle",
  "text",
];
export const hasValueChoices = (k: Kind) =>
  outside.includes(k) || k === "tomtom" || k === "killer" || k === "rellik" || k === "sum" || k === "lunchbox";
export const cages: Kind[] = ["killer", "tomtom", "rellik", "unique", "sum", "multi"];
export const defaultGap = (k: "lockout" | "whispers", n: number) =>
  k === "lockout" ? Math.min(4, n - 1) : Math.ceil(n / 2);
export const minCells = (k: Kind) =>
  globals.includes(k) || k === "recipe" || k === "group" || k === "shading"
    ? 0
    : k === "linked" || k === "counting" || singles.includes(k) || cages.includes(k)
      ? 1
      : ["between", "double", "zipper"].includes(k)
        ? 3
        : 2;

// Bit 1 is dark and bit 2 is light. Zero represents an unmarked clue.
export interface Shading {
  clues: number[];
  connected: number;
  noSquare: number;
  dark: number[];
}
export interface ElementSpec {
  library?: RuleOrigin;
  shading?: Shading;
  kind: Kind;
  cells: number[];
  group?: Join & { children: ElementSpec[]; shared?: boolean };
  crossRegions?: boolean;
  color?: string;
  width?: number;
  value?: number;
  operation?: import("./tomtom.js").Operator;
  label?: string;
  recipe?: Recipe;
  triggers?: number;
  linked?: Linked;
  marks?: Edge[];
  pattern?: string;
  machine?: Machine;
  cuts?: number[];
  description?: string;
  // Allowed digits, required quadruple digits, or totals for multi-sum and negative clues.
  numbers?: number[];
  // A directed binary relation. Row i is the bit mask allowed after i + 1.
  table?: number[];
}
export interface Technique {
  name: string;
  kind: Kind;
  depth: number;
}
export interface Marks {
  // Fillomino sizes beyond the two 16-bit pencilmark masks.
  largeSizes?: { center: number[][]; corner: number[][] };
  center: number[];
  corner: number[];
}
export interface Houses {
  rows: boolean;
  columns: boolean;
  regions: boolean;
}
export interface Puzzle {
  puzzLinkSource?: string;
  perimeterFog?: boolean;
  trimFog?: boolean;
  exterior?: Exterior;
  field?: Field;
  chaos?: Chaos;
  route?: Route;
  fill?: Fillomino;
  oneUp?: { walls: import("./chaos.js").Edge[] };
  intentions?: Intention[];
  hints?: LogicalHint[];
  methods?: Method[];
  houses?: Houses;
  shadeSketch?: Shading;
  givenMarks?: Marks;
  centerHints?: boolean;
  eitherDotColor?: boolean;
  undecided?: Undecided[];
  notes?: Marks;
  version: 1;
  n: number;
  title: string;
  author: string;
  rules: string;
  regions: number[];
  givens: number[];
  elements: ElementSpec[];
  techniques: Technique[];
}

export const range = (n: number) => Array.from({ length: n }, (_, i) => i);
export const rc = (i: number, n: number) => `r${1 + Math.floor(i / n)}c${1 + (i % n)}`;
export const symbol = (d: number) => (d ? d.toString(17).toUpperCase() : "");
export const isKind = (key: string): key is Kind => typeof key === "string" && Object.hasOwn(tools, key);
export function leaves(elements: ElementSpec[]): ElementSpec[] {
  if (!elements.some((e) => e.group)) return elements;
  return elements.flatMap((e) => (e.group ? leaves(e.group.children) : [e]));
}
export function groupCells(children: ElementSpec[]) {
  return [...new Set(children.flatMap((e) => (e.marks ? e.marks.flat() : e.cells)))];
}
export function loopPath(e: ElementSpec): boolean {
  if (e.group?.shared) return e.group.children.length > 0 && e.group.children.every(loopPath);
  return e.recipe?.type === "groups" && e.recipe.shape === "loop";
}
export function canSharePath(e: ElementSpec): boolean {
  if (e.group) return e.group.children.every(canSharePath);
  return (
    physical(e.kind) &&
    !globals.includes(e.kind) &&
    !edges.includes(e.kind) &&
    !outside.includes(e.kind) &&
    !["linked", "quad", "shading", "clone", "min", "max"].includes(e.kind) &&
    (!e.recipe || (!!e.cells.length && !isStamp(e.recipe) && !outsideRecipe(e.recipe)))
  );
}
export function bindPath(e: ElementSpec, cells: number[]) {
  e.cells = cells.slice();
  if (e.group) for (const child of e.group.children) bindPath(child, cells);
}
export function onPath(e: ElementSpec, cells: number[]) {
  const copy = structuredClone(e);
  bindPath(copy, cells);
  return copy;
}
export function ambiguousLine(cells: number[] = []) {
  const e = ruleGroup("any", [
    { kind: "regionSum", cells: cells.slice() },
    { kind: "renban", cells: cells.slice() },
  ]);
  e.group!.shared = true;
  e.color = "#6b7e99";
  e.width = 11;
  e.label = "Ambiguous line";
  return e;
}
export function ruleGroup(join: Join["join"], children: ElementSpec[]): ElementSpec {
  return { kind: "group", cells: groupCells(children), group: { join, children } };
}
export const nameOf = (e: ElementSpec) =>
  (isLineDefinition(e.kind) || e.kind === "linked" || e.kind === "recipe" || e.kind === "group") && e.label
    ? e.label
    : tools[e.kind][0];
export function ruleFor(e: ElementSpec, p: Puzzle): string {
  if (e.kind === "tomtom" && e.value === undefined)
    return "Blank and question-mark outlines impose no arithmetic restriction.";
  if (e.shading) {
    const s = e.shading;
    const colors = ["", "dark", "light", "either"];
    const linked =
      "Shade cells containing " +
      s.dark.map(symbol).join(", ") +
      " dark and the others light. Filled and hollow circles give dark and light cells respectively.";
    const connected =
      s.connected === 3
        ? "Each color forms one orthogonally connected area."
        : s.connected
          ? "The " + colors[s.connected] + " cells form one orthogonally connected area."
          : "";
    const square = s.noSquare
      ? `No 2×2 block can be entirely ${s.noSquare === 3 ? "one color" : colors[s.noSquare]}.`
      : "";
    return [linked, connected, square].filter(Boolean).join(" ");
  }
  if (e.group) {
    if (e.description?.trim()) return e.description.trim();
    const clauses = e.group.children.map((child) => {
      if (child.group) return ruleFor(child, p);
      const at = e.group!.shared || (child.kind === "machine" && new Set(child.cells).size < child.cells.length)
        ? ""
        : child.cells.map((i) => rc(i, p.n)).join("–");
      const param =
        child.kind === "dot"
          ? child.value === 2
            ? "black"
            : "white"
          : child.kind === "xv"
            ? child.value === 5
              ? "V"
              : "X"
            : (child.value ?? child.numbers?.join(", "));
      return [nameOf(child), param, at, e.group!.shared ? "—" : "", ruleFor(child, p)]
        .filter((x) => x !== undefined && x !== "")
        .join(" ");
    });
    if (!e.group.shared) return `${branchLabel(e.group)} of [${clauses.join(" | ")}]`;
    const requirement = {
      any: "At least one rule must hold",
      one: "Exactly one rule must hold",
      all: "All rules must hold",
      none: "No rule may hold",
      count: `The number of rules that hold must be ${comparisons[e.group.operator ?? "eq"]} ${e.group.threshold ?? 1}`,
    }[e.group.join];
    return `${requirement} on this line. ` + clauses.map((text, i) => `(${i + 1}) ${text}`).join(" ");
  }
  if (e.kind === "regionSum" && e.crossRegions)
    return tools.regionSum[1] + " The line must cross a region boundary.";
  if (e.kind === "entropy" && e.cells.length === 2)
    return "The two digits belong to different bands (1–3, 4–6, 7–9).";
  if (e.kind === "modular" && e.cells.length === 2)
    return "The two digits have different remainders modulo three.";
  if (e.kind === "sandwich" && (!enabled(p).rows || !enabled(p).columns))
    return `The clued line contains exactly one 1 and one ${p.n}. Digits between them sum to the clue.`;
  if (e.kind === "values") return `Each marked cell contains one of ${e.numbers!.map(symbol).join(", ")}.`;
  if (
    e.linked &&
    ((e.description === sameValueRule && e.linked.checks === valueCheck(e.linked.inputs.length)) ||
      (e.description === brokenRule && e.linked.checks === valueCheck(e.linked.inputs.length, "matchSums") &&
        e.linked.inputs.some((input) => input.shape === "none")))
  ) {
    // Describe the current binding, even after a stamp moves or a source
    // clue is deleted. A hidden input must still be identifiable in play.
    const groups = e.linked.inputs.map(({ indices, read }, k) => {
      const path = indices.map((j) => e.cells[j]);
      const other = p.elements.find((clue) =>
        clue.kind !== "linked" && clue.cells.length === path.length &&
        clue.cells.every((id, j) => id === path[j]),
      );
      const positions = path.map((i) => squareName(p.n, i));
      const where = other
        ? nameOf(other) + " at " + positions[0]
        : positions.join(", ");
      const title = e.description === brokenRule ? (k ? "Arrow " + letter(k) : "Circles") : letter(k);
      return title + " · " + (read === "digit" ? "" : readings[read] + " · ") + where;
    });
    return e.description + "\n" + groups.join("\n");
  }
  if (e.linked)
    return e.description?.trim() || [e.linked.unknowns, e.linked.checks].filter(Boolean).join("\n");
  if (e.kind === "recipe") return e.description?.trim() || describeRecipe(e);
  if (e.kind === "machine") {
    const mode = e.machine?.boundary;
    let description = e.description!;
    if (new Set(e.cells).size < e.cells.length) {
      // The same physical edge may carry a dot on only one pass. A drawing
      // alone cannot communicate that order to a SudokuPad solver.
      const dots = new Set(e.cuts);
      const path = e.cells.map((i, j) => (j ? (dots.has(j) ? " | " : " → ") : "") + squareName(p.n, i));
      description += " Read the same digit on every visit. Follow " + path.join("") + ".";
    }
    if (mode === "restart")
      return (
        "Dots split the line. Apply this rule separately to each segment, reading from the bulb. " +
        description
      );
    if (mode === "symbol")
      return "Read from the bulb. Each dot between cells marks a segment break. " + description;
    return description;
  }
  if (negatives.includes(e.kind)) {
    const list = negativeValues(e)
      .map((v) => (e.kind === "negativeRatio" ? "1:" + v : v))
      .join(" or ");
    if (e.kind === "negativeXV") return `Orthogonal neighbors without X or V cannot sum to ${list}.`;
    const ratio = e.kind === "negativeRatio";
    const dot = p.eitherDotColor !== false ? "a dot of either color" : ratio ? "a black dot" : "a white dot";
    return `Orthogonal neighbors without ${dot} cannot have a ${ratio ? "ratio" : "difference"} of ${list}.`;
  }
  if (e.kind === "pattern")
    return e.description?.trim() || `From the bulb, the entire line matches the pattern ${e.pattern}.`;
  if (e.kind === "distance")
    return `Equal digits cannot be exactly ${e.value} orthogonal steps apart by the shortest route.`;
  if (e.kind === "clone") return `All cells marked ${e.label} contain the same digit.`;
  if (e.kind === "custom")
    return `Starting at the bulb, adjacent digits must form one of these ordered pairs ${e
      .table!.flatMap((mask, i) =>
        range(e.table!.length)
          .filter((j) => mask & (1 << j))
          .map((j) => symbol(i + 1) + symbol(j + 1)),
      )
      .join(", ")}.`;
  if (e.kind === "lockout")
    return `The two diamonds differ by at least ${e.value}. Each interior digit is less than both diamonds or greater than both.`;
  return e.kind === "whispers" ? `Neighbors differ by at least ${e.value ?? 5}.` : tools[e.kind][1];
}

export function blank(n = 9, boxHeight?: number): Puzzle {
  let h = boxHeight ?? Math.floor(Math.sqrt(n));
  while (n % h) h--;
  return {
    version: 1,
    n,
    title: "Untitled puzzle",
    author: "",
    rules: "",
    regions: range(n * n).map((i) => Math.floor(i / (n * h)) * h + Math.floor(((i % n) * h) / n)),
    givens: Array(n * n).fill(0),
    elements: [],
    techniques: [],
  };
}

// A given center list is a domain restriction, even when a playtest
// value has been entered over it. Corner lists are positional hints.
export function initialMask(p: Puzzle, i: number) {
  if (wideFill(p)) throw Error("Use Fillomino size candidates for this puzzle.");
  const full = markLimit(p);
  return (
    (p.givens[i] ? 1 << (p.givens[i] - 1) : full) & (p.centerHints ? full : p.givenMarks?.center[i] || full)
  );
}

export function enabled(p: Puzzle): Houses {
  const h = p.houses ?? { rows: true, columns: true, regions: true };
  return p.chaos ? { ...h, regions: false } : h;
}

// Rows and columns always exist. Indexers may also need full-sized boxes
// even when none of these collections enforce digit uniqueness.
export function geometry(p: Puzzle, requireBoxes = true) {
  const { n, regions } = p;
  const idx = range(n);
  const rows = idx.map((r) => idx.map((c) => r * n + c));
  const cols = idx.map((c) => idx.map((r) => r * n + c));
  const boxes = idx.map(() => [] as number[]);
  regions.forEach((r, i) => boxes[r].push(i));
  if (requireBoxes && boxes.some((box) => box.length !== n)) throw Error(`Each region needs ${n} cells.`);
  return [...rows, ...cols, ...boxes];
}

export function groups(p: Puzzle) {
  const h = enabled(p);
  return geometry(p, h.regions).filter((_, i) => (i < p.n ? h.rows : i < 2 * p.n ? h.columns : h.regions));
}

export function ray(n: number, a: number, b: number, diagonal: boolean) {
  const y = Math.floor(a / n),
    x = a % n;
  const dy = Math.sign(Math.floor(b / n) - y),
    dx = Math.sign((b % n) - x);
  const on = (r: number, c: number) => r >= 0 && r < n && c >= 0 && c < n;
  if (!on(y, x) || (!dy && !dx) || (!!dy && !!dx) !== diagonal || on(y - dy, x - dx)) return [];
  const cells: number[] = [];
  for (let r = y, c = x; on(r, c); r += dy, c += dx) cells.push(r * n + c);
  return cells;
}

export function block(n: number, i: number) {
  if (i % n === n - 1 || i >= n * (n - 1)) return [];
  return [i, i + 1, i + n, i + n + 1];
}

export function validate(p: Puzzle): Puzzle {
  return checkDocument(p, 0);
}

// Solver-only bindings can refer to digit slots beyond the physical grid.
// Never relax the address checks on a puzzle file or editor transaction.
export function checkDigitBindings(p: Puzzle, extra: number) {
  if (!Number.isSafeInteger(extra) || extra < 1 || extra > 4096 ||
      p.chaos || p.field || p.route || p.exterior || p.fill || p.oneUp)
    throw Error("Use named digits with a fixed digit grid and 1 to 4,096 extra positions.");
  checkDocument(p, extra);
}

// Replication in a solver input can exceed the editor's rule count.
// Keep normal cell bounds and all document checks on these expanded rules.
export function checkExpandedRules(p: Puzzle) {
  return checkDocument(p, 0, true);
}

function checkDocument(p: Puzzle, extra: number, expanded = extra > 0): Puzzle {
  const { n } = p;
  const integer = (v: number, lo: number, hi: number) => Number.isInteger(v) && v >= lo && v <= hi;
  const array = (a: number[], len: number, lo: number, hi: number) =>
    Array.isArray(a) && a.length === len && a.every((v) => integer(v, lo, hi));
  if (
    p.version !== 1 ||
    (p.puzzLinkSource !== undefined && !validPlayerSource(p.puzzLinkSource)) ||
    (p.houses !== undefined &&
      (!p.houses ||
        ![p.houses.rows, p.houses.columns, p.houses.regions].every((x) => typeof x === "boolean"))) ||
    (p.centerHints !== undefined && typeof p.centerHints !== "boolean") ||
    (p.perimeterFog !== undefined && typeof p.perimeterFog !== "boolean") ||
    (p.trimFog !== undefined && typeof p.trimFog !== "boolean") ||
    (p.eitherDotColor !== undefined && typeof p.eitherDotColor !== "boolean") ||
    !integer(n, 4, 16) ||
    !array(p.givens, n * n, 0, valueCount(p)) ||
    !array(p.regions, n * n, 0, n - 1) ||
    !Array.isArray(p.elements) ||
    p.elements.length > (expanded ? 20000 : 2000) ||
    ![p.title, p.author, p.rules].every((s) => typeof s === "string") ||
    !Array.isArray(p.techniques) ||
    !p.techniques.every(
      (t) => typeof t.name === "string" && isKind(t.kind) && physical(t.kind) && integer(t.depth, 1, 4),
    )
  )
    throw Error("Invalid Pencilshire puzzle.");
  validateLogicalHints(p.hints);
  validateMethods(p.methods);
  if (p.oneUp !== undefined) {
    if (!p.oneUp || !hasDigits(p) || p.fill) throw Error("One Up walls need a digit grid.");
    validateBoundaries(n, { joins: [], borders: p.oneUp.walls });
  }
  if (p.fill !== undefined) {
    if (!p.fill || !integer(p.fill.max, 1, n * n))
      throw Error(`Choose a maximum Fillomino size from 1 to ${n * n}.`);
    if (
      p.field ||
      p.chaos ||
      p.route ||
      Object.values(enabled(p)).some(Boolean) ||
      p.elements.some((e) => !cosmetics.includes(e.kind))
    )
      throw Error("Use a standalone Fillomino grid for these size clues.");
    validateBoundaries(n, p.fill);
  }
  if (p.route !== undefined) validateRoute(p, p.route);
  if (p.exterior !== undefined) validateExterior(p, p.exterior);
  if (p.chaos !== undefined) {
    validateChaos(n, p.chaos);
    if (p.field?.digits === false) throw Error("Chaos Construction needs a digit grid.");
  }
  if (p.intentions !== undefined && !validIntentions(p, p.intentions)) throw Error("Invalid intentions.");
  if (p.field !== undefined) validateField(p, p.field);
  if (
    !hasDigits(p) &&
    (p.givens.some(Boolean) ||
      p.givenMarks ||
      p.notes ||
      p.elements.some((e) => e.kind !== "linked" && !cosmetics.includes(e.kind)) ||
      Object.values(enabled(p)).some(Boolean))
  )
    throw Error("Digit rules, givens and notes require a digit grid.");
  for (const marks of [p.givenMarks, p.notes])
    if (
      marks !== undefined &&
      (!marks ||
        !array(marks.center, n * n, 0, markLimit(p)) ||
        !array(marks.corner, n * n, 0, markLimit(p)) ||
        (marks.largeSizes !== undefined &&
          (!marks.largeSizes ||
            !p.fill ||
            ![marks.largeSizes.center, marks.largeSizes.corner].every(
              (rows) =>
                Array.isArray(rows) && rows.length === n * n && rows.every((row) => validLargeSizes(row, p)),
            ))))
    )
      throw Error("Invalid pencilmarks.");
  function checkShading(s: Shading) {
    if (
      !s ||
      !array(s.clues, n * n, 0, 2) ||
      !integer(s.connected, 0, 3) ||
      !integer(s.noSquare, 0, 3) ||
      !s.dark?.length ||
      !array(s.dark, s.dark.length, 1, n) ||
      s.dark.length >= n ||
      new Set(s.dark).size !== s.dark.length
    )
      throw Error("Choose at least one dark and one light digit and valid shading clues.");
  }
  if (p.shadeSketch !== undefined) checkShading(p.shadeSketch);
  // A replicated constraint can expand to thousands of short branches
  // when compiled for comparison. The document limits remain unchanged.
  let remaining = expanded ? 150000 : 10000;
  function check(elements: ElementSpec[], depth: number) {
    if (depth > 16 || (remaining -= elements.length) < 0)
      throw Error("This rule group is too large or deeply nested.");
    const marks = new Set<string>();
    for (const e of elements) {
      const k = e.kind,
        len = e.cells.length;
      if (
        !isKind(k) ||
        (e.library !== undefined && !validOrigin(e.library)) ||
        (e.crossRegions !== undefined && (k !== "regionSum" || typeof e.crossRegions !== "boolean")) ||
        (e.triggers !== undefined && (k !== "reveal" || !integer(e.triggers, 1, len - 1))) ||
        !array(e.cells, len, 0, p.perimeterFog && fog.includes(k) ? (n + 2) ** 2 - 1 : n * n + extra - 1) ||
        (k === "reveal" && e.cells.slice(0, e.triggers ?? 1).some((i) => i >= n * n)) ||
        len > (k === "machine" ? maxVisits : p.perimeterFog && fog.includes(k) ? (n + 2) ** 2 : n * n + extra) ||
        len < minCells(k) ||
        (k !== "machine" && new Set(e.cells).size !== len) ||
        (edges.includes(k) && len !== 2) ||
        (e.color !== undefined && (typeof e.color !== "string" || !/^#[0-9a-f]{6}$/i.test(e.color))) ||
        (k === "tomtom"
          ? e.value === undefined
            ? (e.label !== "" && e.label !== "?") || e.operation !== undefined
            : !integer(e.value, -n*n*n, Number.MAX_SAFE_INTEGER)
          : e.value !== undefined && !integer(e.value, 0, n * n * n)) ||
        (e.operation !== undefined && (k !== "tomtom" || !["+","-","*","/"].includes(e.operation))) ||
        (e.width !== undefined && !(typeof e.width === "number" && e.width >= 1 && e.width <= 48)) ||
        (e.label !== undefined && typeof e.label !== "string") ||
        (k === "rellik" && (!integer(e.value!, 1, n * n * n) || len > n)) ||
        (k === "lunchbox" && (!integer(e.value!, 0, n * n) || len > n)) ||
        (["sum", "killer"].includes(k) && !integer(e.value!, 1, n * n * n)) ||
        (outside.includes(k) &&
          (!integer(e.value!, k === "sandwich" ? 0 : 1, k === "fullRank" ? 4 * n : k === "hiddenSky" ? n : n * n) ||
            ray(n, e.cells[0], e.cells[1], k === "little").join() !== e.cells.join())) ||
        (edges.includes(k) &&
          Math.abs((e.cells[0] % n) - (e.cells[1] % n)) +
            Math.abs(Math.floor(e.cells[0] / n) - Math.floor(e.cells[1] / n)) !==
            1) ||
        (k === "quad" &&
          (len !== 4 ||
            block(n, e.cells[0]).join() !== e.cells.join() ||
            !e.numbers?.length ||
            e.numbers.length > 4 ||
            !array(e.numbers, e.numbers.length, 1, n))) ||
        (k === "multi" &&
          (!e.numbers?.length ||
            e.numbers.length > 16 ||
            !array(e.numbers, e.numbers.length, 1, (n * (n + 1)) / 2))) ||
        (k === "clone" &&
          (typeof e.label !== "string" ||
            !/^[A-Z0-9]{1,3}$/.test(e.label) ||
            elements.some((other) => other !== e && other.kind === k && other.label === e.label))) ||
        (k === "distance" && !integer(e.value!, 1, 2 * n - 2)) ||
        (k === "difference" && !integer(e.value!, 1, n - 1)) ||
        (k === "ratio" && !integer(e.value!, 2, n)) ||
        ((k === "whispers" || k === "lockout") && !integer(e.value!, 1, n - 1)) ||
        (k === "pattern" && (typeof e.pattern !== "string" || typeof e.description !== "string")) ||
        (k === "custom" && !array(e.table!, n, 0, (1 << n) - 1))
      )
        throw Error("Invalid element or parameter.");
      if (k === "linked") {
        checkLinked(p, e);
        if (p.chaos && /\bbox\b/.test(e.linked!.checks)) throw Error("Box numbers need fixed regions.");
      } else if (e.linked !== undefined) throw Error("Unexpected linked inputs.");
      if (k === "shading") {
        if (len) throw Error("Shading applies to the entire board.");
        checkShading(e.shading!);
      } else if (e.shading !== undefined) throw Error("Unexpected shading.");
      if (depth && !physical(k)) throw Error("Each branch needs a solving rule.");
      if (
        k === "values" &&
        (!e.numbers?.length ||
          e.numbers.length > n ||
          !array(e.numbers, e.numbers.length, 1, n) ||
          new Set(e.numbers).size !== e.numbers.length)
      )
        throw Error("Choose at least one allowed digit.");
      if (k === "group") {
        const g = e.group;
        if (
          !g ||
          typeof g.join !== "string" ||
          !Object.hasOwn(joins, g.join) ||
          !Array.isArray(g.children) ||
          !g.children.length ||
          (e.description !== undefined && typeof e.description !== "string") ||
          (g.operator !== undefined &&
            (typeof g.operator !== "string" || !Object.hasOwn(comparisons, g.operator))) ||
          (g.threshold !== undefined && !integer(g.threshold, 0, 10000))
        )
          throw Error("Each group needs a comparison and at least one rule.");
        check(g.children, depth + 1);
        if (g.shared !== undefined && typeof g.shared !== "boolean")
          throw Error("Invalid shared line option.");
        if (
          g.shared &&
          (!canSharePath(e) ||
            e.cells.length < 2 ||
            leaves(g.children).some((child) => child.cells.join() !== e.cells.join()))
        )
          throw Error("Every branch on a shared line must follow its cells in order.");
        if (groupCells(g.children).join() !== e.cells.join())
          throw Error("Check the cells in the rule group.");
      } else if (e.group !== undefined) throw Error("Unexpected group.");
      if (negatives.includes(k) && e.numbers !== undefined) {
        const lo = k === "negativeDifference" ? 1 : k === "negativeRatio" ? 2 : 3;
        const hi = k === "negativeDifference" ? n - 1 : k === "negativeRatio" ? n : Math.max(10, 2 * n - 1);
        if (
          !e.numbers.length ||
          !array(e.numbers, e.numbers.length, lo, hi) ||
          new Set(e.numbers).size !== e.numbers.length
        )
          throw Error(`Use distinct numbers from ${lo} to ${hi}.`);
      }
      if (k === "recipe") {
        validateRecipe(e, n);
        if (isStamp(e.recipe)) {
          if (marks.has(e.label!)) throw Error("Custom mark sets need different names.");
          marks.add(e.label!);
        }
        if (
          outsideRecipe(e.recipe) &&
          ray(
            n,
            e.cells[0],
            e.cells[1],
            e.recipe?.type === "groups" && e.recipe.shape === "little",
          ).join() !== e.cells.join()
        )
          throw Error("Start outside clues at the edge and draw inward.");
        if (needsDots(e.recipe)) validateCuts(e.cuts!, len, true);
      } else if (e.recipe !== undefined || e.marks !== undefined) throw Error("Unexpected custom rule.");
      if (
        e.cuts !== undefined &&
        !needsDots(e.recipe) &&
        k !== "segmentSum" &&
        !(k === "machine" && e.machine?.boundary)
      )
        throw Error("This rule does not use segment dots.");
      if (k === "segmentSum" || e.cuts !== undefined) validateCuts(e.cuts!, len, k === "segmentSum");
      if (k === "machine") {
        if (!e.label?.trim() || typeof e.description !== "string" || !e.description.trim())
          throw Error("Name the state machine and give solvers a rule.");
        compileMachine(e.machine!, n);
      }
      if (k === "pattern") patternRule(e.pattern!, n, e.cells);
    }
  }
  check(p.elements, 0);
  parameterGroups(p.elements);
  validateDrafts(p);
  const tests: ElementSpec[] = [];
  for (const t of p.intentions ?? []) if (t.constraint) {
    check([t.constraint], 1);
    if(sharesParameters(t.constraint))tests.push(t.constraint);
  }
  if(tests.length)parameterGroups(p.elements,tests);
  return p;
}
