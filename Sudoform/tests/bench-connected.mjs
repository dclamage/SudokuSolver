import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { framedGrid, gridEngine } from "../dist/custom-grid.js";
import { Engine } from "../dist/engine.js";
import { settingExamples } from "../dist/setting-examples.js";
import { connectionClue } from "../dist/connection-clue.js";
import { blank, range } from "../dist/model.js";

console.log(process.version, "· setup included · 3 warm-ups and 20 timed passes");
function measure(name, run) {
  const times = [];
  let first;
  for (let j = 0; j < 23; j++) {
    const start = performance.now();
    const result = run();
    if (j >= 3) times.push(performance.now() - start);
    first ??= result;
    assert.deepEqual(result, first);
  }
  times.sort((a, b) => a - b);
  console.log(name, "p50", times[9].toFixed(2), "ms · p95", times[18].toFixed(2), "ms");
}

const hybrid = settingExamples.find((e) => e.tool === "connected").make();
for (const size of [4, 5, undefined]) {
  hybrid.elements = [connectionClue(hybrid, "field", [2], range(16), size)];
  for (const id of [undefined, "layout", "route"]) {
    const selected = id ? [id] : undefined;
    measure(`4×4 · ${size ?? "any"} light · ${id ?? "full"} · candidates cap 8`, () => {
      const r = new Engine(hybrid, undefined, selected).trueCandidates(8);
      assert.equal(r.masks.some(Boolean), size !== 5);
      return r;
    });
  }
}
const cutout = framedGrid("rectangle", 3, 2);
cutout.holes = [1];
cutout.symbols = 2;
cutout.givens = { 0: 1, 2: 1 };
cutout.clues = [{ kind: "connected", cells: [], values: [1] }];
measure("3×2 · cutout · candidates cap 8", () => gridEngine(cutout).trueCandidates(8));
for (const n of [6, 8, 9]) {
  const p = blank(n);
  const odd = range(Math.ceil(n / 2)).map((i) => 2 * i + 1);
  p.elements = [connectionClue(p, "digit", odd, range(n * n))];
  measure(`${n}×${n} · connected odds · count to 100`, () => {
    const r = new Engine(p).boundedSearch(100, 0, 20000);
    assert.equal(r?.count, n === 6 ? 0 : 100);
    return r;
  });
  p.elements = [connectionClue(p, "digit", odd, range(n * n), odd.length * n - 1)];
  measure(`${n}×${n} · impossible size · candidates cap 8`, () => {
    const r = new Engine(p).trueCandidates(8);
    assert(!r.masks.some(Boolean));
    return r;
  });
}
