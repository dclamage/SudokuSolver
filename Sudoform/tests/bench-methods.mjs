import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { settingExamples } from "../dist/setting-examples.js";
import { startLogic, movesFor } from "../dist/logic.js";
import { captureMethod, prepareMethods } from "../dist/method.js";
import { testDeduction } from "../dist/deduction.js";
import { Engine } from "../dist/engine.js";

function measure(run) {
  const timings = [];
  for (let i = 0; i < 160; i++) {
    const t = performance.now();
    const result = run();
    const ms = performance.now() - t;
    assert.ok(result);
    if (i >= 60) timings.push(ms);
  }
  timings.sort((a, b) => a - b);
  return [timings[49], timings[94]].map((t) => t.toFixed(3)).join(" / ");
}
const q = { clues: [0, 1], houses: [], facts: [], claim: { kind: "digits", cell: 2, keep: 341 } };
const p = settingExamples.find((e) => e.tool === "deduction").make();
const method = captureMethod(p, startLogic(p), q, {
  id: "bench",
  revision: 1,
  name: "Odd bulb",
  creator: "Pencilshire",
});
console.log(process.version, process.arch, "60 warm-ups, 100 measurements, median / p95 ms");
for (const [id, board] of [
  ["open", p],
  ["contradiction", { ...p, elements: [...p.elements, { kind: "even", cells: [2] }] }],
]) {
  const s = startLogic(board);
  const withMethod = { ...board, methods: [method] };
  const ok = id === "open";
  console.log(
    id,
    "inspector",
    measure(() => {
      const r = testDeduction(board, s, q);
      return r.public.status === (ok ? "proved" : "inconsistent") && r.local.cases.length === 8;
    }),
  );
  console.log(
    id,
    "two local proofs",
    measure(() => prepareMethods(withMethod, s).proofs.length === 2),
  );
  for (const b of [board, withMethod]) {
    const label = b.methods ? "with" : "without";
    console.log(
      id,
      label,
      "candidates",
      measure(() => !!new Engine(b).trueCandidates(1).masks[0] === ok),
    );
    if (ok)
      console.log(
        id,
        label,
        "move list",
        measure(() => movesFor(b, s, false).filter((m) => m.citation).length === (b.methods ? 2 : 0)),
      );
  }
}
