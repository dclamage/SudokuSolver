import { credit, type Credit } from "./library-item.js";
import { symbol } from "./model.js";

// A type describes tools and their shared rules. An instance owns marks and tips.
// Offsets are stored as squares in a 4×4 vertex or 3×3 center stencil.
export interface CountTool {
  anchor: "vertex" | "cell";
  spots: number[];
  tone: 1 | 2;
  fixed?: 1 | 2; // Only while a cell clue is present, including zero.
  shape: "circle" | "square";
  ink: string;
}
export interface PuzzleType extends Credit {
  format: "pencilshire-type-1" | "pencilshire-type-2" | "pencilshire-type-3";
  source?: Credit;
  connected: number;
  requiredColors?: number; // Defaults to the colors required to connect.
  noSquare: number;
  tool: CountTool;
  extra?: CountTool[];
}
export interface CountTip {
  anchors: number[];
  premises: string;
  basis?: string;
  text: string;
}
export interface DigitColors {
  dark: number[];
  light: number[];
}
export interface Template {
  kind: "template";
  definition: PuzzleType;
  counts: number[]; // -1 absent. Zero is a real clue.
  tips: CountTip[];
  // A plain list is the original dark-only restriction. Use an explicit
  // pair for general mappings so old readers reject an unknown restriction.
  allowed: number[] | DigitColors;
}
export type CountField = Template & { clues: number[]; digits: boolean };
export function digitColors(n: number, allowed: Template["allowed"]): DigitColors {
  return Array.isArray(allowed)
    ? { dark: allowed, light: Array.from({ length: n }, (_, i) => i + 1) }
    : allowed;
}
export function linkDescription(n: number, allowed: Template["allowed"]) {
  const { dark, light } = digitColors(n, allowed);
  if (dark.length === n && light.length === n) return "Shading is independent of digits.";
  if (dark.length + light.length === n)
    return `Digits ${dark.map(symbol).join(", ")} are dark. Digits ${light.map(symbol).join(", ")} are light.`;
  return `Dark cells may contain ${dark.length === n ? "any digit" : dark.map(symbol).join(", ")}. Light cells may contain ${light.length === n ? "any digit" : light.map(symbol).join(", ")}.`;
}
export interface CountScope {
  anchor: number;
  cells: number[];
  total: number; // Always normalized to dark, including tools that count light.
}

export const creek: PuzzleType = {
  format: "pencilshire-type-1",
  id: "pencilshire.creek",
  revision: 1,
  name: "Creek",
  creator: "Pencilshire",
  connected: 2,
  noSquare: 0,
  tool: { anchor: "vertex", spots: [5, 6, 9, 10], tone: 1, shape: "circle", ink: "#164d55" },
};
export const crossCount: PuzzleType = {
  ...creek,
  id: "pencilshire.cross-count",
  name: "Cross Count",
  connected: 1,
  noSquare: 1,
  tool: { anchor: "cell", spots: [1, 3, 5, 7], tone: 2, shape: "square", ink: "#6641a7" },
};
export const crossCreek: PuzzleType = {
  ...creek,
  format: "pencilshire-type-2",
  id: "pencilshire.cross-creek",
  name: "Cross Creek",
  connected: 0,
  extra: [crossCount.tool],
};
export const playerCreek: PuzzleType = {
  ...creek,
  format: "pencilshire-type-3",
  id: "pencilshire.player-creek",
  name: "Creek (puzz.link)",
  requiredColors: 1,
};
export const mineType: PuzzleType = {
  ...creek,
  format: "pencilshire-type-3",
  id: "pencilshire.mine-counts",
  name: "Minesweeper",
  connected: 0,
  tool: {
    anchor: "cell",
    spots: [0, 1, 2, 3, 5, 6, 7, 8],
    tone: 1,
    fixed: 2,
    shape: "square",
    ink: "#264474",
  },
};
export const starterTypes: PuzzleType[] = [creek, crossCount, crossCreek, playerCreek, mineType];

export const pitch = (n: number, t: CountTool) => n + Number(t.anchor === "vertex");
export const stencilWidth = (tool: CountTool) => (tool.anchor === "vertex" ? 4 : 3);
export const countTools = (d: PuzzleType) => [d.tool, ...(d.extra ?? [])];

// A clue's id is its position in a flat, tool-major array. This preserves all
// existing single-tool projects and keeps the same ids in the worker and tips.
export function countLayers(n: number, d: PuzzleType, height = n) {
  let end = 0;
  return countTools(d).map((tool, index) => {
    const start = end,
      side = pitch(n, tool),
      rows = pitch(height, tool);
    end += side * rows;
    return { tool, index, side, rows, start, end };
  });
}
export type CountLayer = ReturnType<typeof countLayers>[number];
export function layerFor(layers: CountLayer[], anchor: number) {
  const layer = layers.find((l) => l.start <= anchor && anchor < l.end);
  if (!layer || !Number.isInteger(anchor)) throw Error("Choose a clue on the board.");
  return layer;
}

export function scopeAt(n: number, tool: CountTool, anchor: number, height = n) {
  const side = pitch(n, tool);
  if (!Number.isInteger(anchor) || anchor < 0 || anchor >= side * pitch(height, tool))
    throw Error("Choose a clue on the board.");
  const width = stencilWidth(tool),
    offset = width >> 1;
  const top = Math.floor(anchor / side) - offset,
    left = (anchor % side) - offset;
  const result: number[] = [];
  for (const spot of tool.spots) {
    const y = top + Math.floor(spot / width),
      x = left + (spot % width);
    if (y >= 0 && y < height && x >= 0 && x < n) result.push(y * n + x);
  }
  return result;
}

export function countScopes(n: number, f: Template, height = n) {
  const scopes: CountScope[] = [];
  for (const { tool, start, end } of countLayers(n, f.definition, height)) {
    for (let anchor = start; anchor < end; anchor++) {
      const v = f.counts[anchor];
      if (v < 0) continue;
      const cells = scopeAt(n, tool, anchor - start, height);
      scopes.push({ cells, anchor, total: tool.tone === 1 ? v : cells.length - v });
    }
  }
  return scopes;
}

// Keep the implied color separate from an explicit clue or play entry.
// Erasing the number must restore the previous domain immediately.
export function fixedLayer(n: number, d: PuzzleType, height = n) {
  if (!d.tool.fixed && !d.extra?.[0].fixed) return;
  return countLayers(n, d, height).find(({ tool }) => tool.fixed);
}
export function countMarks(n: number, f: Template & { clues: number[] }) {
  const layer = fixedLayer(n, f.definition, f.clues.length / n);
  if (!layer) return f.clues;
  return f.clues.map((v, i) => v || (f.counts[layer.start + i] >= 0 ? layer.tool.fixed! : 0));
}

const validText = (s: string, limit: number) => typeof s === "string" && s.trim() !== "" && s.length <= limit;
function readTool(t: CountTool): CountTool {
  if (
    !t ||
    !["cell", "vertex"].includes(t.anchor) ||
    ![1, 2].includes(t.tone) ||
    (t.fixed !== undefined && (t.anchor !== "cell" || ![1, 2].includes(t.fixed))) ||
    !["circle", "square"].includes(t.shape) ||
    typeof t.ink !== "string" ||
    !/^#[0-9a-f]{6}$/i.test(t.ink) ||
    !Array.isArray(t.spots) ||
    !t.spots.length ||
    t.spots.length > stencilWidth(t) ** 2 ||
    new Set(t.spots).size !== t.spots.length ||
    !t.spots.every((i) => Number.isInteger(i) && i >= 0 && i < stencilWidth(t) ** 2)
  )
    throw Error("Choose a valid clue style and at least one counted square.");
  return {
    anchor: t.anchor,
    spots: t.spots.slice().sort((a, b) => a - b),
    tone: t.tone,
    ...(t.fixed ? { fixed: t.fixed } : {}),
    shape: t.shape,
    ink: t.ink,
  };
}
// Older readers must reject new rules instead of silently dropping them.
export function typeFormat(d: PuzzleType): PuzzleType["format"] {
  if (d.requiredColors !== undefined || d.tool.fixed || d.extra?.[0].fixed) return "pencilshire-type-3";
  return d.extra ? "pencilshire-type-2" : "pencilshire-type-1";
}
export function readType(d: PuzzleType): PuzzleType {
  const info = credit(d);
  if (![d.connected, d.noSquare].every((v) => [0, 1, 2, 3].includes(v)))
    throw Error("Choose the colors for connectivity and solid squares.");
  if (d.requiredColors !== undefined && ![0, 1, 2, 3].includes(d.requiredColors))
    throw Error("Choose the colors that must appear.");
  if (d.extra !== undefined && (!Array.isArray(d.extra) || d.extra.length !== 1))
    throw Error("Choose one or two count tools.");
  const tool = readTool(d.tool),
    extra = d.extra ? [readTool(d.extra[0])] : undefined;
  if (typeFormat(d) !== d.format) throw Error("Choose a type version that supports these rules.");
  if (extra && tool.anchor === extra[0].anchor) throw Error("Use one tool per anchor, vertices and cells.");
  return {
    ...info,
    format: d.format,
    ...(d.source !== undefined ? { source: credit(d.source) } : {}),
    connected: d.connected,
    ...(d.requiredColors !== undefined ? { requiredColors: d.requiredColors } : {}),
    noSquare: d.noSquare,
    tool,
    ...(extra ? { extra } : {}),
  };
}
export function newTemplate(n: number, definition: PuzzleType, height = n): Template {
  const d = readType(definition);
  return {
    kind: "template",
    definition: d,
    counts: Array(countLayers(n, d, height).at(-1)!.end).fill(-1),
    tips: [],
    allowed: Array.from({ length: n }, (_, i) => i + 1),
  };
}
export function checkTemplate(n: number, f: Template, height = n) {
  const layers = countLayers(n, readType(f.definition), height);
  if (
    !Array.isArray(f.counts) ||
    f.counts.length !== layers.at(-1)!.end ||
    !f.counts.every((v, i) => {
      if (v === -1) return true;
      const { tool, start } = layerFor(layers, i);
      const length = scopeAt(n, tool, i - start, height).length;
      // A valid stencil count can be impossible at a clipped edge. Keep
      // these drafts editable in v3 so the impact table can show repairs.
      const max = f.definition.format === "pencilshire-type-3" ? tool.spots.length : length;
      return length > 0 && Number.isInteger(v) && v >= 0 && v <= max;
    })
  )
    throw Error("Use one possible count or blank per anchor.");
  checkTips(f.tips, (i) => f.counts[i] >= 0);
}

export function checkTips(tips: CountTip[], validAnchor: (i: number) => boolean, runs = false) {
  const seen = new Set<string>();
  if (!Array.isArray(tips) || tips.length > 256) throw Error("Use at most 256 setter hints.");
  for (const tip of tips) {
    if (
      !tip ||
      !validText(tip.text, 400) ||
      !Array.isArray(tip.anchors) ||
      (tip.basis !== undefined && !validText(tip.basis, 4096)) ||
      (runs && !tip.basis) ||
      !(tip.basis ? [0, 1, 2] : [1, 2]).includes(tip.anchors.length) ||
      !tip.anchors.every(
        (a, i) => Number.isInteger(a) && validAnchor(a) && (!i || a > tip.anchors[i - 1]),
      ) ||
      typeof tip.premises !== "string" ||
      !(runs ? /^[0-2]{1,256}$/ : /^[0-2]{1,32}$/).test(tip.premises) ||
      seen.has(tip.anchors.join() + ":" + tip.premises + ":" + (tip.basis ?? ""))
    )
      throw Error(runs ? "Attach one short hint to each run step." : "Attach one short hint to each count step.");
    seen.add(tip.anchors.join() + ":" + tip.premises + ":" + (tip.basis ?? ""));
  }
}

export function editCount(f: Template, anchor: number, value: number) {
  if (f.counts[anchor] === value) return;
  f.counts[anchor] = value;
  f.tips = f.tips.filter((t) => !t.anchors.includes(anchor));
}

function toolRule(t: CountTool, mixed: boolean) {
  const color = t.tone === 1 ? "dark" : "light",
    vertex = t.anchor === "vertex";
  const w = stencilWidth(t),
    middle = w >> 1;
  const stamp = t.spots.join();
  const names: Record<string, string> = vertex
    ? {
        "5,6,9,10": "touching that intersection",
      }
    : {
        "1,3,5,7": "sharing a side with the numbered cell",
        "0,1,2,3,5,6,7,8": "sharing a side or corner with the numbered cell",
        "0,2,6,8": "diagonally adjacent to the numbered cell",
      };
  const offsets = t.spots.map((i) => {
    const y = Math.floor(i / w) - middle,
      x = (i % w) - middle;
    if (!x && !y) return "that cell";
    return [y < 0 ? "up " + -y : y ? "down " + y : "", x < 0 ? "left " + -x : x ? "right " + x : ""]
      .filter(Boolean)
      .join(" ");
  });
  const scope =
    names[stamp] ??
    "at these offsets from the " +
      (vertex ? "cell just below and right of the intersection" : "numbered cell") +
      " (" +
      offsets.join(", ") +
      ")";
  const label = !mixed ? "number" : vertex ? "number at an intersection" : "number inside a cell";
  return "Each " + label + " counts " + color + " cells " + scope + ".";
}
export function templateRules(d: PuzzleType) {
  const tools = countTools(d);
  const colors = ["", "dark", "light", "each"];
  const cell = tools.find((t) => t.anchor === "cell");
  const required = d.requiredColors ?? d.connected;
  const separate = required !== d.connected;
  return [
    ...tools.map((t) => toolRule(t, tools.length > 1)),
    "Ignore positions outside the grid.",
    cell
      ? cell.fixed
        ? `Numbered cells must be ${colors[cell.fixed]}.`
        : "Numbered cells can be dark or light."
      : "",
    separate && d.connected
      ? d.connected === 3
        ? "Cells of each color present must connect through shared sides."
        : `All ${colors[d.connected]} cells, if any, must connect through shared sides.`
      : d.connected
        ? d.connected === 3
          ? "Each color must form one nonempty, orthogonally connected area."
          : "All " + colors[d.connected] + " cells must form one nonempty, orthogonally connected area."
        : "",
    separate && required
      ? required === 3
        ? "Both colors must appear."
        : `At least one cell must be ${colors[required]}.`
      : "",
    d.noSquare
      ? "No 2×2 block may be entirely " + (d.noSquare === 3 ? "one color" : colors[d.noSquare]) + "."
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}
