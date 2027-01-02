import type { Field } from "./fields.js";
import type { Rule } from "./rules.js";
import { range } from "./model.js";

export type Streams = Extract<Field, { kind: "streams" }>;

// Older documents have neither option and use Cross the Streams rules.
export function runPreset(f: Streams) {
  const connected = f.connected ?? 1, square = f.noSquare ?? 1;
  return connected === 0 && square === 0 ? "nonogram"
    : connected === 1 && square === 1 ? "streams" : "custom";
}

export function setRunPreset(f: Streams, name: "nonogram" | "streams") {
  f.connected = f.noSquare = name === "nonogram" ? 0 : 1;
  f.allowEmpty = name === "nonogram";
}

export function runTitle(f: Streams) {
  const preset = runPreset(f);
  if (preset === "streams") return "Cross the Streams";
  return exactRuns(f) ? "Nonogram" : "Run clues";
}

export function exactRuns(f: Streams) {
  return runPreset(f) === "nonogram" && !f.runs.some((s) => /[?*]/.test(s));
}

// One line per row, then one per column, in reading order. Blank means
// unconstrained. Zero explicitly forces the entire line to be light.
export function readRuns(text: string, n: number) {
  if (typeof text !== "string" || text.length > 96) throw Error("Use short run clues.");
  const value = text.trim();
  if (!value || value === "0") return value;
  const parts = value.split(/[ ,]+/);
  let space = -1;
  for (const part of parts) {
    if (part === "*") continue;
    if (part !== "?" && !/^[1-9]\d?$/.test(part))
      throw Error("Separate positive lengths, ? and * with spaces. Use 0 alone for an empty line.");
    space += 1 + (part === "?" ? 1 : Number(part));
  }
  if (space > n) throw Error(`Runs need ${space} cells including gaps. Only ${n} fit.`);
  if (parts.length > n + 1) throw Error("Too many run symbols on this line.");
  return parts.join(" ");
}

export function runCells(n: number, line: number, offset = 0) {
  return range(n).map((t) => offset + (line < n ? line * n + t : t * n + line - n));
}
export function answerRuns(cells: number[], answer: ArrayLike<number>) {
  const parts: number[] = [];
  let length = 0;
  for (const i of cells) {
    if (answer[i] === 1) length++;
    else if (length) {
      parts.push(length);
      length = 0;
    }
  }
  if (length) parts.push(length);
  return parts.join(" ") || "0";
}
export function missingRuns(n: number, f: Streams, answer: ArrayLike<number>) {
  return f.runs.map((s, i) => s || answerRuns(runCells(n, i, f.digits ? n * n : 0), answer));
}

// Sketch pixels are local to the editor. The document receives only
// the two margins touched by a pixel, or all margins at sketch start.
export function pictureRuns(n: number, f: Streams, picture: number[], pixel?: number) {
  const write = (line: number) => {
    f.runs[line] = answerRuns(runCells(n, line), picture);
  };
  if (pixel === undefined) {
    for (let i = 0; i < n * 2; i++) write(i);
    f.clues.fill(0);
  } else {
    write(Math.floor(pixel / n));
    write(n + (pixel % n));
  }
}

export const runSpacing = 0.59;
export function streamMargin(f: Streams) {
  return Math.max(0, ...f.runs.map((s) => (s ? s.split(" ").length : 0))) * runSpacing;
}

// A bit is a position in the line automaton. A gap consumes light cells
// in place. A completed run advances through a light cell into its next
// gap. At a star the gap has two dark exits: start an extra run, or skip
// that run and start the next required token. An extra run returns to
// the same gap on light. A trailing star needs no extra state.
// At most n + 2 states for required runs and gaps plus ceil(n/2) extra
// states fit in one word for the supported sizes (n <= 16).
export function runTransitions(n: number, clue: string) {
  const text = readRuns(clue, n);
  const parts = !text ? ["*"] : text === "0" ? [] : text.split(" ");
  let gap = 1,
    whiteStay = 1,
    whiteNext = 0,
    whiteBack = 0;
  let darkStay = 0,
    darkNext = 0,
    darkSkip = 0;
  let end = 0,
    star = false;
  for (const part of parts) {
    if (part === "*") {
      star = true;
      continue;
    }
    const length = part === "?" ? 1 : Number(part);
    if (star) {
      darkNext |= gap;
      darkSkip |= gap;
      darkStay |= gap << 1;
      whiteBack |= gap << 1;
      gap <<= 1;
    }
    darkNext |= gap * ((1 << length) - (star ? 2 : 1));
    star = false;
    end = gap << length;
    if (part === "?") darkStay |= end;
    whiteNext |= end;
    gap = end << 1;
    whiteStay |= gap;
  }
  if (star) darkStay |= gap;
  return { accept: gap | end, whiteStay, whiteNext, whiteBack, darkStay, darkNext, darkSkip };
}

export function streamStrip(cells: number[], clue: string): Rule {
  const n = cells.length;
  const { accept, whiteStay, whiteNext, whiteBack, darkStay, darkNext, darkSkip } = runTransitions(n, clue);
  const prefix = new Uint32Array(n);
  return {
    cells,
    filter(b) {
      let active = 1;
      for (let k = 0; k < n; k++) {
        prefix[k] = active;
        const color = b[cells[k]];
        const dark = (active & darkStay) | ((active & darkNext) << 1) | ((active & darkSkip) << 2);
        const light = (active & whiteStay) | ((active & whiteNext) << 1) | ((active & whiteBack) >>> 1);
        active = (color & 1 ? dark : 0) | (color & 2 ? light : 0);
        if (!active) return false;
      }
      active &= accept;
      if (!active) return false;
      for (let k = n - 1; k >= 0; k--) {
        const i = cells[k],
          color = b[i];
        const dark =
          color & 1
            ? prefix[k] & ((active & darkStay) | ((active >>> 1) & darkNext) | ((active >>> 2) & darkSkip))
            : 0;
        const light =
          color & 2
            ? prefix[k] & ((active & whiteStay) | ((active >>> 1) & whiteNext) | ((active << 1) & whiteBack))
            : 0;
        b[i] = (dark ? 1 : 0) | (light ? 2 : 0);
        active = dark | light;
      }
      return true;
    },
  };
}

export function streamRules(n: number, f: Streams, offset: number) {
  const rules: Rule[] = [];
  f.runs.forEach((s, i) => {
    if (s && s !== "*") rules.push(streamStrip(runCells(n, i, offset), s));
  });
  return rules;
}
