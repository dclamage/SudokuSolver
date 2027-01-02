// Run after npm run build. Excludes the worker and rendering.
import { countGrid } from "../dist/custom-grid.js";
import { countGuides } from "../dist/count-guide.js";
import { surveyCounts } from "../dist/count-impact.js";
import { creek, crossCreek, mineType } from "../dist/puzzle-types.js";
import { presetColors } from "../dist/count-colors.js";
import { hybridCreekExample, typePuzzle } from "../dist/type-library.js";

const hybrid = typePuzzle(crossCreek, 9, "sudoku");
hybrid.field.allowed = presetColors(9, "Odd");
const formats = [
  ["Cross Creek 4 + digits", hybridCreekExample()],
  ["Creek 9", typePuzzle(creek, 9)],
  ["Cross Creek 9", typePuzzle(crossCreek, 9)],
  ["Minesweeper 9×6", countGrid(mineType, 9, 6)],
  ["Cross Creek 16×15", countGrid(crossCreek, 16, 15)],
  ["Creek 16", typePuzzle(creek, 16)],
  ...["all", "layout", "digits"].map((id) => ["Cross Creek 9 + digits · " + id, hybrid, id]),
];
const rounds = +(process.argv[2] || 40);
const times = (values) => {
  values.sort((a, b) => a - b);
  return [0.5, 0.95].map((p) => values[Math.ceil(values.length * p) - 1].toFixed(2)).join(" / ");
};
console.log("Cap 8, median / p95 ms. Sampling, impact across both tools, pending edits and total.");
for (const [name, p, id] of formats) {
  const samples = [], maps = [];
  let rows;
  for (let i = -Math.min(5, rounds); i < rounds; i++) {
    const start = performance.now();
    const [guide] = countGuides(p, false);
    const ready = performance.now();
    rows = surveyCounts(p, guide, 8, id).rows;
    if (i < 0) continue;
    samples.push(ready - start);
    maps.push(performance.now() - ready);
  }
  console.log(name, times(samples), times(maps), rows.filter((x) => x && x.count === undefined).length, rows.filter(Boolean).length);
}
