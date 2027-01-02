import { runSpacing } from "./streams.js";
import { countLayers, countMarks } from "./puzzle-types.js";
import { piecePattern } from "./pieces.js";
import { arithmeticLabel } from "./tomtom.js";
import { hasSight } from "./sight-lines.js";
import { tapaBase, printedTapa } from "./tapa.js";
import { openCount } from "./undecided.js";
import { boardSpan, shownCells, padScene, trimCorners, sources, targets } from "./fog.js";
import { locationOf, exteriorDescription, arrows } from "./exterior.js";
import {
  routeDescription,
  routeLabel,
  hasEdge,
  routeEdges,
  edgeOffset,
  routeOffset,
  hasDigits,
  type RouteNotes,
} from "./route.js";
import { fillDescription } from "./fillomino.js";
import { oneUpRules } from "./one-up.js";
import { valueCount } from "./values.js";
import { compass, type RegionMark } from "./region-clues.js";
import { chaosDescription, type Chaos } from "./chaos.js";
import { fieldDescription, fieldSymbol, type Field } from "./fields.js";
import { needsValue, outsideRecipe } from "./recipe.js";
import {
  outside,
  type Puzzle,
  type ElementSpec,
  tools,
  geometry,
  enabled,
  range,
  physical,
  rc,
  ruleFor,
  nameOf,
  loopPath,
  symbol,
} from "./model.js";

// Coordinates and stroke sizes use SudokuPad's row, column order and 64-unit cells.
export type Point = [number, number];
export interface Shape {
  center: Point;
  width: number;
  height: number;
  rounded: boolean;
  borderColor?: string;
  backgroundColor?: string;
  text?: string;
  fontSize?: number;
  color?: string;
}
export interface Path {
  wayPoints: Point[];
  thickness: number;
  color: string;
  target?: string;
  headLength?: number;
}
export interface Cage {
  cells: Point[];
  unique: boolean;
  value?: string;
  sum?: number;
  hidden?: boolean;
  type?: string;
  borderColor?: string;
}
export interface Scene {
  underlays: Shape[];
  overlays: Shape[];
  lines: Path[];
  arrows: Path[];
  cages: Cage[];
}
export const coord = (i: number, n: number): Point => [Math.floor(i / n), i % n];
export const center = (i: number, n: number): Point => [Math.floor(i / n) + 0.5, (i % n) + 0.5];
const mid = ([y, x]: Point, [b, a]: Point): Point => [(y + b) / 2, (x + a) / 2];
export function towards([y, x]: Point, [b, a]: Point, r: number): Point {
  const f = r / (Math.hypot(b - y, a - x) || 1);
  return [y + f * (b - y), x + f * (a - x)];
}
export const stroke = (e: ElementSpec) =>
  e.width ?? (["arrow", "between", "lockout", "double", "line", "diag", "antiDiag"].includes(e.kind) ? 3 : 11);

// Trim a diagonal to the side of each diamond, not to an enclosing
// circle. The same three strokes render in the editor and SudokuPad.
export function lockoutPaths(points: Point[]): Point[][] {
  if (points.length < 2) return [];
  const radius = 0.38;
  function end([a, b]: Point, [c, d]: Point): Point {
    const scale = radius / (Math.abs(c - a) + Math.abs(d - b) || 1);
    return [a + scale * (c - a), b + scale * (d - b)];
  }
  function diamond([a, b]: Point): Point[] {
    return [[a - radius, b], [a, b + radius], [a + radius, b], [a, b - radius], [a - radius, b]];
  }
  const start = points[0], last = points.at(-1)!;
  return [
    [end(start, points[1]), ...points.slice(1, -1), end(last, points.at(-2)!)],
    diamond(start),
    diamond(last),
  ];
}

export function scene(n: number, elements: ElementSpec[]): Scene {
  const s: Scene = { underlays: [], overlays: [], lines: [], arrows: [], cages: [] };
  let labels: Map<number, Shape[]> | undefined;
  for (const e of elements) {
    if (e.group) {
      if (e.group.shared) {
        if (e.cells.length > 1)
          s.lines.push({
            color: e.color ?? tools.group[2],
            thickness: stroke(e),
            wayPoints: (loopPath(e) ? [...e.cells, e.cells[0]] : e.cells).map((i) => center(i, n)),
          });
        continue;
      }
      const nested = scene(n, e.group.children);
      s.underlays.push(...nested.underlays);
      s.overlays.push(...nested.overlays);
      s.lines.push(...nested.lines);
      s.arrows.push(...nested.arrows);
      // A conditional cage is a drawing. Unconditional sum and uniqueness
      // flags would cause SudokuPad to reject otherwise valid solutions.
      for (const cage of nested.cages) s.cages.push({ ...cage, unique: false, sum: undefined });
      continue;
    }
    const { cells, kind: k, value: v } = e,
      color = e.color ?? tools[k][2],
      thickness = stroke(e);
    const path = cells.map((i) => center(i, n));
    const a = path[0],
      z = path.at(-1)!;
    const disk = (pos: Point, width: number, fill?: string, rounded = true): Shape => ({
      center: pos,
      width,
      height: width,
      rounded,
      borderColor: color,
      backgroundColor: fill,
    });
    switch (k) {
      case "linked":
        for (const group of e.linked!.inputs) {
          if (!group.indices.length || group.shape === "none") continue;
          const ids = group.indices.map((i) => cells[i]),
            points = ids.map((i) => center(i, n)),
            ink = group.color;
          if (group.shape === "arrow") {
            if (points.length === 1) points.unshift([points[0][0], points[0][1] - 0.35]);
            s.arrows.push({ wayPoints: points, color: ink, thickness: e.width ?? 3, headLength: 0.23 });
          }
          if (group.shape === "start") s.overlays.push({ ...disk(points[0], 0.78), borderColor: ink });
          if ((group.shape === "line" || group.shape === "start") && points.length > 1)
            s.lines.push({ wayPoints: points, color: ink, thickness: e.width ?? 10 });
          if (group.shape === "ring" || (group.shape === "line" && points.length === 1))
            for (const pos of points) s.overlays.push({ ...disk(pos, 0.78), borderColor: ink });
          if (group.shape === "cage")
            s.cages.push({ cells: ids.map((i) => coord(i, n)), unique: false, borderColor: ink });
          if (group.shape === "dot" && points.length === 2)
            s.overlays.push({ ...disk(mid(points[0], points[1]), 0.3, ink), borderColor: "#34314a" });
        }
        break;
      case "shading":
        e.shading!.clues.forEach((shade, i) => {
          if (!shade) return;
          const [r, c] = center(i, n);
          s.overlays.push({
            ...disk([r - 0.31, c - 0.31], 0.235, shade === 1 ? "#29304a" : "#ffffff"),
            borderColor: "#29304a",
          });
        });
        break;
      case "values":
        for (const [r, c] of path)
          s.overlays.push({
            center: [r - 0.34, c],
            width: 0.94,
            height: 0.22,
            rounded: false,
            text: e.numbers!.map(symbol).join(""),
            fontSize: Math.min(13, 90 / e.numbers!.length),
            color,
          });
        break;
      case "recipe": {
        const r = e.recipe!;
        if (r.type === "neighbors" || (r.type === "pair" && r.scope === "global")) break;
        if (r.type === "pair" && r.scope === "edge") {
          for (const [i, j] of e.marks ?? []) {
            const pos = mid(center(i, n), center(j, n));
            const text = r.mark === "text";
            s.overlays.push({
              ...disk(
                pos,
                text ? 0.34 : 0.26,
                text || r.mark === "hollow" ? "#ffffff" : color,
                r.mark !== "square",
              ),
              ...(text ? { text: r.glyph, color, fontSize: 14 } : {}),
            });
          }
          break;
        }
        if (!path.length) break;
        if (r.type === "groups" && outsideRecipe(r)) {
          const item = scene(n, [{ ...e, kind: r.shape === "little" ? "little" : "sandwich" }]);
          s.arrows.push(...item.arrows);
          s.overlays.push(...item.overlays);
          break;
        }
        if (
          (r.type === "pair" && r.scope === "group") ||
          (r.type === "index" && r.lookup !== "path") ||
          (r.type === "groups" && r.shape === "cage")
        ) {
          const show = needsValue(r);
          const sum =
            r.type === "index" ? r.sourceSum : r.type === "groups" && r.split === "whole" && r.calc === "sum";
          s.cages.push({
            cells: cells.map((i) => coord(i, n)),
            unique: r.type !== "pair" && r.distinct,
            value: show ? v?.toString() : undefined,
            sum: sum ? v : undefined,
            borderColor: color,
          });
          break;
        }
        if (path.length > 1) {
          if (r.type === "groups" && r.shape === "loop" && cells[0] !== cells.at(-1)) path.push(path[0]);
          if (r.type === "groups" && (r.shape === "arrow" || r.shape === "ray"))
            s.arrows.push({ wayPoints: path, color, thickness: e.width ?? 3, headLength: 0.23 });
          else s.lines.push({ wayPoints: path, color, thickness });
          for (const cut of e.cuts ?? [])
            if (cut < path.length)
              s.overlays.push({
                ...disk(mid(path[cut - 1], path[cut]), 0.31, color),
                borderColor: "#ffffff",
              });
        }
        if (r.type === "index" || (r.type === "groups" && r.compare === "rise"))
          s.underlays.push(disk(a, 0.38, color));
        break;
      }
      case "sandwich":
      case "xsum":
      case "hiddenSky":
      case "sky":
      case "fullRank":
      case "little":
        if (path.length > 1) {
          const y = a[0] - path[1][0],
            x = a[1] - path[1][1];
          const pos: Point = [a[0] + y * 0.91, a[1] + x * 0.91];
          s.overlays.push({
            center: pos,
            width: 0.01,
            height: 0.01,
            rounded: false,
            text: k === "hiddenSky" ? `|${v ?? ""}|` : (k === "fullRank" ? "#" : "") + String(v ?? ""),
            fontSize: k === "fullRank" || k === "hiddenSky" ? 20 : 24,
            color,
          });
          if (k === "little")
            s.arrows.push({
              wayPoints: [towards(pos, a, 0.24), towards(pos, a, 0.53)],
              color,
              thickness: 2,
              headLength: 0.14,
            });
        }
        break;
      case "diag":
      case "antiDiag":
        s.lines.push({
          color,
          thickness,
          wayPoints:
            k === "diag"
              ? [
                  [0, 0],
                  [n, n],
                ]
              : [
                  [0, n],
                  [n, 0],
                ],
        });
        break;
      case "counting":
        for (const pos of path) s.overlays.push(disk(pos, 0.842));
        break;
      case "tomtom":
        s.cages.push({
          cells: cells.map((i) => coord(i, n)),
          unique: false,
          value: arithmeticLabel(e),
          borderColor: color,
        });
        break;
      case "multi":
      case "unique":
      case "rellik":
      case "killer":
      case "sum":
        s.cages.push({
          cells: cells.map((i) => coord(i, n)),
          unique: k !== "sum",
          value: k === "multi" ? e.numbers?.join("/") : k === "rellik" ? "≠" + (v ?? "") : v?.toString(),
          sum: k === "rellik" ? undefined : v,
          borderColor: color,
        });
        break;
      case "thermo":
      case "slow":
        s.underlays.push(disk(a, 0.54, color));
        s.lines.push({ color, thickness, wayPoints: path });
        break;
      case "lunchbox":
        if (path.length > 1) s.lines.push({ color, thickness, wayPoints: path });
        if (v !== undefined && a)
          s.overlays.push({
            center: [a[0] - 0.297, a[1] - 0.225],
            width: 0.46,
            height: 0.32,
            rounded: false,
            text: String(v),
            fontSize: v >= 100 ? 14 : 17,
            color: "#252136",
            backgroundColor: "#ffffff",
            borderColor: color,
          });
        break;
      case "lockout":
        for (const wayPoints of lockoutPaths(path)) s.lines.push({ color, thickness, wayPoints });
        break;
      case "arrow":
      case "double":
      case "between":
        if (path.length > 1) {
          const radius = k === "arrow" ? 0.22 : 0.31;
          s.overlays.push(disk(a, 2 * radius));
          path[0] = towards(a, path[1], radius);
          if (k === "arrow") s.arrows.push({ wayPoints: path, color, thickness, headLength: 0.24 });
          else {
            path[path.length - 1] = towards(z, path[path.length - 2], radius);
            s.overlays.push(disk(z, 2 * radius));
            s.lines.push({ wayPoints: path, color, thickness });
          }
        }
        break;
      case "ratio":
      case "difference":
        s.overlays.push({
          ...disk(mid(a, z), 0.32, k === "ratio" ? color : "#ffffff"),
          color: k === "ratio" ? "#ffffff" : color,
          fontSize: 13,
          text: String(v ?? (k === "ratio" ? 2 : 1)),
        });
        break;
      case "quad": {
        if (path.length !== 4) break;
        const pos = mid(a, z);
        s.overlays.push(disk(pos, 0.52, "#ffffff"));
        e.numbers?.forEach((d, j) => {
          const more = e.numbers!.length > 2;
          const dx = e.numbers!.length === 1 ? 0 : ((j % 2) - 0.5) * 0.2;
          const dy = more ? (Math.floor(j / 2) - 0.5) * 0.2 : 0;
          s.overlays.push({
            center: [pos[0] + dy, pos[1] + dx],
            width: 0.01,
            height: 0.01,
            rounded: false,
            color,
            text: symbol(d),
            fontSize: more ? 12 : 14,
          });
        });
        break;
      }
      case "clone":
        labels ??= new Map();
        for (const i of cells) {
          const [y, x] = coord(i, n);
          const shape: Shape = {
            center: [y + 0.16, x + 0.72],
            width: 0.01,
            height: 0.01,
            rounded: false,
            color,
            fontSize: 13,
            text: e.label,
          };
          const other = labels.get(i);
          if (other) other.push(shape);
          else labels.set(i, [shape]);
          s.overlays.push(shape);
        }
        break;
      case "rowIndex":
      case "colIndex":
      case "boxIndex":
        for (const [y, x] of path)
          s.overlays.push({
            center: [y + 0.16, x + 0.19],
            width: 0.01,
            height: 0.01,
            rounded: false,
            color,
            fontSize: 12,
            text: k[0].toUpperCase(),
          });
        break;
      case "dot":
        s.overlays.push(disk(mid(a, z), 0.245, v === 2 ? color : "#ffffff"));
        break;
      case "less":
      case "xv": {
        const text =
          k === "xv"
            ? v === 5
              ? "V"
              : "X"
            : a[0] === z[0]
              ? a[1] < z[1]
                ? "<"
                : ">"
              : a[0] < z[0]
                ? "∧"
                : "∨";
        s.overlays.push({
          center: mid(a, z),
          width: 0.34,
          height: 0.34,
          rounded: false,
          text,
          fontSize: 19,
          color,
          backgroundColor: "#ffffff",
        });
        break;
      }
      case "shade":
      case "odd":
      case "even":
      case "min":
      case "max":
      case "circle":
        for (const pos of path)
          s.underlays.push(
            disk(
              pos,
              k === "shade" ? 1 : 0.74,
              k === "circle" ? undefined : color,
              k === "circle" || k === "odd",
            ),
          );
        break;
      case "square":
        s.underlays.push({
          center: mid(a, z),
          height: Math.abs(a[0] - z[0]) + 0.8,
          width: Math.abs(a[1] - z[1]) + 0.8,
          borderColor: color,
          rounded: false,
        });
        break;
      case "text":
        for (const [y, x] of path)
          s.overlays.push({
            center: [y - 0.31, x],
            width: 0.05,
            height: 0.05,
            rounded: false,
            color,
            text: e.label,
            fontSize: e.width ?? 14,
          });
        break;
      case "distance":
      case "knightmare":
      case "diagonalNC":
      case "taxicab":
      case "knight":
      case "negativeRatio":
      case "negativeDifference":
      case "negativeXV":
      case "nc":
      case "king":
      case "disjoint":
      case "light":
      case "reveal":
        break;
      default:
        if (k === "custom" || k === "pattern" || k === "machine") s.underlays.push(disk(a, 0.38, color));
        s.lines.push({ color, thickness, wayPoints: path });
        for (const cut of e.cuts ?? []) {
          if (cut < path.length)
            s.overlays.push({ ...disk(mid(path[cut - 1], path[cut]), 0.31, color), borderColor: "#ffffff" });
        }
    }
  }
  // Overlapping clones join identities. Keep both labels and their own
  // colors above the pencilmarks in the editor and the SudokuPad scene.
  if (labels)
    for (const [i, shapes] of labels) {
      if (shapes.length === 1) continue;
      const units = shapes.reduce((sum, m) => sum + m.text!.length + 0.5, 0);
      const width = Math.min(0.16, 0.9 / units);
      let x = (i % n) + 0.96;
      for (const shape of shapes.slice().reverse()) {
        const w = (shape.text!.length + 0.5) * width;
        shape.center[1] = x - w / 2;
        shape.fontSize = Math.min(13, 80 * width);
        x -= w;
      }
    }
  return s;
}

// Construction clues and private entries use the same drawing vocabulary,
// but only the former are serialized for external solvers.
export function litsArt(s: Scene, n: number, areas: number[], counts?: number[]) {
  counts?.forEach((v, i) => {
    if (v < 0) return;
    const [y, x] = coord(i, n);
    const width = v < 10 ? 0.34 : v < 100 ? 0.48 : 0.59;
    s.overlays.push({
      rounded: false,
      center: [y + 0.22, x + 0.055 + width / 2],
      width,
      height: 0.34,
      text: String(v),
      color: "#482893",
      backgroundColor: "#ffffff",
      fontSize: v < 100 ? 19 : 16,
    });
  });
  for (let i = 0; i < n * n; i++) {
    const [y, x] = coord(i, n);
    const line = (end: Point) => s.lines.push({ wayPoints: [[y, x], end], color: "#604195", thickness: 4.5 });
    if (x && areas[i] !== areas[i - 1]) line([y + 1, x]);
    if (y && areas[i] !== areas[i - n]) line([y, x + 1]);
  }
}

export function totalMargin(p: Puzzle) {
  return p.perimeterFog ||
    p.exterior ||
    p.elements.some((e) => outside.includes(e.kind) || outsideRecipe(e.recipe))
    ? 1
    : 0;
}

// Export one silhouette per copy. The bank sits below the grid and
// outside any playable frame. It never creates cells or answer slots.
export function inventoryArt(p: Puzzle) {
  const marks: Shape[] = [];
  const f = p.field;
  if (f?.kind !== "ships" && f?.kind !== "park") return { marks, height: 0 };
  const gap = totalMargin(p);
  const step = Math.min(0.31, p.n / 17);
  let x = 0,
    y = 0,
    line = 0;
  for (const name of f.pieces) {
    const rows = piecePattern(name)!.split("/");
    const width = Math.max(...rows.map((r) => r.length));
    if ((x + width) * step > p.n && x) {
      x = 0;
      y += line + 1;
      line = 0;
    }
    for (let j = 0; j < rows.length; j++)
      for (let k = 0; k < rows[j].length; k++)
        if (rows[j][k] === "#") {
          marks.push({
            center: [p.n + gap + 0.96 + (y + j + 0.5) * step, (x + k + 0.5) * step],
            width: step * 0.94,
            height: step * 0.94,
            rounded: false,
            backgroundColor: "#17685f",
          });
        }
    x += width + 1;
    line = Math.max(line, rows.length);
  }
  return { marks, height: gap + 1.1 + (y + line) * step };
}

export function layoutArt(
  s: Scene,
  n: number,
  f: Field,
  answers?: number[],
  marks?: number[],
  masks?: number[],
  gap = 0,
  countBadges = s.overlays,
) {
  if ("areas" in f) litsArt(s, n, f.areas, f.kind === "aqre" ? f.counts : undefined);
  if (f.kind === "streams")
    f.runs.forEach((seq, i) => {
      if (!seq) return;
      const parts = seq.split(" ");
      parts.forEach((text, j) => {
        const at = -gap - (parts.length - j - 0.5) * runSpacing;
        s.overlays.push({
          center: i < n ? [i + 0.5, at] : [at, i - n + 0.5],
          width: runSpacing,
          height: runSpacing,
          rounded: false,
          text,
          color: "#1a3959",
          fontSize: text.length > 1 ? 26 : 32,
        });
      });
    });
  if (f.kind === "ships")
    f.totals.forEach((total, i) => {
      if (total >= 0)
        s.overlays.push({
          center: i < n ? [i + 0.5, n + gap + 0.42] : [n + gap + 0.42, i - n + 0.5],
          width: 0.7,
          height: 0.7,
          rounded: false,
          text: String(total),
          color: "#1a3959",
          fontSize: 34,
        });
    });
  const offset = f.digits ? n * n : 0;
  const layers = f.kind === "template" ? countLayers(n, f.definition) : [];
  const cellLayer = layers.find(l => l.tool.anchor === "cell");
  const printed = f.kind === "template" ? countMarks(n, f) : f.clues;
  const state = printed.map((clue, i) => {
    const mask = masks?.[offset + i];
    return clue || answers?.[offset + i] || marks?.[i] || (mask === 1 || mask === 2 ? mask : 0);
  });
  for (let i = 0; i < state.length; i++) {
    const v = state[i];
    if (!v) continue;
    const pos = center(i, n);
    const clue = printed[i],
      occupied = v === 1 || v === 3 || (f.kind === "ships" && v > 3);
    const color = clue ? "#19243c" : "#5142b0";
    if (!clue || answers || marks || masks) {
      s.underlays.push({
        center: pos,
        width: 1,
        height: 1,
        rounded: false,
        backgroundColor: occupied ? "#c6eae3" : "#f5eddb",
      });
      if (f.kind === "snake" && occupied) {
        for (const j of [i + 1, i + n]) {
          if (j === i + 1 && j % n === 0) continue;
          if (state[j] === 1 || state[j] === 3)
            s.lines.push({ wayPoints: [pos, center(j, n)], color: "#6abdb0", thickness: f.digits ? 12 : 22 });
        }
      }
    }
    if (
      (hasSight(f.kind) || f.kind === "mines" || f.kind === "nurikabe" || f.kind === "kurotto") &&
      clue > 3
    ) {
      const ring = f.kind === "kurotto" || ("circled" in f && !!f.circled);
      const text = fieldSymbol(f, clue);
      const scale = f.digits ? 0.37 : ring ? 0.83 : 0.92;
      s.overlays.push({
        center: f.digits ? [pos[0] - 0.295, pos[1] + 0.295] : pos,
        width: scale,
        height: scale,
        color,
        text,
        rounded: ring,
        borderColor: ring ? color : undefined,
        fontSize: Math.round(scale * (text.length === 1 ? 56 : text.length === 2 ? 43 : 32)),
        backgroundColor: f.digits || ring ? "#ffffff" : undefined,
      });
      continue;
    }
    if (f.kind === "tapa" && clue >= tapaBase) {
      const digits = printedTapa(f, i);
      const side = f.digits ? 0.24 : digits.length === 1 ? 0.65 : 0.4;
      for (let j = 0; j < digits.length; j++) {
        const dy = digits.length === 1 ? 0 : digits.length === 2 ? j - 0.5 : (j >> 1) - 0.5;
        const dx = digits.length === 1 || (digits.length === 3 && j === 2) ? 0 : (j % 2) - 0.5;
        s.overlays.push({
          center: f.digits
            ? [pos[0] - 0.36, pos[1] + side * (j - (digits.length - 1) / 2)]
            : [pos[0] + side * dy, pos[1] + side * dx],
          width: side,
          height: side,
          rounded: false,
          text: digits[j],
          fontSize: Math.round(57 * side),
          color,
          backgroundColor: f.digits ? "#ffffff" : undefined,
        });
      }
      continue;
    }
    const numbered = f.kind === "template" && cellLayer && f.counts[cellLayer.start + i] >= 0;
    const hybrid = f.digits && f.kind === "template";
    const scale = hybrid ? 0.26 : f.digits ? 0.31 : numbered ? 0.43 : f.kind === "ships" && v === 1 ? 0.39 : 0.63;
    const at: Point = hybrid ? [pos[0] - 0.32, pos[1] + 0.16] :
      f.digits ? [pos[0] - 0.31, pos[1] + 0.31] : numbered ?
        [pos[0] + 0.22, pos[1] + (layers.length > 1 ? 0 : 0.22)] : pos;
    s.overlays.push({
      center: at,
      width: scale,
      height: scale,
      rounded: true,
      text: fieldSymbol(f, v, !!clue),
      color,
      fontSize: Math.round(scale * (v > 12 ? 38 : 56)),
      backgroundColor: f.digits || (f.kind !== "ships" && v > 3) ? "#ffffff" : undefined,
      borderColor: f.kind !== "ships" && v > 3 ? color : undefined,
    });
  }
  if (f.kind === "template") {
    for (const {tool:t, start, end, side} of layers) {
      const vertex = t.anchor === "vertex", mixed = layers.length > 1;
      const y = vertex ? 0 : f.digits ? 0.18 : mixed ? 0.35 : 0.22;
      const x = vertex ? 0 : f.digits ? 0.34 : mixed ? 0.5 : 0.22;
      const width = vertex ? (f.digits ? 0.36 : mixed ? 0.46 : 0.54) : f.digits ? 0.27 : 0.39;
      for (let at = start; at < end; at++) {
        const v = f.counts[at], i = at - start;
        if (v < 0) continue;
        countBadges.push({
          center: [Math.floor(i / side) + y, i % side + x], width, height:width,
          rounded:t.shape==="circle", color:t.ink, borderColor:t.ink,
          fontSize:Math.round(width * (v>9?33:44)), text:String(v),backgroundColor:"#ffffff",
        });
      }
    }
  }
}

// Draw short chevrons as artwork so SudokuPad never interprets a
// region sight line as an ordinary sum arrow.
function regionSymbol(s: Scene, n: number, m: RegionMark) {
  const [y, x] = center(m.at, n);
  const color = m.kind === "near" ? "#087f79" : "#7243af";
  const radius = 0.329;
  if (m.include)
    s.overlays.push({
      center: [y, x],
      width: radius * 2,
      height: radius * 2,
      rounded: true,
      borderColor: color,
    });
  else
    for (let j = 0; j < 12; j++) {
      const wayPoints: Point[] = [];
      for (let i = 0; i <= 3; i++) {
        const t = ((j + i * 0.21) * Math.PI) / 6;
        wayPoints.push([y + radius * Math.sin(t), x + radius * Math.cos(t)]);
      }
      s.lines.push({ wayPoints, thickness: 2.2, color });
    }
  if (m.kind === "near" && m.directions === 255) return;
  for (let k = 0; k < 8; k++) {
    if (!(m.directions & (1 << k))) continue;
    const [dy, dx] = compass[k];
    if (m.kind === "near") {
      s.overlays.push({
        center: [y + 0.412 * dy, x + 0.412 * dx],
        width: 0.094,
        height: 0.094,
        rounded: true,
        backgroundColor: color,
      });
    } else {
      const r = dx && dy ? 0.345 : 0.375,
        tip = dx && dy ? 0.435 : 0.455;
      s.lines.push({
        wayPoints: [
          [y + r * dy - 0.076 * dx, x + r * dx + 0.076 * dy],
          [y + tip * dy, x + tip * dx],
          [y + r * dy + 0.076 * dx, x + r * dx - 0.076 * dy],
        ],
        color,
        thickness: 2.25,
      });
    }
  }
}

// Share the same public joins and borders in the editor and SudokuPad.
// A hidden partition is never included in this artwork.
export function regionArt(
  s: Scene,
  n: number,
  chaos: Pick<Chaos, "joins" | "borders" | "marks">,
  inferred = false,
) {
  if (chaos.marks) for (const m of chaos.marks) regionSymbol(s, n, m);
  for (const [list, join] of [
    [chaos.joins, true],
    [chaos.borders, false],
  ] as const) {
    for (const [a, b] of list) {
      const [y, x] = mid(center(a, n), center(b, n));
      const horizontal = (b - a === 1) === join;
      const d = join ? 0.23 : 0.5,
        dx = horizontal ? d : 0,
        dy = horizontal ? 0 : d;
      s.lines.push({
        wayPoints: [
          [y - dy, x - dx],
          [y + dy, x + dx],
        ],
        color: join ? (inferred ? "#379773" : "#007369") : inferred ? "#7755cd" : "#191726",
        thickness: join ? 7 : inferred ? 3 : 4.5,
      });
    }
  }
}

export const routeColors = [
  "#5840bc",
  "#097d71",
  "#bd4a2c",
  "#325eb9",
  "#b2366d",
  "#7b6a10",
  "#874988",
  "#166d86",
];
export function routeArt(s: Scene, p: Puzzle, answer?: number[], masks?: number[], notes?: RouteNotes) {
  const r = p.route;
  if (!r) return;
  const n = p.n,
    edges = routeEdges(n, r),
    off = edgeOffset(p),
    cells = routeOffset(p);
  const line = (a: number, b: number, color: string, width: number) =>
    !hasEdge(r.portals ?? [], [a, b]) &&
    s.lines.push({ wayPoints: [center(a, n), center(b, n)], color, thickness: width });
  const cross = (pos: Point) =>
    s.overlays.push({
      center: pos,
      width: 0.25,
      height: 0.25,
      rounded: true,
      text: "×",
      color: "#a33047",
      fontSize: 24,
      backgroundColor: "#fffdfa",
    });
  const hybrid = r.digits || p.field;
  if (masks || answer) {
    const groups = new Map<number, string>(),
      colors = routeColors;
    if (answer && r.kind === "flow") {
      const neighbors = r.marks.map(() => [] as number[]);
      edges.forEach(([i, j], k) => {
        if (answer[k + off] === 1) {
          neighbors[i].push(j);
          neighbors[j].push(i);
        }
      });
      let component = 0;
      r.marks.forEach((mark, cell) => {
        if (mark && !groups.has(cell)) {
          const q = new Set([cell]);
          const group = r.flexible ? component++ : mark - 1;
          for (const i of q) {
            groups.set(i, colors[group % colors.length]);
            for (const j of neighbors[i]) q.add(j);
          }
        }
      });
    }
    edges.forEach(([i, j], k) => {
      const state = answer?.[off + k] ?? masks?.[off + k];
      if (state === 3) line(i, j, "#cac5e8", 4);
      if (state === 1) line(i, j, groups.get(i) ?? (r.digits ? "#63c3ae" : "#137e75"), hybrid ? 10 : 14);
    });
    if (masks && !answer)
      for (let i = 0; i < n * n; i++) {
        const state = masks[cells + i];
        if (state === 1 || state === 2)
          s.underlays.push({
            center: center(i, n),
            width: 1,
            height: 1,
            rounded: false,
            backgroundColor: state === 1 ? "#d7f3e9" : "#f7e8e7",
          });
      }
  }
  for (const [a, b] of r.links) line(a, b, "#08796f", hybrid ? 8 : 12);
  for (const [a, b] of notes?.links ?? []) line(a, b, "#7152c8", hybrid ? 9 : 13);
  for (const [a, b] of r.walls) {
    const [y, x] = mid(center(a, n), center(b, n));
    s.lines.push({
      wayPoints:
        b - a === 1
          ? [
              [y - 0.5, x],
              [y + 0.5, x],
            ]
          : [
              [y, x - 0.5],
              [y, x + 0.5],
            ],
      color: "#482174",
      thickness: 8,
    });
  }
  for (const [a, b] of [...r.blocked, ...(notes?.blocked ?? [])])
    if (!hasEdge(r.portals ?? [], [a, b])) cross(mid(center(a, n), center(b, n)));
  for (const [a, b] of r.doors ?? []) {
    const pos = mid(center(a, n), center(b, n));
    const wayPoints = [towards(pos, center(a, n), 0.24), towards(pos, center(b, n), 0.24)];
    s.arrows.push(
      { wayPoints, color: "#fff", thickness: 7, headLength: 0.19 },
      { wayPoints, color: "#6f36b9", thickness: 3.5, headLength: 0.16 },
    );
  }
  for (const [a, b] of r.grapes ?? [])
    s.overlays.push({
      center: mid(center(a, n), center(b, n)),
      width: 0.28,
      height: 0.28,
      rounded: true,
      backgroundColor: "#47aa44",
      borderColor: "#144419",
    });
  for (const i of r.stops ?? [])
    s.overlays.push({
      center: [Math.floor(i / n) + 1, (i % n) + 1],
      width: 0.24,
      height: 0.24,
      rounded: true,
      backgroundColor: "#482174",
    });
  r.portals?.forEach((pair, k) => {
    const [a, b] = pair,
      col = routeColors[k % routeColors.length];
    const used =
      answer?.[cells + a] === 1 ||
      (!answer && masks?.[cells + a] === 1) ||
      [...(notes?.links ?? []), ...r.links].some((e) => e.includes(a) || e.includes(b));
    const skipped = hasEdge(r.blocked, pair) || hasEdge(notes?.blocked ?? [], pair);
    for (const i of pair) {
      const [y, x] = center(i, n);
      s.overlays.push({
        center: [y + 0.27, x + 0.27],
        width: 0.39,
        height: 0.39,
        rounded: true,
        borderColor: col,
        backgroundColor: used ? col : "#ffffff",
        color: used ? "#fff" : col,
        text: skipped ? "×" : String(k + 1),
        fontSize: k < 9 ? 17 : k < 99 ? 14 : 10,
      });
    }
  });
  for (let i = 0; i < n * n; i++) {
    const mark = r.marks[i],
      v = r.cells[i];
    const [y, x] = center(i, n),
      pos: Point = hybrid ? [y - 0.27, x - 0.27] : [y, x];
    if (v === 2 && r.cover === "open")
      s.underlays.push({
        center: center(i, n),
        width: 1,
        height: 1,
        rounded: false,
        backgroundColor: hybrid ? "#adb5c6" : "#30374a",
      });
    else if (v === 2) cross(pos);
    if (v === 1 && !mark)
      s.overlays.push({
        center: pos,
        width: 0.2,
        height: 0.2,
        rounded: true,
        backgroundColor: "#007565",
        borderColor: "white",
      });
    if (!mark) continue;
    const size = hybrid ? 0.39 : 0.65;
    const color = r.kind === "flow" ? routeColors[(mark - 1) % routeColors.length] : "#5241af";
    s.overlays.push({
      center: pos,
      width: size,
      height: size,
      rounded: true,
      backgroundColor: color,
      borderColor: "#ffffff",
      color: "white",
      text: r.flexible
        ? mark === 1
          ? "S"
          : "F"
        : routeLabel(r, mark),
      fontSize: (hybrid ? 17 : 26) * (r.kind === "flow" && !r.numbered ? 1 : mark >= 100 ? 0.56 : mark >= 10 ? 0.78 : 1),
    });
  }
}

export function rulesText(p: Puzzle) {
  const h = enabled(p);
  const labels = [h.rows && "row", h.columns && "column", h.regions && "outlined region"].filter(Boolean);
  const list = labels.length > 1 ? labels.slice(0, -1).join(", ") + " and " + labels.at(-1) : labels[0];
  const rules = new Set([
    list
      ? `Place 1–${p.n} once in each ${list}.`
      : `Fill each cell with a digit from 1–${p.n}. Repeats are allowed unless a rule forbids them.`,
  ]);
  if (!hasDigits(p) || p.fill || (p.oneUp && !list)) rules.clear();
  const counted = p.elements.filter((e) => e.kind === "counting");
  if (counted.length > 1 || (counted.length && p.chaos?.marks?.length)) {
    for (const e of counted) {
      const positions = e.cells.map((i) => "r" + (1 + Math.floor(i / p.n)) + "c" + (1 + (i % p.n)));
      rules.add("Counting circles at " + positions.join(", ") + ".");
    }
  }
  if (p.oneUp) rules.add(oneUpRules);
  if (p.fill) rules.add(fillDescription(p.fill));
  if (p.chaos) rules.add(chaosDescription(p.chaos, p.n));
  if (p.field) {
    if (!p.field.digits) rules.clear();
    rules.add(fieldDescription(p.field, p.n));
  }
  if (p.givenMarks?.center.some(Boolean))
    rules.add(
      p.centerHints
        ? "Starting center marks are optional hints."
        : "Each cell with starting center marks must contain one of those digits.",
    );
  if (p.route) rules.add(routeDescription(p.route));
  if (p.exterior) {
    rules.add(exteriorDescription(p.exterior, p.n));
    for (const e of p.exterior.paths) rules.add(`${nameOf(e)} — ${ruleFor(e, p)}`);
  }
  if (p.givenMarks?.corner.some(Boolean)) rules.add("Starting corner marks are optional hints.");
  // A setter can edit one instance without changing the shared line's ink
  // or name. In that case the player needs the paths to tell the rules apart.
  const shared = new Map<string, { name: string; text: string; paths: number[][] }>();
  for (const e of p.elements) {
    if (!physical(e.kind)) continue;
    const name = nameOf(e), text = ruleFor(e, p);
    if (!e.group?.shared) {
      rules.add(`${name} — ${text}`);
      continue;
    }
    const key = JSON.stringify([name, text]);
    const group = shared.get(key) ?? { name, text, paths: [] };
    group.paths.push(e.cells);
    shared.set(key, group);
  }
  for (const { name, text, paths } of shared.values()) {
    const where = shared.size === 1 ? "" :
      " (" + paths.map((path) => path.map((i) => rc(i, p.n)).join(" → ")).join(", ") + ")";
    rules.add(`${name}${where} — ${text}`);
  }
  if (p.elements.some((e) => e.kind === "reveal"))
    rules.add("Each reveal needs correct digits in all of its trigger cells.");
  else if (p.elements.some((e) => e.kind === "light"))
    rules.add("Correct digits reveal their surrounding cells.");
  if (p.perimeterFog) rules.add("The outer ring holds clues. Only entries in the central grid lift fog.");
  if (p.rules) rules.add(p.rules);
  return [...rules].join("\n");
}

// Build crossing paths using the ordinary line renderers on a temporary
// padded coordinate system, then translate them into grid coordinates.
export function exteriorArt(s: Scene, p: Puzzle) {
  const x = p.exterior;
  if (!x) return;
  const n = p.n;
  const translate = ([r, c]: Point): Point => [r - 1, c - 1];
  const paths = scene(
    n + 2,
    x.paths.map((e) => ({
      ...e,
      cells: e.cells.map((i) => {
        const [r, c] = locationOf(n, i);
        return (r + 1) * (n + 2) + c + 1;
      }),
    })),
  );
  for (const cell of x.cells) {
    const [r, c] = locationOf(n, cell.id);
    const color = "#4c398c";
    s.underlays.push({
      center: [r + 0.5, c + 0.5],
      width: 0.92,
      height: 0.92,
      rounded: false,
      borderColor: color,
      backgroundColor: "#f4f2ff",
    });
    if (cell.kind !== "free") {
      const mark = { room: "R", running: "A", sky: "S", hiddenSky: "H", sandwich: "B", little: "Σ", xsum: "X" }[cell.kind];
      s.overlays.push({
        center: [r + 0.19, c + 0.27],
        width: 0.38,
        height: 0.21,
        rounded: false,
        text: mark + arrows[cell.direction],
        fontSize: 12,
        color,
      });
    }
    if (cell.value)
      s.overlays.push({
        center: [r + 0.55, c + 0.5],
        width: 0.72,
        height: 0.72,
        rounded: false,
        text: symbol(cell.value),
        color: "#181524",
        fontSize: 38,
      });
  }
  for (const k of ["underlays", "overlays"] as const)
    for (const shape of paths[k]) s[k].push({ ...shape, center: translate(shape.center) });
  for (const k of ["lines", "arrows"] as const)
    for (const line of paths[k]) s[k].push({ ...line, wayPoints: line.wayPoints.map(translate) });
}

export function visibleCells(p: Puzzle, values: number[], solution: number[]) {
  return shownCells(p, (i) => !!values[i] && values[i] === solution[i]);
}

export function scl(p: Puzzle, solution?: number[]) {
  if (openCount(p)) throw Error("Resolve all undecided markers before exporting to SudokuPad.");
  const { n } = p;
  const lights = visibleCells(p, [], []);
  const links = p.elements.filter((e) => e.kind === "reveal");
  const border = Number(!!p.perimeterFog);
  const span = boardSpan(p);
  // SudokuPad sees the frame as cells. Spell out the default neighborhood
  // so an entry in a wildcard slot cannot reveal an interior clue.
  if (border && lights && !links.length) {
    for (const id of range(n * n))
      if (!p.givens[id]) {
        const reveal = [...shownCells(p, (i) => i === id)!].filter((i) => !lights.has(i));
        if (reveal.length) links.push({ kind: "reveal", cells: [id, ...reveal] });
      }
  }
  const position = (i: number): Point => {
    const [r, c] = locationOf(n, i);
    return [r + border, c + border];
  };
  const address = (i: number) => {
    const [r, c] = position(i);
    return rc(r * span + c, span);
  };
  if (p.fill && p.fill.max > 9)
    throw Error("For Fillomino sizes above 9, export an SVG or an editable file.");
  if (n > 9 && hasDigits(p)) throw Error("Digit grids above 9×9 need an SVG or an editable Pencilshire file.");
  if (lights && solution?.length !== n * n)
    throw Error("Fog needs a unique solution. Run the live check first.");
  const sceneData = scene(n, p.elements);
  if (p.oneUp) regionArt(sceneData, n, { joins: [], borders: p.oneUp.walls });
  exteriorArt(sceneData, p);
  if (p.field) {
    layoutArt(sceneData, n, p.field, undefined, undefined, undefined, totalMargin(p));
    sceneData.overlays.push(...inventoryArt(p).marks);
  }
  routeArt(sceneData, p);
  // Keep area boundaries visible without exporting them as uniqueness houses.
  if (p.chaos || p.fill) regionArt(sceneData, n, (p.chaos ?? p.fill)!);
  else if (!enabled(p).regions)
    p.regions.forEach((region, i) => {
      const [y, x] = coord(i, n);
      const border = (end: Point) =>
        sceneData.lines.push({ wayPoints: [[y, x], end], thickness: 3, color: "#283442" });
      if (x && p.regions[i - 1] !== region) border([y + 1, x]);
      if (y && p.regions[i - n] !== region) border([y, x + 1]);
    });
  if (lights && p.trimFog !== false) trimCorners(sceneData);
  const houses = enabled(p);
  const manualHouses = !!border || !houses.rows || !houses.columns;
  if (border) padScene(sceneData, p);
  if (manualHouses) {
    const lines = geometry(p, false).slice(0, 2 * n);
    for (const [index, line] of lines.entries())
      if (index < n ? houses.rows : houses.columns)
        sceneData.cages.push({ cells: line.map(position), unique: true, hidden: true, type: "rowcol" });
  }
  const grid = range(span).map((y) =>
    range(span).map((x) => {
      if (border && (x === 0 || y === 0 || x === span - 1 || y === span - 1)) return {};
      const i = (y - border) * n + x - border;
      if (p.givens[i]) return { value: String(p.givens[i]) };
      const list = (mask: number) =>
        range(valueCount(p))
          .filter((d) => mask & (1 << d))
          .map((d) => String(d + 1));
      return {
        ...(p.givenMarks?.center[i] ? { centremarks: list(p.givenMarks.center[i]) } : {}),
        ...(p.givenMarks?.corner[i] ? { pencilMarks: list(p.givenMarks.corner[i]) } : {}),
      };
    }),
  );
  return {
    metadata: {
      title: p.title,
      norowcol: manualHouses || undefined,
      author: p.author,
      rules: rulesText(p),
      solution: !hasDigits(p)
        ? undefined
        : solution &&
          range(span * span)
            .map((i) => {
              const r = Math.floor(i / span) - border,
                c = (i % span) - border;
              return r < 0 || c < 0 || r >= n || c >= n ? "?" : symbol(solution[r * n + c]);
            })
            .join(""),
    },
    cells: grid,
    regions: enabled(p).regions
      ? geometry(p)
          .slice(2 * n)
          .map((g) => g.map(position))
      : [],
    ...sceneData,
    foglight: lights ? [...lights].map(position) : undefined,
    triggereffect: links.length
      ? links.map((e) => ({
          trigger: { type: "cellvalue", cell: sources(e).map(address).join("") },
          effect: {
            type: "foglight",
            cells: targets(e).map(address).join(""),
          },
        }))
      : undefined,
  };
}

// SudokuPad accepts an LZ dictionary stream with six bits per Base64 symbol.
// Codes 0/1 introduce an 8/16-bit literal. Code 2 terminates the stream.
export function compress(text: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const dictionary = new Map<string, number>(),
    literals = new Set<string>();
  let buffer = 0,
    used = 0,
    result = "",
    width = 2,
    remaining = 2;
  function write(value: number, count: number) {
    for (let i = 0; i < count; i++) {
      buffer = (buffer << 1) | ((value >> i) & 1);
      if (++used === 6) {
        result += alphabet[buffer];
        buffer = used = 0;
      }
    }
  }
  function grow() {
    if (--remaining === 0) {
      remaining = 1 << width;
      width++;
    }
  }
  function emit(word: string) {
    if (literals.delete(word)) {
      const code = word.charCodeAt(0),
        wide = code > 255;
      write(+wide, width);
      write(code, wide ? 16 : 8);
      grow();
    } else write(dictionary.get(word)!, width);
    grow();
  }
  let word = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (!dictionary.has(c)) {
      dictionary.set(c, dictionary.size + 3);
      literals.add(c);
    }
    if (dictionary.has(word + c)) word += c;
    else {
      emit(word);
      dictionary.set(word + c, dictionary.size + 3);
      word = c;
    }
  }
  if (word) emit(word);
  write(2, width);
  write(0, 6 - used);
  return result + "=".repeat((4 - (result.length % 4)) % 4);
}

export function padExport(p: Puzzle, solution?: number[]) {
  const data = scl(p, solution);
  const url =
    "https://sudokupad.app/scl" +
    encodeURIComponent(compress(JSON.stringify(data))) +
    (p.perimeterFog ? "?setting-nogrid=1" : "");
  return { data, url };
}

export function padUrl(p: Puzzle, solution?: number[]) {
  return padExport(p, solution).url;
}
