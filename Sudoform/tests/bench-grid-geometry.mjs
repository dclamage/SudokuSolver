import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { framedGrid } from "../dist/custom-grid.js";
import { gridExample } from "../dist/grid-workspace.js";
import { analyzeGrid } from "../dist/grid-analysis.js";

const open = gridExample("runs");
const broken = structuredClone(open);
broken.runs.walls.push([67, 131]);
const unique = structuredClone(broken);
unique.runs.walls.push([69, 70]);
const loops = framedGrid("loops", 9, 9);

console.log(process.version, "· cap 8 · setup and search included · 3 warm-ups and 20 timed passes");
function measure(name, grid, count, options = {}) {
  const request = { grid, candidates: true, cap: 8, ...options };
  const times = [];
  let first;
  for (let j = 0; j < 23; j++) {
    const start = performance.now();
    const result = analyzeGrid(request);
    if (j >= 3) times.push(performance.now() - start);
    first ??= result;
    assert.equal(result.count, count);
    assert.equal(result.capped, count === 8);
    assert.equal(result.masks?.every(Boolean) ?? false, count > 0);
    assert.deepEqual(result.frequency, first.frequency);
    if (options.wallMap) {
      assert(result.walls.complete);
      assert.deepEqual(result.walls, first.walls);
    }
  }
  times.sort((a, b) => a - b);
  console.log(name, "p50", times[9].toFixed(2), "ms · p95", times[18].toFixed(2), "ms");
}

measure("6×4 One Up + wall pairs", open, 6, { wallMap: true });
measure("6×4 One Up + repairs", broken, 0, { wallMap: true });
measure("6×4 One Up unique", unique, 1);
measure("9×9 One Up", framedGrid("runs", 9, 9), 8);
measure("9×9 paired loops", loops, 8);
measure("9×9 centers", loops, 8, { layer: "cells" });
measure("9×9 borders", loops, 8, { layer: "borders" });
const islands = structuredClone(loops);
islands.holes = Array.from({ length: 9 }, (_, i) => i * 64 + 4);
islands.loops.marks = [
  [0, 1],
  [6, 7],
].map((edge) => ({ layer: "borders", edge, value: 1 }));
measure("9×9 separated segments", islands, 0);
