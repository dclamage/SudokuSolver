import { credit, type Credit } from "./library-item.js";
import { symbol } from "./model.js";

// A type describes tools and their shared rules. An instance owns marks and tips.
// Offsets are stored as squares in a 4×4 vertex or 3×3 center stencil.
export interface CountTool {
  anchor: "vertex" | "cell";
  spots: number[];
  tone: 1 | 2;
  shape: "circle" | "square";
  ink: string;
}
export interface PuzzleType extends Credit {
  format: "pencilshire-type-1" | "pencilshire-type-2";
  source?: Credit;
  connected: number;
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
export const starterTypes: PuzzleType[] = [creek, crossCount, crossCreek];

export const pitch = (n: number, t: CountTool) => n + Number(t.anchor === "vertex");
export const stencilWidth = (tool: CountTool) => (tool.anchor === "vertex" ? 4 : 3);
export const countTools = (d: PuzzleType) => [d.tool, ...(d.extra ?? [])];

// A clue's id is its position in a flat, tool-major array. This preserves all
// existing single-tool projects and keeps the same ids in the worker and tips.
export function countLayers(n: number, d: PuzzleType) {
  let end = 0;
  return countTools(d).map((tool, index) => {
    const start = end,
      side = pitch(n, tool);
    end += side * side;
    return { tool, index, side, start, end };
  });
}
export type CountLayer = ReturnType<typeof countLayers>[number];
export function layerFor(layers: CountLayer[], anchor: number) {
  const layer = layers.find((l) => l.start <= anchor && anchor < l.end);
  if (!layer || !Number.isInteger(anchor)) throw Error("Choose a clue on the board.");
  return layer;
}

export function scopeAt(n: number, tool: CountTool, anchor: number) {
  const side = pitch(n, tool);
  if (!Number.isInteger(anchor) || anchor < 0 || anchor >= side * side)
    throw Error("Choose a clue on the board.");
  const width = stencilWidth(tool),
    offset = width >> 1;
  const top = Math.floor(anchor / side) - offset,
    left = (anchor % side) - offset;
  const result: number[] = [];
  for (const spot of tool.spots) {
    const y = top + Math.floor(spot / width),
      x = left + (spot % width);
    if (y >= 0 && y < n && x >= 0 && x < n) result.push(y * n + x);
  }
  return result;
}

export function countScopes(n: number, f: Template) {
  const scopes: CountScope[] = [];
  for (const { tool, start, end } of countLayers(n, f.definition)) {
    for (let anchor = start; anchor < end; anchor++) {
      const v = f.counts[anchor];
      if (v < 0) continue;
      const cells = scopeAt(n, tool, anchor - start);
      scopes.push({ cells, anchor, total: tool.tone === 1 ? v : cells.length - v });
    }
  }
  return scopes;
}

const validText = (s: string, limit: number) => typeof s === "string" && s.trim() !== "" && s.length <= limit;
function readTool(t: CountTool): CountTool {
  if (
    !t ||
    !["cell", "vertex"].includes(t.anchor) ||
    ![1, 2].includes(t.tone) ||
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
    shape: t.shape,
    ink: t.ink,
  };
}
// Return only whitelisted definition data. Old readers reject v2 instead of
// quietly dropping a tool and accepting solutions to a different puzzle.
export function readType(d: PuzzleType): PuzzleType {
  const info = credit(d);
  if (![d.connected, d.noSquare].every((v) => [0, 1, 2, 3].includes(v)))
    throw Error("Choose the colors for connectivity and solid squares.");
  const single = d.format === "pencilshire-type-1" && d.extra === undefined;
  if (!single && (d.format !== "pencilshire-type-2" || !Array.isArray(d.extra) || d.extra.length !== 1))
    throw Error("Choose one or two count tools and a matching type version.");
  const tool = readTool(d.tool),
    extra = single ? undefined : [readTool(d.extra![0])];
  if (extra && tool.anchor === extra[0].anchor) throw Error("Use one tool per anchor, vertices and cells.");
  return {
    ...info,
    format: d.format,
    ...(d.source !== undefined ? { source: credit(d.source) } : {}),
    connected: d.connected,
    noSquare: d.noSquare,
    tool,
    ...(extra ? { extra } : {}),
  };
}
export function newTemplate(n: number, definition: PuzzleType): Template {
  const d = readType(definition);
  return {
    kind: "template",
    definition: d,
    counts: Array(countLayers(n, d).at(-1)!.end).fill(-1),
    tips: [],
    allowed: Array.from({ length: n }, (_, i) => i + 1),
  };
}
export function checkTemplate(n: number, f: Template) {
  const layers = countLayers(n, readType(f.definition));
  if (
    !Array.isArray(f.counts) ||
    f.counts.length !== layers.at(-1)!.end ||
    !f.counts.every((v, i) => {
      if (v === -1) return true;
      const { tool, start } = layerFor(layers, i);
      const length = scopeAt(n, tool, i - start).length;
      return length > 0 && Number.isInteger(v) && v >= 0 && v <= length;
    })
  )
    throw Error("Use one possible count or blank per anchor.");
  const seen = new Set<string>();
  if (!Array.isArray(f.tips) || f.tips.length > 256) throw Error("Use at most 256 setter hints.");
  for (const tip of f.tips) {
    if (
      !tip ||
      !validText(tip.text, 400) ||
      !Array.isArray(tip.anchors) ||
      (tip.basis !== undefined && !validText(tip.basis, 4096)) ||
      !(tip.basis ? [0, 1, 2] : [1, 2]).includes(tip.anchors.length) ||
      !tip.anchors.every(
        (a, i) => Number.isInteger(a) && f.counts[a] >= 0 && (!i || a > tip.anchors[i - 1]),
      ) ||
      typeof tip.premises !== "string" ||
      !/^[0-2]{1,32}$/.test(tip.premises) ||
      seen.has(tip.anchors.join() + ":" + tip.premises + ":" + (tip.basis ?? ""))
    )
      throw Error("Attach one short hint to each count step.");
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
  return [
    ...tools.map((t) => toolRule(t, tools.length > 1)),
    "Ignore positions outside the grid.",
    tools.some((t) => t.anchor === "cell") ? "Numbered cells can be dark or light." : "",
    d.connected
      ? d.connected === 3
        ? "Each color must form one nonempty, orthogonally connected area."
        : "All " + colors[d.connected] + " cells must form one nonempty, orthogonally connected area."
      : "",
    d.noSquare
      ? "No 2×2 block may be entirely " + (d.noSquare === 3 ? "one color" : colors[d.noSquare]) + "."
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}
