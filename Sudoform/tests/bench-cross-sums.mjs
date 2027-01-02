// node tests/bench-cross-sums.mjs after npm run build
import { framedGrid } from "../dist/custom-grid.js";
import { analyzeGrid } from "../dist/grid-analysis.js";
import { sumKey } from "../dist/cross-sums.js";
import { readPuzzLink } from "../dist/puzzlink.js";

function measure(grid, key, name) {
  const times = [];
  let result;
  for (let i = -10; i < 50; i++) {
    const start = performance.now();
    result = analyzeGrid({ grid, sum: { key, prove: false }, cap: 8 });
    if (i >= 0) times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  console.log(
    name,
    result.count,
    result.capped ? "capped" : "exact",
    result.sums.options.length,
    "options",
    result.sums.options.filter((m) => !m.answers).length,
    "pending",
    times[24].toFixed(3),
    times[47].toFixed(3),
  );
}
console.log("Compare totals at cap eight with compilation, median and p95 in ms");
for (const kind of ["kakuro", "kakuru"]) {
  const q = framedGrid(kind, 5, 5);
  const key = kind === "kakuro" ? sumKey(2, -1, "across") : sumKey(2, 2, "around");
  measure(q, key, kind + " open");
  q.givens[0] = q.givens[1] = 1;
  measure(q, key, kind + " conflict");
}
for (const id of ["kakuro/5/5/48la0.na0lh3l0Bn.0cl.c4a3", "kakuru/5/5/3.a+4+mD.S.bm+g+A.3"]) {
  const { grid } = readPuzzLink("https://puzz.link/p?" + id);
  measure(grid, sumKey(0, 0, grid.sums.kind === "kakuro" ? "across" : "around"), grid.title);
}
