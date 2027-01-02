import { preset } from "../dist/recipe-presets.js";
import { blank } from "../dist/model.js";
import { compareEdge, stampKey, surveyEdges } from "../dist/edge-analysis.js";
import { markerFamily, withUndecided } from "../dist/undecided.js";
import { edgesOf } from "../dist/chaos.js";

const sparse = blank(9),
  solved = blank(9);
solved.givens = Array.from(
  "530070000600195000098000060800060003400803001700020006060000280000419005000080079",
  Number,
);
const broken = structuredClone(solved);
broken.givens[1] = 5;
const negative = withUndecided(
  {
    ...sparse,
    elements: [
      { kind: "negativeDifference", cells: [] },
      { kind: "negativeRatio", cells: [] },
    ],
  },
  "dot",
  edgesOf(9),
);
function bench(label, count, call) {
  for (let i = 0; i < 4; i++) call();
  const times = [];
  for (let i = 0; i < count; i++) {
    const start = performance.now();
    call();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  console.log(
    label,
    "p50",
    times[Math.floor(count / 2)].toFixed(3),
    "p95",
    times[Math.floor(count * 0.95)].toFixed(3),
    "ms",
  );
}
for (const [name, p] of Object.entries({ sparse, solved, broken, negative })) {
  for (const kind of ["less", "difference", "ratio"]) {
    bench(name + " " + kind, 80, () => compareEdge(p, { kind, cells: [2, 3], cap: 8 }));
    if (kind === "difference") bench(name + " map", 30, () => surveyEdges(p, kind, 2, true));
  }
}

for (const [name, p] of Object.entries({ sparse, solved, broken, negative })) {
  const stamp = preset("dots", 9);
  stamp.recipe.negative = p === negative;
  stamp.marks = [];
  const kind = stampKey(stamp);
  const draft = {
    ...p,
    elements: [stamp],
    undecided: p === negative ? [{ family: markerFamily(stamp), edges: edgesOf(9) }] : undefined,
  };
  bench(name + " custom pair", 80, () => compareEdge(draft, { kind, cells: [2, 3], cap: 8 }));
  bench(name + " custom map", 30, () => surveyEdges(draft, kind, 1, true));
}
