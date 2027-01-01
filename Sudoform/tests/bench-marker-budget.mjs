import assert from "node:assert/strict";
import { blank } from "../dist/model.js";
import { blankEdges, markedEdges, withUndecided } from "../dist/undecided.js";
import { analyzeDraft, countDraftEdge } from "../dist/draft-analysis.js";
import { paintMarkers } from "../dist/draft-markers.js";
import { Engine } from "../dist/engine.js";

function time(run) {
  for (let j = 0; j < 3; j++) run();
  const ms = Array.from({ length: 20 }, () => {
    const start = performance.now();
    run();
    return performance.now() - start;
  }).sort((a, b) => a - b);
  return [ms[9], ms[18]].map((v) => v.toFixed(3)).join(" / ");
}

for (const n of [4, 9]) {
  const clean = blank(n);
  clean.elements = ["negativeDifference", "negativeRatio"].map((kind) => ({ kind, cells: [] }));
  const p = withUndecided(clean, "dot", blankEdges(clean, "dot"));
  for (const count of n === 4 ? [13, 14] : [0, 1, 20, 42, 60, 144]) {
    const budget = { op: "exact", count };
    const analyze = () => analyzeDraft(p, "dot", false, budget);
    const edge = () => countDraftEdge(p, "dot", [0, 1], budget);
    const report = analyze();
    if (report.proposal) {
      const q = paintMarkers(p, "dot", report.proposal);
      assert.equal(markedEdges(q.elements, "dot").size, count);
      assert.equal(new Engine({ ...q, givens: report.answer }).search().count, 1);
    } else assert.deepEqual(report.budget.answers, { count: 0, capped: false });
    console.log(n, count, report.proposal ? "witness" : "impossible", time(analyze), time(edge));
  }
}
