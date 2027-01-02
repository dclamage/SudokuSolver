// Run after npm run build. Times the worker's calculation, excluding worker launch and rendering.
import { performance } from "node:perf_hooks";
import { compareGridCount, compareRoom } from "../dist/room-survey.js";
import { countGrid, gridEngine } from "../dist/custom-grid.js";
import { typePuzzle, creekExample, crossCreekExample, hybridCreekExample } from "../dist/type-library.js";
import { presetColors } from "../dist/count-colors.js";
import { creek, crossCreek, starterTypes, mineType, playerCreek } from "../dist/puzzle-types.js";

const impossible = creekExample();
impossible.field.counts[0] = 1;
impossible.field.counts[1] = 0;
const conflict = crossCreekExample();
conflict.field.counts[30] = 0;
const hybrid = typePuzzle(crossCreek, 9, "sudoku");
hybrid.field.allowed = presetColors(9, "Odd");
const contradiction = hybridCreekExample();
contradiction.field.counts[17] = 4;
const cases = [
  ["unique", creekExample(), 12],
  ["contradiction", impossible, 12],
  ["open 6", typePuzzle(creek, 6), 24],
  ["open 9", typePuzzle(creek, 9), 44],
  ["open 16", typePuzzle(creek, 16), 144],
  ["open cell 9", typePuzzle(starterTypes[1], 9), 40],
  ["open mine template 9", typePuzzle(mineType, 9), 40],
  ["open player Creek 9", typePuzzle(playerCreek, 9), 44],
  ["mixed unique", crossCreekExample(), 30],
  ["mixed contradiction", conflict, 31],
  ["mixed repair", conflict, 30],
  ["mixed open 9", typePuzzle(crossCreek, 9), 140],
  ["mixed open 16", typePuzzle(crossCreek, 16), 425],
  ["hybrid unique", hybridCreekExample(), 17],
  ["hybrid contradiction", contradiction, 29],
  ["hybrid open 9", hybrid, 44],
  ["hybrid open 9 shading", hybrid, 44, "layout"],
  ["hybrid open 9 digits", hybrid, 44, "digits"],
];
function times(values) {
  values.sort((a, b) => a - b);
  return [0.5, 0.95].map((p) => values[Math.ceil(values.length * p) - 1].toFixed(3)).join(" / ");
}
console.log("Cap 8, milliseconds, median / p95. Last column counts unresolved options per survey.");
for (const [label, p, at, identity] of cases) {
  const partial = [],
    total = [];
  let pending;
  for (let i = -10; i < 60; i++) {
    let first;
    const start = performance.now();
    const rows = compareRoom(p, at, 8, false, () => (first ??= performance.now()), identity);
    const end = performance.now();
    if (i < 0) continue;
    partial.push((first ?? end) - start);
    total.push(end - start);
    pending = rows.filter((r) => r.count === undefined).length;
  }
  console.log(label, times(partial), times(total), pending);
}

console.log(
  "Open rectangles, cap 8, clue survey and True Candidates including compilation. Median / p95 (ms).",
);
for (const [w, h] of [
  [6, 10],
  [10, 6],
  [15, 16],
])
  for (const d of [mineType, playerCreek, crossCreek]) {
    const q = countGrid(d, w, h),
      at = Math.floor(h / 2) * (w + Number(d.tool.anchor === "vertex")) + Math.floor(w / 2);
    const survey = [],
      candidates = [];
    let pending;
    for (let j = -10; j < 60; j++) {
      const start = performance.now();
      const rows = compareGridCount(q, at, 8);
      const half = performance.now();
      gridEngine(q).trueCandidates(8);
      const end = performance.now();
      if (j < 0) continue;
      pending = rows.filter((r) => r.count === undefined).length;
      survey.push(half - start);
      candidates.push(end - half);
    }
    console.log(w + "×" + h, d.name, times(survey), times(candidates), pending);
  }
