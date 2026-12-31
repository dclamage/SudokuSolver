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

// The blank and three-given NC boards come from the C# setting corpus
// at f53df88. Exercise edits in both directions, including a contradiction
// that needs search. Histograms of positive frequencies are from ISS.
if (process.argv.includes("--hard")) {
  const three = [
    [1, 4],
    [9, 6],
    [23, 3],
  ];
  const edits = [
    ["Blank NC", [], [0, 0, 0, 0, 0, 0, 0, 729]],
    ["One given", three.slice(0, 1), [0, 0, 0, 0, 0, 0, 0, 695]],
    ["Two givens", three.slice(0, 2), [0, 0, 0, 0, 0, 0, 0, 665]],
    ["NC with three givens", three, [4, 3, 0, 3, 3, 2, 0, 583]],
    ["Add center", [...three, [40, 5]], [13, 23, 16, 15, 14, 17, 10, 426]],
    ["Add corner instead", [...three, [0, 2]], [12, 22, 22, 25, 34, 49, 34, 355]],
    ["Center only", [[40, 5]], [0, 0, 0, 0, 0, 0, 0, 693]],
    [
      "Middle row",
      [
        [39, 6],
        [40, 2],
        [41, 4],
      ],
      [0, 0, 0, 0, 0, 0, 0, 623],
    ],
    [
      "Contradiction",
      [
        [14, 6],
        [36, 1],
        [42, 9],
        [47, 5],
        [48, 7],
        [72, 9],
        [75, 3],
      ],
      [],
    ],
  ];
  // On anti-knight all surviving candidates in these four states reach
  // eight solutions. The givens leave progressively fewer free labels.
  for (const [n, total] of [729, 700, 673, 639].entries())
    edits.push([`Anti-knight · ${n} ${n === 1 ? "given" : "givens"}`, three.slice(0, n), [0, 0, 0, 0, 0, 0, 0, total], "knight"]);
  for (const [name, givens, histogram, kind = "nc"] of edits) {
    const q = blank();
    for (const [i, d] of givens) q.givens[i] = d;
    q.elements.push({ kind, cells: [] });
    const expected = histogram.reduce((a, b) => a + b, 0);
    let prior;
    for (const cap of [1, 8]) {
      const start = performance.now();
      let first;
      const e = new Engine(q);
      const { masks, frequency } = e.trueCandidates(cap, 0, {
        checked(check) {
          if (check.count) first ??= performance.now() - start;
        },
        preview() {
          first ??= performance.now() - start;
        },
      });
      const ms = performance.now() - start;
      assert.equal(
        masks.reduce((sum, mask) => sum + size[mask], 0),
        expected,
      );
      assert.equal(frequency.filter(Boolean).length, expected);
      if (prior) assert.deepEqual(masks, prior);
      if (cap === 8)
        histogram.forEach((n, i) => assert.equal(frequency.filter((f) => f === i + 1).length, n));
      if (!expected) assert.ok(e.visits > 1 && first === undefined);
      prior = masks;
      console.log(
        name,
        "· cap",
        cap,
        "·",
        expected,
        "candidates ·",
        e.visits,
        "visits · first proof",
        first === undefined ? "—" : first.toFixed(1) + " ms",
        "·",
        ms.toFixed(1),
        "ms",
      );
    }
  }
}

// Exercise the real message handler in one process. Times include validation
// and solver setup, excluding transport, worker startup and browser rendering.
if (process.argv.includes("--live")) {
  let reply;
  globalThis.self = {
    postMessage(message) {
      if (!message.progress) reply = message;
    },
  };
  await import("../dist/worker.js");
  function request(puzzle, preview) {
    reply = undefined;
    const job = { op: "candidates", cap: 8, preview, check: preview };
    self.onmessage({ data: { id: 1, puzzle: structuredClone(puzzle), job } });
    assert.ok(reply?.result, reply?.error);
    return reply;
  }

  const many = sample();
  many.givens.fill(0);
  assert.ok(new Engine(many).search(128, 0).capped);
  const limited = blank();
  limited.elements.push({ kind: "nc", cells: [] });
  limited.givens = Array.from(
    "079400000000000000000508000030000000000000000000000000000000000000000000000000000",
    Number,
  );
  assert.equal(new Engine(limited).search(100, 0).count, 50);
  function givens(puzzle, cell) {
    return Array.from({ length: 9 }, (_, d) => {
      const child = structuredClone(puzzle);
      child.givens[cell] = d + 1;
      return child;
    });
  }
  // Try both a valid placement and a contradiction for each tool. The
  // killer total 14 leaves a single grid. A white dot conflicts with NC.
  const clues = [
    [17, { kind: "arrow", cells: [15, 16, 17] }],
    [0, { kind: "arrow", cells: [17, 16, 15] }],
    [12, { kind: "thermo", cells: [4, 5, 6] }],
    [0, { kind: "thermo", cells: [6, 5, 4] }],
    [8, { kind: "dot", cells: [42, 43], value: 2 }],
    [0, { kind: "dot", cells: [42, 43], value: 1 }],
    [1, { kind: "killer", cells: [42, 43, 44], value: 14 }],
    [0, { kind: "killer", cells: [42, 43, 44], value: 13 }],
    [2, { kind: "renban", cells: [6, 16, 26] }],
    [0, { kind: "renban", cells: [6, 7, 8] }],
  ];
  const placements = clues.map(([, clue]) => ({ ...limited, elements: [...limited.elements, clue] }));
  for (const [puzzle, children, label] of [
    [many, givens(many, 9), "Ripple Effect without givens"],
    [limited, givens(limited, 40), "50 nonconsecutive solutions"],
    [limited, placements, "Draw clues on the 50-solution board"],
  ]) {
    const times = { valid: [], blocked: [] };
    for (const [index, child] of children.entries()) {
      const fresh = [],
        live = [];
      let group;
      for (let j = 0; j < 9; j++) {
        request(puzzle, true);
        const baseline = request(child, false);
        const edit = request(child, true);
        const { masks, frequency, check } = edit.result;
        assert.deepEqual({ masks, frequency }, baseline.result);
        group = masks[0] ? "valid" : "blocked";
        if (children === placements) {
          const [count] = clues[index];
          assert.equal(check.result.count, Math.min(2, count));
          assert.equal(check.result.capped, count > 2);
          assert.equal(frequency[16 + 6], Math.min(8, count)); // Given 7 in r1c2.
        }
        assert.equal(check.result.count > 0, group === "valid");
        if (puzzle === limited || group === "blocked") assert.equal(check.result.visits, 0);
        if (j >= 2) {
          fresh.push(baseline.ms);
          live.push(edit.ms);
        }
      }
      times[group].push([rank(fresh, 0.5), rank(live, 0.5)]);
    }
    for (const [group, values] of Object.entries(times)) {
      assert.ok(values.length);
      const totals = [0, 1].map((i) => values.reduce((sum, pair) => sum + pair[i], 0).toFixed(2));
      console.log(`${label} · ${values.length} ${group} edits · sum of medians · fresh ${totals[0]} ms · live ${totals[1]} ms`);
    }
  }
}

if (process.argv.includes("--placements")) {
  const { impact } = await import("../dist/impact.js");
  const scenarios = [
    ["Empty", blank(), 3328],
    ["Anti-knight", { ...blank(), elements: [{ kind: "knight", cells: [] }] }, 3328],
    ["Clues only", { ...blank(), elements: example.elements }, 3197],
    ["Negative ratios", { ...blank(), elements: [{ kind: "negativeRatio", cells: [] }] }, 3328],
  ];
  for (const [name, puzzle, valid] of scenarios) {
    let previous;
    for (const trialCap of [8, 100]) {
      const times = [];
      let first;
      for (let j = 0; j < 5; j++) {
        const start = performance.now();
        const result = impact(puzzle, { kind: "arrow", cells: [] }, 3, true, undefined, 1000, { trialCap });
        if (j) times.push(performance.now() - start);
        assert.equal(result.tested, 3328);
        assert.equal(result.placements.length, valid);
        if (first) assert.deepEqual(result, first);
        else first = result;
      }
      const counts = new Map(first.placements.map((r) => [r.cells.join(), r.count + Number(r.capped)]));
      if (previous) for (const [path, count] of counts) assert.equal(Math.min(count, 9), previous.get(path));
      previous = counts;
      console.log(`${name} · 3,328 bent arrows · cap ${trialCap} · median ${rank(times, 0.5).toFixed(2)} ms`);
    }
  }
}
