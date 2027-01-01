import test from "node:test";
import assert from "node:assert/strict";
import { checkGrid, coordKey, framedGrid, gridEngine, publicGrid } from "../dist/custom-grid.js";
import { readPuzzLink, playerExport } from "../dist/puzzlink.js";
import { writeLoopLink } from "../dist/puzzlink-loops.js";
import { gridSVG } from "../dist/grid-svg.js";

const url = (data) => "https://puzz.link/p?" + data;
const read = (data) => readPuzzLink(url(data)).grid;
const examples = ["slither/5/4/gdg6635bh8d", "mashu/5/4/0130050", "yajilin/b/5/4/k4111f30"];
test("Loop examples open in the clue editor with one solution and re-encode public clues", () => {
  for (const [i, data] of examples.entries()) {
    const result = readPuzzLink(url(data));
    const { grid: q } = result;
    assert.equal(result.kind, "grid");
    assert.deepEqual(
      [result.name, result.width, result.height, result.clues],
      [["Slitherlink", "Masyu", "Yajilin"][i], 5, 4, [8, 4, 3][i]],
    );
    assert.equal(gridEngine(q).search(2).count, 1);
    assert.equal(q.puzzLinkSource, url(data));
    assert.equal(writeLoopLink(q), url(data));
    assert.deepEqual(readPuzzLink(writeLoopLink(publicGrid(q))).grid, q);
  }
  const sl = read(examples[0]);
  assert.equal(sl.loops.numbers[coordKey(2, 0)], 0);
  assert.equal(sl.loops.numbers[coordKey(3, 4)], 3);
  const masyu = read(examples[1]);
  assert.deepEqual(masyu.loops.pearls, { 64: "white", 66: "white", 193: "white", 194: "black" });
  const y = read(examples[2]),
    g = checkGrid(y);
  assert.deepEqual(y.loops.yajilin.arrows, {
    129: { direction: "right", count: 1 },
    130: { direction: "up", count: 1 },
    196: { direction: "left", count: 0 },
  });
  const answer = gridEngine(y, g).search(2).solution;
  assert.equal([131, 132].filter((id) => answer[g.loops.cells.length + g.index.get(id)] === 1).length, 1);
});

test("Public loop links retain geometry, color, direction and the last count through arbitrary blank runs", () => {
  for (const [width, height] of [
    [2, 2],
    [2, 16],
    [16, 2],
    [6, 10],
    [10, 6],
    [16, 16],
    [3, 3],
    [11, 13],
  ]) {
    for (const kind of ["slitherlink", "masyu", "yajilin"]) {
      const q = framedGrid(kind, width, height);
      const verify = () => assert.deepEqual(readPuzzLink(writeLoopLink(q)).grid.loops, q.loops);
      verify();
      const g = q.loops;
      for (let i = 0; i < width * height; i++) {
        if (i % 11 && i !== width * height - 1) continue;
        const id = coordKey(Math.floor(i / width), i % width);
        if (g.pearls) g.pearls[id] = i % 2 ? "white" : "black";
        else if (g.yajilin)
          g.yajilin.arrows[id] = { count: i % 16, direction: ["up", "down", "left", "right"][i % 4] };
        else g.numbers[id] = i % 5;
      }
      verify();
    }
  }
  const q = read("slither/2/2/4i");
  assert.equal(writeLoopLink(q), url("slither/2/2/eg"));
  assert.equal(gridEngine(q).search(14).count, 1);
  delete q.loops.numbers[0];
  const blank = readPuzzLink(writeLoopLink(q)).grid;
  assert.equal(gridEngine(blank).search(14).count, 13);
  q.loops.numbers = { 0: 3, 1: 3, 64: 2 };
  assert.equal(gridEngine(readPuzzLink(writeLoopLink(q)).grid).search(2).count, 0);
});

test("Switching Yajilin display preserves unnumbered blockers and every playable line", () => {
  const p = read("yajilin/3/2/0.e");
  assert.match(gridSVG(p, checkGrid(p)), />\?<\/text>/);
  assert.equal(writeLoopLink(p), url("yajilin/3/2/0.e"));
  const answer = gridEngine(p).search(2);
  assert.equal(answer.count, 1);
  assert.equal(publicGrid(p).loops.yajilin.plainArrows, true);
  delete p.loops.yajilin.plainArrows;
  assert.equal(writeLoopLink(p), url("yajilin/b/3/2/+e"));
  const q = read("yajilin/b/3/2/0.e");
  assert.deepEqual(p.loops, q.loops);
  assert.deepEqual(gridEngine(q).search(2).solution, answer.solution);
  assert.doesNotMatch(gridSVG(q, checkGrid(q)), />\?<\/text>/);
  q.loops.yajilin.arrows = { 5: "block" };
  assert.throws(() => writeLoopLink(q), /active cells/);
});

test("Loop links leave credit in projects, omit private goals and report unsupported public marks", () => {
  const q = read(examples[2]);
  q.author = "A. Setter";
  q.loops.intentions = [{ layer: "cells", edge: [0, 1], value: 1 }];
  q.loops.yajilin.intentions[1] = 1;
  const shared = publicGrid(q);
  assert.equal(shared.author, q.author);
  assert.equal(shared.puzzLinkSource, undefined);
  assert.deepEqual(shared.loops.intentions, []);
  assert.deepEqual(shared.loops.yajilin.intentions, {});
  assert.equal(playerExport(q).url, url(examples[2]));
  q.loops.marks = q.loops.intentions;
  assert.match(playerExport(q).reason, /fixed segments/);
  q.loops.marks = [];
  q.loops.yajilin.marks = { 2: 1 };
  assert.match(playerExport(q).reason, /shading/);
  q.loops.yajilin.marks = {};
  q.holes = [2];
  assert.match(playerExport(q).reason, /cutouts/);
  q.holes = [];
  for (const extra of [{ author: 1 }, { puzzLinkSource: "https://other.test/" }, { author: "a".repeat(101) }])
    assert.throws(() => checkGrid({ ...q, ...extra }));
  assert.throws(() => writeLoopLink(framedGrid("loops", 3, 3)), /Slitherlink/);
});

test("Malformed, lossy and degenerate loop links cannot replace a project", () => {
  for (const [body, reason] of [
    ["slither/3/2/.", /question mark/],
    ["slither/3/2/k", /ends/],
    ["slither/3/2/m", /past/],
    ["slither/3/2/f", /count/],
    ["slither/3/2/lg", /Extra/],
    ["slither/3/17/g", /16/],
    ["mashu/b/3/2/00", /option/],
    ["mashu/3/2/r0", /pearl/],
    ["mashu/2/2/01", /past/],
    ["mashu/3/2/000", /grid size/],
    ["mashu/1/2/00", /16/],
    ["yajilin/v/3/2/f", /option/],
    ["yajilin/3/2/00e", /direction/],
    ["yajilin/3/2/3.e", /count/],
    ["yajilin/3/2/710e", /0 to 15/],
    ["yajilin/3/2/4", /count/],
    ["yajilin/3/2/+e", /invisible/],
    ["yajilin/b/2/2/10b+", /without a loop/],
    ["yajilin/b/2/2/++++/", /without a loop/],
  ])
    assert.throws(() => read(body), reason, body);
  const impossible = read("yajilin/b/2/2/11b+");
  assert.equal(gridEngine(impossible).search(2).count, 0);
  assert.equal(writeLoopLink(impossible), url("yajilin/b/2/2/11b+/"));
});
