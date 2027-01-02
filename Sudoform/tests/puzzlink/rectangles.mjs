import assert from "node:assert/strict";
import { open, playerURL } from "./player.mjs";
import { checkGrid, countGrid, gridEngine } from "../../dist/custom-grid.js";
import { mineType, playerCreek } from "../../dist/puzzle-types.js";
import { readPuzzLink, writeGridLink } from "../../dist/puzzlink.js";
const url = (data) => "https://puzz.link/p?" + data;
let loops = 0;
function compare(source) {
  const link = playerURL(source);
  const { grid: q } = readPuzzLink(link);
  const encoded = writeGridLink(q);
  assert.equal(encoded, link);
  assert.equal(open(encoded).getFileData(), source.getFileData());
  const cells = source.pid === "creek" ? source.board.cross : source.board.cell;
  assert.deepEqual(
    q.template.counts,
    Array.from(cells, (c) => c.qnum),
  );
  assert.equal(q.frame.width, source.board.cols);
  assert.equal(q.frame.height, source.board.rows);
  assert.equal(checkGrid(q).active.length, source.board.cell.length);
  loops++;
  return q;
}
for (const [w, h] of [
  [2, 2],
  [2, 16],
  [16, 2],
  [3, 3],
  [3, 4],
  [4, 3],
  [6, 10],
  [10, 6],
  [15, 16],
  [16, 15],
]) {
  for (const d of [mineType, playerCreek]) {
    const q = countGrid(d, w, h),
      counts = q.template.counts;
    compare(open(writeGridLink(q)));
    counts[0] = 0;
    counts[counts.length - 1] = 1;
    const p = open(writeGridLink(q));
    assert.deepEqual(compare(p).template.counts, counts);
    const cells = d === mineType ? p.board.cell : p.board.cross;
    for (const c of Array.from(cells)) if (c.id % 7 === 1) c.qnum = c.id % (d === mineType ? 9 : 5);
    compare(p);
  }
}

const cases = ["mines/5/3/g3g3h314g1102g", "creek/3/5/6ci522ai372c"];
for (const data of cases) {
  const p = open(url(data)),
    q = compare(p);
  const answer = gridEngine(q).search(2);
  assert.equal(answer.count, 1);
  const cells = Array.from(p.board.cell);
  for (const c of cells) if (answer.solution[c.id] === 1) c.setQans(1);
  assert.equal(p.check(false).complete, true);
  cells.find((c) => c.qans === 1).setQans(0);
  assert.equal(p.check(false).complete, false);
}
console.log(loops, "shading round trips. Two solved examples and two damaged controls checked.");
if (process.argv.includes("--sets")) {
  let layouts = 0;
  for (const data of [
    ...cases,
    "mines/2/3/l",
    "mines/3/2/0k",
    "mines/3/2/8k",
    "creek/3/2/r",
    "creek/2/3/r",
    "creek/2/3/do",
    "creek/3/2/ao",
  ]) {
    const p = open(url(data)),
      q = readPuzzLink(url(data)).grid;
    const cells = Array.from(p.board.cell),
      max = 1 << cells.length;
    const { samples, complete } = gridEngine(q).sampleSpace(max, max);
    assert.ok(complete);
    const masks = new Set(samples.map((a) => a.reduce((m, v, i) => m | ((v === 1) << i), 0)));
    assert.equal(masks.size, samples.length);
    const fixed = cells.reduce((m, c) => m | ((c.qnum !== -1) << c.id), 0);
    for (let m = 0; m < max; m++) {
      if (m & fixed) continue;
      for (const c of cells) c.qans = (m >> c.id) & 1;
      p.board.rebuildInfo();
      p.checker.resetCache();
      assert.equal(p.check(false).complete, masks.delete(m), data + " at " + m);
      layouts++;
    }
    assert.equal(masks.size, 0);
    console.log(data, samples.length, "answers");
  }
  console.log(layouts, "small shading layout comparisons");
}
