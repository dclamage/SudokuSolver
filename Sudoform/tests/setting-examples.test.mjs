import assert from "node:assert/strict";
import test from "node:test";
import { compareEdge } from "../dist/edge-analysis.js";
import { Engine } from "../dist/engine.js";
import { toggleBlock } from "../dist/loop-analysis.js";
import { validate } from "../dist/model.js";
import { settingExamples } from "../dist/setting-examples.js";
import { surveyStarRegions } from "../dist/star-analysis.js";
import { tapaBase } from "../dist/tapa.js";
import { nearestWalls } from "../dist/wall-repairs.js";

const draft = (tool) => settingExamples.find((entry) => entry.tool === tool).make();
const solve = (p) => new Engine(validate(p)).search(8);

test("returning to the bulb eliminates one of two answers", () => {
  const p = draft("return-line");
  const solution = solve(p);
  assert.equal(solution.count, 1);
  assert.equal(p.elements[0].cells.map(i => solution.solution[i]).join(""), "42134");
  p.elements[0].cells.pop();
  assert.equal(solve(p).count, 2);
});

test("each setting example makes an independent editable document", () => {
  for (const { make } of settingExamples) {
    const first = make();
    const saved = JSON.stringify(first);
    validate(JSON.parse(saved));
    first.givens[0] = 2;
    first.elements.length = 0;
    if (first.oneUp) first.oneUp.walls.pop();
    if (first.field) first.field.clues.fill(0);
    if (first.route) first.route.cells[0] = 2;
    assert.equal(JSON.stringify(make()), saved);
  }
});

test("the Kropki example changes the only solution and a white dot admits both", () => {
  const p = draft("compare-markers");
  const { options } = compareEdge(p, { cells: [0, 1], kind: "dot", cap: 8 });
  const [empty, white, black] = options;
  assert.deepEqual(
    options.map((x) => x.public.count),
    [1, 2, 1],
  );
  assert.equal(empty.answer.join(""), "2314413212433421");
  assert.equal(black.answer.join(""), "2134431212433421");
  assert.equal(black.change.kept.count, 0);
  assert.equal(white.change.kept.count, 1);
  assert.equal(white.change.gained.count, 1);
});

test("the One Up and Simple Loop examples have the advertised repairs", () => {
  const walls = draft("one-up");
  assert.equal(solve(walls).count, 0);
  assert.equal(nearestWalls(walls, 8, false, true).distance, 3);
  assert.equal(nearestWalls(walls, 8, true, true).distance, 5);
  const loop = draft("simple-loop");
  assert.equal(solve(loop).count, 6);
  const blocked = toggleBlock(loop, 0);
  assert.equal(solve(blocked).count, 0);
  assert.equal(solve(toggleBlock(blocked, 6)).count, 1);
});

test("the Tapa and Star Battle examples replace one unique layout with another", () => {
  const p = draft("tapa");
  assert.equal(p.field.clues[6], tapaBase + 15);
  const before = solve(p);
  p.field.clues[6] = tapaBase + 5;
  const after = solve(p);
  assert.equal(before.count, 1);
  assert.equal(after.count, 1);
  assert.notDeepEqual(before.solution, after.solution);
  const stars = surveyStarRegions(draft("star-regions"), {
    region: 0,
    connected: true,
    protect: false,
    cap: 8,
  });
  const moved = stars.options.find((row) => row.cell === 6);
  assert.equal(stars.current.public.count, 1);
  assert.equal(moved.status, "unique");
  assert.equal(moved.turnover.kept.count, 0);
});
