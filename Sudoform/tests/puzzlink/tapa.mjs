import assert from "node:assert/strict";
import { open, playerURL } from "./player.mjs";
import { Engine } from "../../dist/engine.js";
import { readPuzzLink, writePuzzLink } from "../../dist/puzzlink.js";
import { allTapaValues, printedTapa, tapaDigits } from "../../dist/tapa.js";

const link = (text) => "https://puzz.link/p?tapa/" + text;
let checks = 0;
function roundTrip(source) {
  const url = playerURL(source);
  const p = readPuzzLink(url).puzzle;
  assert.equal(writePuzzLink(p), url);
  const fields = Array.from(source.board.cell, (c) => c.qnums.map((v) => (v === -2 ? "?" : v)).join(""));
  assert.deepEqual(
    p.field.clues.map((v, i) => (v ? printedTapa(p.field, i) : "")),
    fields,
  );
  const back = open(writePuzzLink(p));
  assert.equal(back.getFileData(), source.getFileData());
  checks++;
  return p;
}

function permutations(text) {
  if (text.length < 2) return [text];
  const a = new Set();
  for (let k = 0; k < text.length; k++) {
    for (const rest of permutations(text.slice(0, k) + text.slice(k + 1))) a.add(text[k] + rest);
  }
  return [...a];
}
const groups = allTapaValues.flatMap((v) => permutations(tapaDigits(v)));
for (let n = 4; n <= 16; n++) {
  const source = open(link(n + "/" + n + "/"));
  roundTrip(source);
  const cells = source.board.cell;
  for (let k = 0; k < groups.length; k += cells.length) {
    for (const c of Array.from(cells)) {
      const text = groups[k + c.id] ?? "";
      c.qnums = [...text].map((d) => (d === "?" ? -2 : +d));
    }
    roundTrip(source);
  }
  for (const c of Array.from(cells)) c.qnums = [];
  cells[cells.length - 1].qnums = [-2];
  roundTrip(source);
}

const example = roundTrip(open(link("5/5/3n5hchhajn2")));
const a = new Engine(example).search(2);
assert.equal(a.count, 1);
for (const good of [true, false]) {
  const reference = open(writePuzzLink(example));
  if (good) for (const c of Array.from(reference.board.cell)) if (a.solution[c.id] === 1) c.setQans(1);
  assert.equal(reference.check(false).complete, good);
}
console.log(checks, "round trips", groups.length, "ordered clues per size, solved and damaged controls");
if (process.argv.includes("--sets")) {
  let tested = 0;
  for (const payload of ["v", "k.p", "k0p", "k3p", "ka1p", "k9p", "kb0p", "kd0p", "a7g.s"]) {
    const source = open(link("4/4/" + payload));
    const p = roundTrip(source);
    const masks = new Set();
    const found = new Engine(p).visitAnswers(65536, (values) => {
      masks.add(values.reduce((m, v, i) => m | ((v === 1) << i), 0));
    });
    assert.equal(found.count, masks.size);
    const cells = Array.from(source.board.cell);
    const fixed = cells.reduce((m, c) => m | (Number(!!c.qnums.length) << c.id), 0);
    for (let m = 0; m < 65536; m++) {
      if (m & fixed) continue;
      for (const c of cells) c.qans = (m >> c.id) & 1;
      source.board.rebuildInfo();
      source.checker.resetCache();
      assert.equal(source.check(false).complete, masks.delete(m), payload + " at " + m);
      tested++;
    }
    assert.equal(masks.size, 0);
    console.log(payload, found.count, "answers");
  }
  console.log(tested, "complete shading comparisons");
}
