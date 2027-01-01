import type { Direction, Yajilin } from "./yajilin.js";
import { checkGrid, framedGrid, gridEngine, presets, type CustomGrid } from "./custom-grid.js";
import { coordKey, pairKey } from "./grid-geometry.js";
import type { PenpaData } from "./penpa-data.js";
import { entries, guard } from "./penpa-layout.js";

// Infer the game from the question layer only. An answer may corroborate
// this reading, but must never supply a clue or choose a puzzle type.
export function penpaLoopKind(data: PenpaData) {
  const symbols = entries(data, "symbol");
  if (symbols.some(([, s]) => Array.isArray(s) && s[1] === "circle_M")) return "masyu";
  if (symbols.some(([, s]) => Array.isArray(s) && s[1] === "arrow_fouredge_B")) return "yajilin";
  const numbers = entries(data, "number");
  if (
    !symbols.length &&
    !entries(data, "lineE").length &&
    numbers.length &&
    numbers.every(([, v]) => Array.isArray(v) && v[2] === "1" && /^[0-3]$/.test(v[0]))
  )
    return "slitherlink";
}

// Gray squares without arrows also occur as decoration in other genres.
// The import dialog requires an explicit interpretation for this case.
export function grayOnly(data: PenpaData) {
  const gray = entries(data, "surface");
  return (
    !entries(data, "symbol").length &&
    !entries(data, "number").length &&
    !!gray.length &&
    gray.every(([, v]) => v === 3 || v === 6) &&
    entries(data, "lineE").every(([, v]) => v === 2)
  );
}
function readYajilin(data: PenpaData, y: Yajilin) {
  guard(data, ["symbol", "number", "surface", "lineE", "deletelineE"]);
  const { stride, origin, n, plane } = data;
  const corner = origin + plane - stride - 1;
  for (const key of ["lineE", "deletelineE"])
    for (const [text, v] of entries(data, key)) {
      const [u, w] = text
        .split(",")
        .map(Number)
        .sort((a, b) => a - b);
      const x = (u - corner) % stride,
        r = Math.floor((u - corner) / stride),
        vertical = w - u === stride;
      if (
        !/^\d+,\d+$/.test(text) ||
        v !== (key === "lineE" ? 2 : 1) ||
        (!vertical && w - u !== 1) ||
        x < 0 ||
        x > (vertical ? n : n - 1) ||
        r < 0 ||
        r > (vertical ? n - 1 : n)
      )
        throw Error("Only ordinary gray cell outlines can accompany arrows.");
    }
  function cell(text: string) {
    const i = data.cell(+text);
    if (text !== String(+text) || i < 0) throw Error("Place Yajilin clues inside the active grid.");
    return coordKey(Math.floor(i / n), i % n);
  }
  for (const [text, v] of entries(data, "surface")) {
    if (v !== 3 && v !== 6) throw Error("Use gray backgrounds for Yajilin clues.");
    y.arrows[cell(text)] = "block";
  }
  const values = new Map(entries(data, "number"));
  const directions: Record<number, Direction> = { 1: "down", 2: "left", 5: "up", 6: "right" };
  for (const [text, v] of entries(data, "symbol")) {
    const id = cell(text),
      value = values.get(text);
    if (
      !Array.isArray(v) ||
      v.length !== 3 ||
      v[1] !== "arrow_fouredge_B" ||
      v[2] !== 2 ||
      !Array.isArray(v[0]) ||
      v[0].length !== 8 ||
      v[0].some((bit) => bit !== 0 && bit !== 1) ||
      v[0].filter(Boolean).length !== 1 ||
      !directions[v[0].indexOf(1)]
    )
      throw Error("Use one horizontal or vertical arrow per Yajilin clue.");
    if (
      !Array.isArray(value) ||
      value.length !== 3 ||
      value[1] !== 1 ||
      value[2] !== "1" ||
      typeof value[0] !== "string" ||
      !/^(?:[0-9]|1[0-5])$/.test(value[0])
    )
      throw Error("Give each Yajilin arrow a count from 0 to 15.");
    values.delete(text);
    y.arrows[id] = { direction: directions[v[0].indexOf(1)], count: Number(value[0]) };
  }
  if (values.size) throw Error("Every Yajilin number needs a matching arrow.");
}

function checkLoop(data: PenpaData, p: CustomGrid) {
  const g = checkGrid(p);
  const { n, origin, plane, stride, answer } = data;
  if (answer === undefined) return false;
  const graph = g.loops!,
    layer = p.loops!.only!;
  const slot = layer === "cells" ? 1 : 2;
  const y = p.loops!.yajilin;
  if (
    !Array.isArray(answer) ||
    answer.length !== 6 ||
    answer.some((a, j) => !Array.isArray(a) || (j !== slot && !(y && j === 0) && a.length)) ||
    !answer[slot].length
  )
    throw Error(
      y
        ? "Use an answer key with shaded cells and loop segments."
        : "Use an answer key with just the loop in the expected layer.",
    );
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
  if (y)
    for (const text of answer[0]) {
      if (typeof text !== "string" || !/^\d+$/.test(text) || String(+text) !== text)
        throw Error("Unrecognized shaded cell in the answer key.");
      const i = graph.cells.length + g.index.get(point(+text))!;
      if (b[i] !== 2) throw Error("Duplicate shaded cell in the answer key.");
      b[i] = 1;
    }
  if (b.some((mask, i) => !(engine.root[i] & mask)) || !engine.propagate(b))
    throw Error("The answer must form one loop and satisfy every clue.");
  return true;
}

export function penpaLoop(data: PenpaData, blocks = false) {
  const kind = penpaLoopKind(data) ?? (blocks && grayOnly(data) ? "yajilin" : undefined);
  if (!kind) throw Error("Use a Masyu pearl drawing or a Slitherlink count drawing.");
  const p = framedGrid(kind, data.n, data.n);
  const { n } = data;
  p.title = [data.title || presets[kind], data.author].filter(Boolean).join(" · ").slice(0, 100);
  if (kind === "yajilin") {
    const y = p.loops!.yajilin!;
    readYajilin(data, y);
    return { kind, p, checked: checkLoop(data, p), count: Object.keys(y.arrows).length } as const;
  }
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
