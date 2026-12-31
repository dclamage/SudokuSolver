// Run after npm run build. An optional path to a second trusted dist
// directory compares every reported option and alternates timing order.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { newOneUp, toggleWall } from "../dist/one-up.js";
import { surveyWalls } from "../dist/wall-analysis.js";

const engines = [surveyWalls];
if (process.argv[2]) {
  const url = pathToFileURL(resolve(process.argv[2], "wall-analysis.js"));
  engines.push((await import(url.href)).surveyWalls);
}
const request = { mode: "pair", cap: 8, protect: true };
const median = (xs) => +xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)].toFixed(2);
function measure(p, req, task) {
  const times = engines.map(() => []);
  let expected;
  for (let round = 0; round < 6; round++) {
    for (let j = 0; j < engines.length; j++) {
      const i = (j + round) % engines.length;
      const start = performance.now();
      const report = engines[i](p, req);
      if (round) times[i].push(performance.now() - start);
      expected ??= report;
      assert.deepEqual(report, expected);
    }
  }
  const [ms, prior] = times.map(median);
  const unresolved = expected.options.filter((r) => r.status === "unknown").length;
  console.log(
    JSON.stringify({
      n: p.n,
      walls: p.oneUp.walls.length,
      task,
      trials: expected.done,
      unresolved,
      ms,
      prior,
    }),
  );
}

for (const n of [4, 6, 9, 12, 16]) {
  let p = newOneUp(n);
  measure(p, request, "starts");
  measure(p, { ...request, first: [0, 1] }, "partners");
  for (let i = 0; i < 3; i++) {
    p = toggleWall(p, [i * n + 1, i * n + 2]);
    if (!i) measure(p, { mode: "repair", cap: 8, protect: true }, "repairs");
    p = toggleWall(p, [n + i, 2 * n + i]);
    if (i !== 1) measure(p, request, "starts");
  }
}
