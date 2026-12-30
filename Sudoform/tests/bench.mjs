import { performance } from "node:perf_hooks";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { blank } from "../dist/model.js";
import { sample } from "../dist/sample.js";
import { impact } from "../dist/impact.js";

const corpus = JSON.parse(readFileSync(new URL("../../benchmarks/corpus.json", import.meta.url)));
const puzzle = sample();
const { givens } = corpus.find((row) => row.name === "escargot");
const escargot = { ...blank(), givens: Array.from(givens, Number) };
function bench(name, run, expected, repeats = 40) {
  const times = [];
  for (let i = 0; i < repeats + 3; i++) {
    const start = performance.now();
    const actual = run();
    const ms = performance.now() - start;
    assert.equal(actual, expected);
    if (i >= 3) times.push(ms);
  }
  times.sort((a, b) => a - b);
  const time = (f) => times[Math.floor(f * times.length)].toFixed(3);
  console.log(`${name.padEnd(35)} n=${repeats}  median ${time(0.5)} ms  p95 ${time(0.95)} ms`);
}
console.log(process.version, process.platform, process.arch, "· setup included · 3 warm-ups");
bench("Ripple Effect / uniqueness", () => new Engine(puzzle).search(2).count, 1);
bench("Escargot / uniqueness", () => new Engine(escargot).search(2).count, 1);
bench("Ripple Effect / all candidates", () => new Engine(puzzle).trueCandidates().masks[0], 128);
bench(
  "Blank 9 / all candidates",
  () => new Engine(blank()).trueCandidates().masks.every((m) => m === 511),
  true,
);
bench(
  "Ripple Effect / 3-cell arrows",
  () => impact(puzzle, { kind: "arrow", cells: [] }, 3, true).placements.length,
  193,
);
bench("Blank 6 / count to 100,000", () => new Engine(blank(6)).search(100000, 0).count, 100000, 10);
