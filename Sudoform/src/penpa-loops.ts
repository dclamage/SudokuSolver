import { checkGrid, framedGrid, gridEngine, presets, type CustomGrid } from "./custom-grid.js";
import { coordKey, pairKey } from "./grid-geometry.js";
import type { PenpaData } from "./penpa-data.js";
import { entries, guard } from "./penpa-layout.js";

// Infer the game from the question layer only. An answer may corroborate
// this reading, but must never supply a clue or choose a puzzle type.
export function penpaLoopKind(data: PenpaData) {
  const symbols = entries(data, "symbol");
  if (symbols.some(([, s]) => Array.isArray(s) && s[1] === "circle_M")) return "masyu";
  const numbers = entries(data, "number");
  if (
    !symbols.length &&
    !entries(data, "lineE").length &&
    numbers.length &&
    numbers.every(([, v]) => Array.isArray(v) && v[2] === "1" && /^[0-3]$/.test(v[0]))
  )
    return "slitherlink";
}

function checkLoop(data: PenpaData, p: CustomGrid) {
  const g = checkGrid(p);
  const { n, origin, plane, stride, answer } = data;
  if (answer === undefined) return false;
  const graph = g.loops!,
    layer = p.loops!.only!;
  const slot = layer === "cells" ? 1 : 2;
  if (
    !Array.isArray(answer) ||
    answer.length !== 6 ||
    answer.some((a, j) => !Array.isArray(a) || (j !== slot && a.length)) ||
    !answer[slot].length
  )
    throw Error("Use an answer key with just the loop in the expected layer.");
  const base = layer === "cells" ? origin : origin + plane - stride - 1;
  const side = layer === "cells" ? n : n + 1;
  function point(id: number) {
    const delta = id - base;
    const row = Math.floor(delta / stride),
      col = delta % stride;
    if (!Number.isSafeInteger(id) || row < 0 || row >= side || col < 0 || col >= side)
      throw Error("The answer loop leaves the grid.");
    return coordKey(row, col);
  }
  const engine = gridEngine(p, g);
  const b = new Uint16Array(engine.root.length).fill(2);
  for (const line of answer[slot]) {
    const match = typeof line === "string" && /^(\d+),(\d+),1$/.exec(line);
    if (!match) throw Error("Unrecognized line in the answer key.");
    const edge = graph.slots[layer].get(pairKey(point(+match[1]), point(+match[2])));
    if (edge === undefined || b[edge] === 1) throw Error("The answer key has invalid or repeated segments.");
    b[edge] = 1;
  }
  if (!engine.propagate(b)) throw Error("The answer must form one loop and satisfy every clue.");
  return true;
}

export function penpaLoop(data: PenpaData) {
  const kind = penpaLoopKind(data);
  if (!kind) throw Error("Use a Masyu pearl drawing or a Slitherlink count drawing.");
  const p = framedGrid(kind, data.n, data.n);
  const { n } = data;
  p.title = [data.title || presets[kind], data.author].filter(Boolean).join(" · ").slice(0, 100);
  const key = kind === "masyu" ? "symbol" : "number";
  guard(data, [key]);
  const marks = entries(data, key);
  for (const [text, mark] of marks) {
    const i = data.cell(+text);
    if (text !== String(+text) || i < 0 || !Array.isArray(mark) || mark.length !== 3)
      throw Error("Use one standard clue per cell inside the active grid.");
    const id = coordKey(Math.floor(i / n), i % n);
    if (kind === "masyu") {
      if (mark[1] !== "circle_M" || mark[2] !== 1 || ![2, 8].includes(mark[0]))
        throw Error("Use ordinary white and black pearls.");
      p.loops!.pearls![id] = mark[0] === 8 ? "white" : "black";
    } else {
      if (mark[1] !== 1 || mark[2] !== "1" || typeof mark[0] !== "string" || !/^[0-3]$/.test(mark[0]))
        throw Error("Use ordinary border counts from 0 through 3.");
      p.loops!.numbers[id] = Number(mark[0]);
    }
  }
  return { kind, p, checked: checkLoop(data, p), count: marks.length } as const;
}
