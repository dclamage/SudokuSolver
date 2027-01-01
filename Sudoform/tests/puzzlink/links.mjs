// Optional, offline interoperability gate. Run against the same pinned
// reference build as audit.mjs. The application never imports that build.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { root, open, playerURL } from "./player.mjs";
import { join } from "node:path";
import { Engine } from "../../dist/engine.js";
import { blank, range } from "../../dist/model.js";
import { standalone } from "../../dist/fields.js";
import { typePuzzle } from "../../dist/type-library.js";
import { playerCreek } from "../../dist/puzzle-types.js";
import { readPuzzLink, writePuzzLink } from "../../dist/puzzlink.js";

let checks = 0;
function roundTrip(url) {
  const source = open(url);
  const { puzzle: q } = readPuzzLink(url);
  const encoded = writePuzzLink(JSON.parse(JSON.stringify(q)));
  const back = open(encoded);
  assert.equal(encoded, playerURL(source));
  assert.equal(back.getFileData(), source.getFileData());
  const corners = q.field?.kind === "template";
  const values = corners
    ? q.field.counts
    : q.field
      ? q.field.clues.map((v) => (v ? v - (q.field.kind === "mines" ? 4 : 3) : -1))
      : q.givens.map((d) => d || -1);
  assert.deepEqual(
    Array.from(corners ? source.board.cross : source.board.cell, (c) => c.qnum),
    values,
  );
  if (!q.field)
    for (const area of source.board.roommgr.components) {
      const ids = Array.from(area.clist, (c) => q.regions[c.id]);
      assert.equal(ids.length, q.n);
      assert.equal(new Set(ids).size, 1);
    }
  checks++;
  return q;
}

function checkUnique(url) {
  const q = roundTrip(url);
  const answer = new Engine(q).search(2);
  assert.equal(answer.count, 1);
  for (const correct of [true, false]) {
    const p = open(writePuzzLink(q));
    const cells = Array.from(p.board.cell);
    if (q.field) {
      if (correct) for (const c of cells) if (answer.solution[c.id] === 1) c.setQans(1);
    } else {
      const empty = cells.filter((c) => c.qnum < 0);
      for (const c of empty) c.setAnum(answer.solution[c.id]);
      if (!correct) empty[0].setAnum(-1);
    }
    assert.equal(p.check(false).complete, correct, url);
  }
}

for (const id of ["sudoku", "mines", "nurikabe", "creek"]) {
  const path = join(root, "test/script", id + ".js");
  const payload = readFileSync(path, "utf8").match(/url:\s*"([^"]+)"/)[1];
  checkUnique("https://puzz.link/p?" + id + "/" + payload);
  const sizes = id === "sudoku" ? [4, 6, 9, 16] : range(13).map((i) => i + 4);
  for (const n of sizes) {
    if (id === "creek") {
      const q = typePuzzle(playerCreek, n);
      roundTrip(writePuzzLink(q));
      const v = q.field.counts;
      for (let i = 0; i < v.length; i += 7) v[i] = i % 5;
      v[v.length - 1] = 1;
      roundTrip(writePuzzLink(q));
      v.fill(-1);
      v[n * (n + 1)] = 0;
      roundTrip(writePuzzLink(q));
      continue;
    }
    const q = id === "sudoku" ? blank(n) : standalone(id, n);
    if (id === "nurikabe") q.field.emptySea = true;
    roundTrip(writePuzzLink(q));
    const v = q.field ? q.field.clues : q.givens;
    for (const i of range(n * n))
      if (i % 13 === 4 || !i || i === n * n - 1)
        v[i] = id === "mines" ? 4 + (i % 9) : id === "nurikabe" ? 4 + (i % n) : 1 + (i % n);
    roundTrip(writePuzzLink(q));
    v.fill(0);
    v[n * n - 1] = id === "nurikabe" ? n * n + 3 : id === "mines" ? 4 : n;
    roundTrip(writePuzzLink(q));
  }
}
for (const data of [
  "sudoku/4/4/1h4g4l3h1",
  "mines/4/4/h10g32g4k20",
  "nurikabe/4/4/1h1k2k2",
  "creek/4/4/l6b1d61dj",
])
  checkUnique("https://puzz.link/p?" + data);
console.log(
  checks,
  "reference player round trips. Eight solved examples and eight damaged controls checked.",
);

if (process.argv.includes("--sets")) {
  let layouts = 0;
  for (const data of [
    "nurikabe/4/4/v",
    "nurikabe/4/4/-10u",
    "nurikabe/4/4/1h1k2k2",
    "mines/4/4/0u",
    "mines/4/4/8u",
    "mines/4/4/h10g32g4k20",
    "creek/4/4/zk",
    "creek/4/4/ezh",
    "creek/4/4/l6b1d61dj",
  ]) {
    const q = readPuzzLink("https://puzz.link/p?" + data).puzzle;
    const { samples, complete } = new Engine(q).sampleSpace(65536, 65536);
    assert.ok(complete);
    const masks = new Set(samples.map((a) => a.reduce((m, v, i) => m | ((v === 1) << i), 0)));
    assert.equal(masks.size, samples.length);
    const p = open(writePuzzLink(q));
    const cells = Array.from(p.board.cell);
    const fixed = cells.reduce((m, c) => m | ((c.qnum !== -1) << c.id), 0);
    for (let mask = 0; mask < 65536; mask++) {
      if (mask & fixed) continue;
      for (const c of cells) c.qans = (mask >> c.id) & 1;
      p.board.rebuildInfo();
      p.checker.resetCache();
      assert.equal(p.check(false).complete, masks.delete(mask), data + " at " + mask);
      layouts++;
    }
    assert.equal(masks.size, 0);
    console.log(data, samples.length, "answers");
  }
  console.log(layouts, "complete layout comparisons");
}
