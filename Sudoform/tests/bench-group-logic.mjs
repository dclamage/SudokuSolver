// node tests/bench-group-logic.mjs after npm run build
import assert from "node:assert/strict";
import { blank, range } from "../dist/model.js";
import { startLogic, movesFor, applyMove, trace } from "../dist/logic.js";
import { settingExamples } from "../dist/setting-examples.js";

function measure(run) {
  const ms = [];
  for (let i = -20; i < 100; i++) {
    const start = performance.now();
    const count = run();
    if (i >= 0) ms.push(performance.now() - start);
    assert.ok(Number.isInteger(count));
  }
  ms.sort((a, b) => a - b);
  return [ms[49], ms[94]].map((t) => t.toFixed(3)).join(" / ");
}
console.log(process.version, process.platform, process.arch, "· 20 warm-ups · 100 measurements");
console.log("All logical moves, chains off · median / p95 ms");
for (const name of ["blank", "coloring", "bands", "lines", "custom"]) {
  const p = settingExamples.find((e) => e.tool === name)?.make() ?? blank();
  if (name === "lines")
    for (let i = 0; i < 9; i++) p.elements.push({ kind: "entropy", cells: range(9).map((k) => 9 * i + k) });
  const group = name === "custom" ? "14/236/5789" : undefined;
  const s = startLogic(p);
  const run = () => movesFor(p, s, false, group);
  const moves = run();
  console.log(
    name,
    moves.length,
    measure(() => run().length),
  );
  if (name === "bands" && moves[0]?.sides) {
    const learned = applyMove(p, s, moves[0]);
    console.log(
      "reuse band",
      measure(() => movesFor(p, learned, false).length),
    );
    console.log(
      "bypass",
      measure(() => trace(p, s, moves[0], { chains: false, budget: 24 }).examined),
    );
  }
}
