// node tests/bench-example-clues.mjs after npm run build
import { Engine } from "../dist/engine.js";
import { standalone } from "../dist/fields.js";
import { exampleSurvey, guideExamples } from "../dist/example-survey.js";
import { readPuzzLink } from "../dist/puzzlink.js";

function bench(p, label) {
  const publicResult = new Engine(p).search(3, 10);
  const answer = publicResult.capped ? guideExamples(p, publicResult.samples)[0] : publicResult.solution;
  if (!answer.length) throw Error(label);
  const timings = [];
  let rows;
  for (let j = -8; j < 40; j++) {
    const t = performance.now();
    rows = exampleSurvey(p, answer, 8);
    if (j >= 0) timings.push(performance.now() - t);
  }
  timings.sort((a, b) => a - b);
  const choices = rows.filter(Boolean);
  if (!choices.length) throw Error("No editable clues in " + label);
  console.log(
    label,
    choices.length,
    "edits",
    choices.filter((x) => x.count === undefined).length,
    "pending",
    timings[19].toFixed(3),
    timings[37].toFixed(3),
  );
}
console.log("Cap eight for every suggested edit. Median and p95 in ms including compilation.");
for (const kind of ["mines", "kuromasu", "cave", "kurotto", "ships", "park"]) {
  const p = standalone(kind, 9);
  p.field.clues[0] = 2;
  bench(p, "9×9 one light cell " + kind);
}
for (const text of [
  "kurodoko/5/5/i7g5l2l2g4i",
  "cave/6/6/g3q2h3jbj3i3i2g",
  "kurotto/5/5/30m4h6h4m02",
  "mines/4/4/h10g32g4k20",
  "nurikabe/4/4/1h1k2k2",
  "battleship/6/6/g12h2g30g3gk0r3w//c",
  "statuepark/7/7/078ii6000000290f0//t",
]) {
  const { puzzle } = readPuzzLink("https://puzz.link/p?" + text);
  bench(puzzle, "example " + puzzle.field.kind);
}
