import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { root, open, playerURL } from "./player.mjs";
import { checkGrid, gridEngine, colOf, rowOf, coordKey } from "../../dist/custom-grid.js";
import { readPuzzLink } from "../../dist/puzzlink.js";
import { writeLoopLink } from "../../dist/puzzlink-loops.js";
const url = (data) => "https://puzz.link/p?" + data;
let checks = 0;
function roundTrip(source) {
  const link = playerURL(source);
  const { grid: q } = readPuzzLink(link);
  const encoded = writeLoopLink(JSON.parse(JSON.stringify(q)));
  const back = open(encoded);
  assert.equal(encoded, link);
  assert.equal(back.getFileData(), source.getFileData());
  for (const c of Array.from(source.board.cell)) {
    const id = coordKey((c.by - 1) / 2, (c.bx - 1) / 2),
      game = q.loops;
    if (game.pearls) assert.equal(game.pearls[id], [undefined, "white", "black"][c.qnum]);
    else if (game.yajilin) {
      const a = game.yajilin.arrows[id];
      assert.deepEqual(
        a,
        c.qnum === -1
          ? undefined
          : c.qnum < 0
            ? "block"
            : { direction: ["", "up", "down", "left", "right"][c.qdir], count: c.qnum },
      );
    } else assert.equal(game.numbers[id], c.qnum === -1 ? undefined : c.qnum);
  }
  checks++;
  return q;
}
function positions(p, q) {
  const g = checkGrid(q).loops,
    shift = q.loops.only === "borders" ? 0 : 1;
  const lines = [...g.cells, ...g.borders].map(([a, b]) =>
    p.board.getb(colOf(a) + colOf(b) + shift, rowOf(a) + rowOf(b) + shift),
  );
  assert.equal(lines.length, p.board.border.length);
  assert.equal(new Set(lines).size, lines.length);
  return { lines, cells: q.loops.yajilin ? Array.from(p.board.cell) : [] };
}
function checkUnique(data) {
  const p = open(url(data)),
    q = roundTrip(p);
  const { count, solution } = gridEngine(q).search(2);
  assert.equal(count, 1);
  const { lines, cells } = positions(p, q);
  lines.forEach((line, i) => {
    if (solution[i] === 1) line.setLine();
  });
  for (const c of cells) if (solution[lines.length + c.id] === 1) c.setQans(1);
  assert.ok(p.check(false).complete, data);
  lines.find((e) => e.line).removeLine();
  assert.equal(p.check(false).complete, false);
}

for (const id of ["mashu", "slither", "yajilin"]) {
  const path = join(root, "test/script", id + ".js");
  const payload = readFileSync(path, "utf8").match(/url:\s*"([^"]+)"/)[1];
  checkUnique(id + "/" + payload);
  for (const [w, h] of [
    [2, 2],
    [6, 10],
    [10, 6],
    [3, 16],
    [16, 3],
    [16, 16],
    [5, 7],
    [7, 5],
  ]) {
    const n = w * h;
    const body =
      id === "mashu" ? "0".repeat(Math.ceil(n / 3)) : id === "slither" ? "g".repeat(n) : "a".repeat(n);
    const p = open(url([id, w, h, body].join("/")));
    roundTrip(p);
    for (const c of Array.from(p.board.cell)) {
      if (c.id % 7 !== 0 && c.id !== n - 1) continue;
      if (id === "slither") c.qnum = c.id % 5;
      if (id === "mashu") c.qnum = 1 + (c.id % 2);
      if (id === "yajilin") {
        c.qnum = c.id % 16;
        c.qdir = 1 + (c.id % 4);
      }
    }
    roundTrip(p);
    if (id === "yajilin") {
      p.setConfig("disptype_yajilin", 2);
      if (n === 4) Object.assign(p.board.cell[0], { qnum: -1, qdir: 0 });
      p.board.cell[n - 1].qnum = -3;
      p.board.cell[n - 1].qdir = 0;
      roundTrip(p);
    }
  }
}
for (const data of ["slither/5/4/gdg6635bh8d", "mashu/5/4/0130050", "yajilin/b/5/4/k4111f30"])
  checkUnique(data);
roundTrip(open(url("yajilin/3/2/0.e")));
for (const data of ["yajilin/b/2/2/++++/", "yajilin/b/2/2/10b+/"]) {
  const p = open(url(data));
  for (const c of Array.from(p.board.cell)) if (c.qnum === -1) c.setQans(1);
  assert.ok(p.check(false).complete);
  assert.throws(() => readPuzzLink(url(data)), /without a loop/);
}
console.log(checks, "loop round trips. Six solved examples and six damaged controls checked.");

if (process.argv.includes("--sets")) {
  let layouts = 0;
  for (const data of [
    "slither/2/2/j",
    "slither/2/2/ag",
    "slither/2/2/eg",
    "slither/2/2/33c",
    "mashu/3/2/00",
    "mashu/3/2/30",
    "mashu/3/2/60",
    "yajilin/3/2/f",
    "yajilin/3/2/40e",
    "yajilin/b/3/2/+e",
    "yajilin/3/2/0.e",
    "yajilin/b/3/2/0.e",
    "yajilin/3/2/41e",
  ]) {
    const p = open(url(data)),
      q = readPuzzLink(url(data)).grid;
    const { lines, cells } = positions(p, q),
      slots = lines.length + cells.length;
    const { samples, complete } = gridEngine(q).sampleSpace(1 << slots, 1 << slots);
    assert.ok(complete);
    const answers = new Set(samples.map((a) => a.reduce((m, v, i) => m | ((v === 1) << i), 0)));
    assert.equal(answers.size, samples.length);
    let blocked = 0;
    for (const c of cells)
      if (c.qnum !== -1) {
        blocked |= 1 << (lines.length + c.id);
        lines.forEach((line, i) => {
          if (line.sidecell.includes(c)) blocked |= 1 << i;
        });
      }
    for (let m = 0; m < 1 << slots; m++) {
      if (m & blocked) continue;
      lines.forEach((line, i) => (line.line = (m >> i) & 1));
      for (const c of cells) c.qans = (m >> (lines.length + c.id)) & 1;
      p.board.rebuildInfo();
      p.checker.resetCache();
      assert.equal(p.check(false).complete, answers.delete(m), data + " at " + m);
      layouts++;
    }
    assert.equal(answers.size, 0);
    console.log(data, samples.length, "answers");
  }
  console.log(layouts, "complete loop layout comparisons");
}
