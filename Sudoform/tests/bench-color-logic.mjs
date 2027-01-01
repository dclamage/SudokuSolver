import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { Engine } from "../dist/engine.js";
import { blank } from "../dist/model.js";
import { colorGroups } from "../dist/color-facts.js";
import { settingExamples } from "../dist/setting-examples.js";
import { surveyRelations } from "../dist/relation-survey.js";

function measure(run) {
  const ms = [];
  for (let i = 0; i < 70; i++) {
    const start = performance.now();
    const valid = run();
    const elapsed = performance.now() - start;
    assert.ok(valid);
    if (i >= 20) ms.push(elapsed);
  }
  ms.sort((a, b) => a - b);
  return [ms[25], ms[47]].map((t) => t.toFixed(3)).join(" / ");
}

console.log(process.version, process.platform, process.arch, "· 20 warm-ups · 50 measurements");
console.log("case · True Candidates (cap 1) · digit relations · parity relations · median / p95 ms");
for (const id of ["blank", "identity", "coloring", "hints", "broken", "large"]) {
  const p = settingExamples.find((e) => e.tool === id)?.make() ?? blank(id === "large" ? 16 : 9);
  const conflict = id === "broken";
  if (conflict) p.elements.push({ kind: "clone", cells: [0, 1], label: "A" });
  const compare = (groups) => measure(() => {
    const r = surveyRelations(p, { reference: 0, groups });
    return r.impossible === conflict && !r.pending.some(Boolean);
  });
  const time = measure(() => !!new Engine(p).trueCandidates(1).masks[0] !== conflict);
  console.log(id, time, compare(), compare(colorGroups(p.n, "parity").map((g) => g.mask)));
}
