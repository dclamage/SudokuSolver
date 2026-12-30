import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { Engine } from "../dist/engine.js";
import { blank } from "../dist/model.js";
import { size } from "../dist/rules.js";
import { sample } from "../dist/sample.js";

// Exercise a sequence of edits with True Candidates left on. Use a fresh
// engine for each edit, just like the worker. Keep invalid inputs separate
// so cheap duplicate checks cannot hide a regression on open grids.
const edits = [];
function edit(p, name, expected) {
  const copy = structuredClone(p);
  const r = new Engine(copy).search(100, 0);
  assert.equal(r.capped ? "many" : r.count, expected, name);
  edits.push({ p: copy, name, group: r.count ? "multiple" : "none" });
}

const p = blank();
const example = sample();
edit(p, "Empty", "many");
for (const [j, clue] of example.elements.entries()) {
  p.elements.push(clue);
  edit(p, `Clue ${j + 1}`, "many");
}
for (const i of [0, 5, 13, 18, 24, 31, 33, 36, 41, 44, 47, 50, 54, 57]) {
  p.givens[i] = example.givens[i];
  edit(p, `Given r${1 + Math.floor(i / 9)}c${1 + (i % 9)}`, i < 44 ? "many" : i === 44 ? 50 : i < 54 ? 9 : 2);
}
p.givens[1] = p.givens[0];
edit(p, "Duplicate", 0);
const corpus = JSON.parse(readFileSync(new URL("../../benchmarks/corpus.json", import.meta.url)));
const { givens } = corpus.find((r) => r.name === "escargot");
for (const [i, d] of [
  [1, 5],
  [12, 5],
  [16, 4],
  [26, 3],
]) {
  const q = blank();
  q.givens = Array.from(givens, Number);
  q.givens[i] = d;
  const engine = new Engine(q);
  assert.ok(engine.propagate(engine.root.slice()), "Require a contradiction beyond initial propagation");
  edit(q, `Contradiction r${1 + Math.floor(i / 9)}c${1 + (i % 9)}`, 0);
}

const rank = (times, f) => times.toSorted((a, b) => a - b)[Math.ceil(f * times.length) - 1];
console.log(process.version, "· setup included · 2 warm-ups and 7 timed passes per edit");
for (const cap of [1, 8]) {
  const times = { multiple: [], none: [] };
  for (const { p, name, group } of edits) {
    let first;
    const trials = [];
    for (let j = 0; j < 9; j++) {
      const start = performance.now();
      const data = new Engine(p).trueCandidates(cap);
      const elapsed = performance.now() - start;
      if (j >= 2) trials.push(elapsed);
      first ??= data;
      assert.deepEqual(data, first);
      assert.equal(data.masks.some(Boolean), group === "multiple");
    }
    const median = rank(trials, 0.5);
    times[group].push(median);
    if (process.argv.includes("--details")) console.log(cap, name, median.toFixed(3), "ms");
  }
  for (const [group, values] of Object.entries(times))
    console.log(
      `cap ${cap} · ${group} · ${values.length} edits · median ${rank(values, 0.5).toFixed(3)} ms · p90 ${rank(values, 0.9).toFixed(3)} ms`,
    );
}

// C# setting workloads from benchmarks/corpus.json at f53df88. Keep the
// expensive cases opt-in and check the expected number of proven digits.
if (process.argv.includes("--hard")) {
  for (const [name, givens, expected] of [
    ["Blank NC", "0".repeat(81), 729],
    [
      "NC with three givens",
      "040000000600000000000003000000000000000000000000000000000000000000000000000000000",
      598,
    ],
  ]) {
    const q = blank();
    q.givens = Array.from(givens, Number);
    q.elements.push({ kind: "nc", cells: [] });
    const start = performance.now();
    const e = new Engine(q);
    const { masks } = e.trueCandidates(1);
    const ms = performance.now() - start;
    assert.equal(
      masks.reduce((sum, mask) => sum + size[mask], 0),
      expected,
    );
    console.log(name, expected, "candidates ·", e.visits, "visits ·", ms.toFixed(1), "ms");
  }
}
