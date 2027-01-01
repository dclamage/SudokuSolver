import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { puzzleGroups } from "../dist/answer-groups.js";
import { emptyChaos } from "../dist/chaos.js";
import { Engine } from "../dist/engine.js";
import { newField } from "../dist/fields.js";
import { blank } from "../dist/model.js";
import { emptyRoute } from "../dist/route.js";
import { settingExamples } from "../dist/setting-examples.js";

const stars = settingExamples.find((e) => e.tool === "answers").make();
const open = structuredClone(stars);
open.givens.fill(0);
const conflict = structuredClone(stars);
conflict.givens[0] = conflict.givens[4];
const large = blank(9);
large.field = newField(9, "stars", true);
large.field.count = 1;
const loop = blank(6);
loop.route = emptyRoute(6, "loop", true);
const chaos = blank(4);
chaos.chaos = emptyChaos();

const empty = blank(9),
  given = blank(9),
  impossible = blank(9),
  dot = blank(9);
given.givens[0] = 3;
impossible.givens[0] = impossible.givens[1] = 1;
dot.elements.push({ kind: "dot", cells: [0, 1], value: 2 });
const pair = { group: "digits", positions: [0, 1] };
const focus = {
  empty: [
    { group: "digits", positions: [0] },
    pair,
    { group: "digits", positions: [0, 1, 2, 3, 4, 5, 6, 7, 8] },
  ],
  given: [pair],
  impossible: [pair],
  dot: [pair],
  large: [{ group: "layout", positions: [1, 4] }],
};

console.log(process.version, "· cap 8 · setup included · 3 warm-ups and 20 timed passes");
for (const [name, p] of Object.entries({
  stars,
  open,
  conflict,
  large,
  loop,
  chaos,
  empty,
  given,
  impossible,
  dot,
})) {
  const support = new Engine(p).trueCandidates().masks;
  assert.equal(support.some(Boolean), name !== "conflict" && name !== "impossible");
  for (const id of [...puzzleGroups(p).map((g) => g.id), ...(focus[name] ?? [])]) {
    const times = [];
    let first, visits;
    for (let j = 0; j < 23; j++) {
      const start = performance.now();
      const engine = new Engine(p, undefined, [id]);
      const result = engine.trueCandidates(8);
      if (j >= 3) times.push(performance.now() - start);
      visits = engine.visits;
      first ??= result;
      assert.deepEqual(result.masks, support);
      assert.deepEqual(result.frequency, first.frequency);
    }
    times.sort((a, b) => a - b);
    console.log(
      name,
      typeof id === "string" ? id : id.group + "(" + id.positions.join(",") + ")",
      "median",
      times[9].toFixed(3),
      "ms · p95",
      times[18].toFixed(3),
      "ms · visits",
      visits,
    );
  }
}
