// node tests/bench-room-moves.mjs after npm run build
import { framedGrid } from "../dist/custom-grid.js";
import { analyzeGrid } from "../dist/grid-analysis.js";
import { readPuzzLink } from "../dist/puzzlink.js";

function measure(p, roomCell, name) {
  const times = [];
  let result;
  for (let i = -10; i < 50; i++) {
    const start = performance.now();
    result = analyzeGrid({ grid: p, roomCell, cap: 8 });
    if (i >= 0) times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  console.log(
    name,
    result.count,
    result.capped ? "capped" : "exact",
    result.moves.length,
    "moves",
    result.moves.filter((m) => !m.answers).length,
    "pending",
    times[24].toFixed(3),
    times[47].toFixed(3),
  );
}
console.log("Room changes at cap eight with compilation, median and p95 in ms");
const q = framedGrid("rooms", 9, 9);
measure(q, 260, "9×9 open");
q.givens[0] = q.givens[1] = 1;
measure(q, 0, "9×9 conflict");
for (const id of ["cojun/4/4/pd0hsoh3p3h", "ripple/4/4/9n8rigk14h32k", "meander/4/4/94g0f0i2n2h4"]) {
  const { grid } = readPuzzLink("https://puzz.link/p?" + id);
  measure(grid, 65, grid.title);
}
