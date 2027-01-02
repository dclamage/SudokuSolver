import {
  outside,
  type ElementSpec,
  type Kind,
  type Puzzle,
  type Tool,
  globals,
  isKind,
  kinds,
  tools,
} from "./model.js";
import { isSumLine } from "./recipe.js";
import { examples } from "./recipe-presets.js";

// Palette presets share the document format, solver and export with the full editors.
export const markers = {
  white: { kind: "dot", value: 1, title: "White dot", hint: "Kropki · consecutive", key: "O" },
  black: { kind: "dot", value: 2, title: "Black dot", hint: "Kropki · ratio 1:2", key: "B" },
  x: { kind: "xv", value: 10, title: "Sum 10", hint: "XV · adjacent digits sum to 10", key: "" },
  v: { kind: "xv", value: 5, title: "Sum 5", hint: "XV · adjacent digits sum to 5", key: "" },
} as const;
export type Marker = keyof typeof markers;
export const markerKeys = Object.keys(markers) as Marker[];
export const isMarker = (k: string): k is Marker => Object.hasOwn(markers, k);
export function toolKey(tool: Tool, e?: ElementSpec) {
  if (tool === "dot") return e?.value === 2 ? "black" : "white";
  if (tool === "xv") return e?.value === 5 ? "v" : "x";
  return tool;
}

// The center of an edge is unambiguous. Near intersections and cell centers,
// leave the existing tap-two-cells and drag gestures available.
export function edgeAt(n: number, x: number, y: number): [number, number] | undefined {
  const col = Math.floor(x),
    row = Math.floor(y);
  if (row < 0 || col < 0 || row >= n || col >= n) return;
  const vertical = Math.round(x),
    horizontal = Math.round(y);
  if (vertical > 0 && vertical < n && Math.abs(x - vertical) <= 0.24 && Math.abs(y - row - 0.5) < 0.27) {
    const right = row * n + vertical;
    return [right - 1, right];
  }
  if (
    horizontal > 0 &&
    horizontal < n &&
    Math.abs(y - horizontal) <= 0.24 &&
    Math.abs(x - col - 0.5) < 0.27
  ) {
    const below = horizontal * n + col;
    return [below - n, below];
  }
}

export function markerIndex(elements: ElementSpec[], kind: Kind, cells: number[]) {
  return elements.findLastIndex(
    (e) =>
      e.kind === kind && e.cells.length === 2 && e.cells.includes(cells[0]) && e.cells.includes(cells[1]),
  );
}

export function toggleMarker(p: Puzzle, e: ElementSpec) {
  const index = markerIndex(p.elements, e.kind, e.cells);
  if (index < 0) p.elements.push(e);
  else if (toolKey(e.kind, p.elements[index]) === toolKey(e.kind, e)) p.elements.splice(index, 1);
  else p.elements[index] = e;
}

export const mainGlobals: Kind[] = ["knight", "king", "nc"];
export const categories: [string, string[]][] = [
  ["Dots and edges", [...markerKeys, "difference", "ratio", "less", "quad"]],
  [
    "Lines and arrows",
    [
      "thermo",
      "slow",
      "arrow",
      "broken",
      "double",
      "renban",
      "whispers",
      "palindrome",
      "regionSum",
      "segmentSum",
      "ten",
      "between",
      "lockout",
      "lunchbox",
      "entropy",
      "modular",
      "zipper",
      "nabner",
    ],
  ],
  ["Cages and regions", ["killer", "tomtom", "rellik", "sum", "multi", "unique", "counting", "clone", "same"]],
  ["Cell markers", ["values", "even", "odd", "min", "max", "rowIndex", "colIndex", "boxIndex"]],
  ["Outside clues", ["sandwich", "xsum", "little", "sky", "hiddenSky", "fullRank"]],
  ["Global constraints", globals],
  ["Custom constraints", ["shading", "group", "linked", "recipe", "machine", "custom", "pattern"]],
];
const synonyms: Record<string, string> = {
  linked: "linked clues shared variables unknowns candy dots conditional math formula trigger",
  diag: "negative diagonal descending",
  antiDiag: "positive diagonal ascending",
  white: "white kropki dots difference consecutive",
  black: "black kropki dots ratio double",
  x: "xv sum 10",
  v: "xv sum 5",
  less: "inequality greater than",
  difference: "numbered white dot",
  ratio: "numbered black dot",
  regionSum: "rsl",
  segmentSum: "dotted segmented region sum line arbitrary equal sums",
  whispers: "german whispers",
  tomtom: "math arithmetic cage mathdoku calcudoku kenken hidden operator add subtract multiply divide product quotient",
  rellik: "rellik anti killer banned sum forbidden subset not equal",
  lunchbox: "lunch box sandwich line sum ordered cage",
  hiddenSky: "hidden skyscrapers first hidden height first blocked building invisible outside clue",
  broken: "broken arrows loose circles missing bulbs unordered sums detached arrows",
  same: "same values same digits matching multisets unordered groups copycat",
  ten: "ten lines ten loop sum line sum loop 10 lines",
  lockout: "lock out diamonds minimum difference outside",
  counting: "counting circles circled occurrences frequency digits repetitions self descriptive",
  unique: "unique different values irregular partial jigsaw no repeats no-repeat grow extra regions",
  light: "fog lights",
  reveal: "custom fog clearing",
  group: "logical or and xor count conditions branches alternatives exactly one",
  shading: "yin yang dark light connected no monochrome 2x2",
  shade: "highlight color",
  grid: "new puzzle grid settings",
  region: "regions jigsaw irregular",
  given: "given digits",
  select: "select edit",
  erase: "erase remove delete",
  cosmetics: "cosmetics",
  fog: "fog of war",
  nc: "non consecutive",
  recipe: Object.values(examples).join(" ") +
    " neighbors global chess moves leaper pair graph symbols negative custom rules marks marked edges consecutive segments sliding windows index lookup",
  machine: "state machines finite automaton automata custom line fsm nfa dfa loop revisit repeated cells",
  negativeRatio: "negative black kropki dots ratio all given",
  negativeDifference: "negative white kropki dots difference all given",
  negativeXV: "negative xv x v sums all given",
};
const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
export function matchingTools(
  query: string,
  keys: string[] = [
    "given",
    "select",
    "erase",
    ...markerKeys,
    "ten",
    "same",
    "broken",
    ...kinds.filter((k) => k !== "dot" && k !== "xv"),
    "cosmetics",
    "fog",
    "grid",
    "region",
  ],
) {
  const q = normalize(query);
  const words = query.trim().split(/\s+/).map(normalize).filter(Boolean);
  const results = keys.map((k) => {
    const name = normalize(isMarker(k) ? markers[k].title : isKind(k) ? tools[k][0] : (synonyms[k] ?? k));
    const aliases = normalize(synonyms[k] ?? "");
    let rank = 4;
    if (!q || name === q || name + "s" === q || (isMarker(k) && q === k)) rank = 0;
    else if (name.startsWith(q) || (aliases.startsWith(q) && isMarker(k))) rank = 1;
    else if (name.includes(q)) rank = 2;
    else if (
      aliases.includes(q) ||
      words.every((word) => (name + "s").includes(word) || aliases.includes(word))
    )
      rank = 3;
    return { k, rank };
  });
  return results
    .filter((row) => row.rank < 4)
    .sort((a, b) => a.rank - b.rank)
    .map((row) => row.k);
}

export function toolHint(tool: Tool, template?: ElementSpec) {
  if (template?.group?.shared)
    return "Draw a line to apply the same rules again. Each line is checked independently.";
  if (tool === "recipe" && template?.recipe) {
    const r = template.recipe;
    if (r.type === "pair" && r.scope === "edge")
      return "Tap a border to place or remove a mark. Edit the rule to update all marks.";
    if (isSumLine(r) && (r.shape === "line" || r.shape === "loop"))
      return r.shape === "loop"
        ? `Each segment sums to ${template.value}. The loop closes automatically. Use at least three cells.`
        : `Each segment sums to ${template.value}. Return to the first cell to close a loop, or stop to leave it open.`;
    if (r.type === "groups" && r.shape === "ray")
      return "Flick from the first cell toward the edge. The whole ray includes that first cell.";
    if (r.type === "groups" && (r.shape === "outside" || r.shape === "little"))
      return r.shape === "outside"
        ? "Tap the margin or drag inward from an edge."
        : "Drag diagonally from an edge. The clue follows that ray.";
    if ((r.type === "index" && r.lookup !== "path") || (r.type === "groups" && r.shape === "cage"))
      return "Paint a cage, or tap its cells and choose Apply.";
    return "Drag a path or tap cells in order, then choose Apply.";
  }
  if (tool === "dot" || tool === "xv") {
    const key = toolKey(tool, template) as Marker;
    return `${markers[key].hint}. Tap a border to place or remove. Or drag across two cells.`;
  }
  if (tool === "difference" || tool === "ratio")
    return "Tap a border to enter its value, or drag across two cells.";
  if (tool === "less")
    return "Tap a border to place, reverse or clear. Drag from smaller to larger.";
  if (tool === "little") return "Start on the outer edge and drag diagonally inward.";
  if (outside.includes(tool as Kind)) return "Tap just outside a row or column, or drag inward from its edge.";
  if (tool === "quad") return "Tap the top left cell of a 2×2 block.";
  if (tool === "reveal") return "Start with the trigger, then tap the cells it reveals.";
  if (tool === "lunchbox")
    return "Draw from the clue cell or tap cells in order and apply. Choose a sum, including 0 for adjacent extremes.";
  if (tool === "tomtom")
    return "Drag a cage. Enter the result and leave the operation hidden or choose +, −, × or ÷.";
  if (tool === "rellik")
    return "Drag a cage, then choose the sum to forbid. Tap an existing cage to edit.";
  if (tool === "killer" || tool === "sum")
    return "Drag a cage, then choose a sum. Tap an existing cage to edit.";
  if (tool === "machine")
    return template?.machine?.boundary
      ? "Draw or tap in order, then add dots. Tap a cell again to revisit it."
      : "Draw from the bulb or tap in order. Tap a cell again to revisit it.";
  if (tool === "segmentSum")
    return "Draw the line, then tap gaps to place segment dots.";
  if (tool === "arrow") return "Drag from the circle to the tip, or tap cells in order.";
  if (tool === "thermo" || tool === "slow") return "Start at the bulb. Drag or tap each cell in order.";
  if (tool === "unique") return "Drag a no-repeat region, tap one to edit, or choose Grow for possible additions.";
  if (tool === "region") return "Choose a region, then drag across its cells.";
  if (tool === "select") return "Tap a mark to edit it. Drag across cells to select them.";
  if (tool === "lockout")
    return "Set the minimum gap between diamonds. Drag a line or tap cells in order and apply.";
  if (tool === "erase") return "Tap a digit or mark to remove it. Undo restores it.";
  if (isKind(tool)) return tools[tool][1];
  return "";
}
