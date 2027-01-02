import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { open, playerURL, root } from "./player.mjs";
import { Engine } from "../../dist/engine.js";
import { readPuzzLink, writePuzzLink } from "../../dist/puzzlink.js";
import { identifyPiece } from "../../dist/pieces.js";
import { standalone } from "../../dist/fields.js";
const url = (data) => "https://puzz.link/p?" + data;
let trips = 0,
  checked = 0;
function compare(p) {
  const source = playerURL(p);
  const { puzzle: q } = readPuzzLink(source);
  assert.equal(writePuzzLink(q), source);
  const { field: f, n } = q;
  const b = p.board;
  assert.deepEqual(
    f.pieces,
    b.bank.pieces.map(({ str, w, h }) =>
      identifyPiece(
        Array.from({ length: h }, (_, i) => str.slice(i * w, i * w + w))
          .join("/")
          .replaceAll("1", "#")
          .replaceAll("0", "."),
      ),
    ),
  );
  if (p.pid === "battleship")
    for (const c of Array.from(b.excell))
      assert.equal(f.totals[c.bx < 0 ? (c.by - 1) / 2 : n + (c.bx - 1) / 2], c.qnum);
  for (const c of Array.from(b.cell))
    assert.equal(
      f.clues[c.id],
      c.qnum < 0 ? 0 : p.pid === "statuepark" ? 3 - c.qnum : [2, 5, 7, 4, 6, 8, 3][c.qnum],
    );
  trips++;
  return q;
}
function accepts(p, answer) {
  for (const c of Array.from(p.board.cell)) c.qans = +(answer[c.id] === 1);
  p.board.rebuildInfo();
  p.checker.resetCache();
  return p.check(false).complete;
}
for (const id of ["battleship", "statuepark"]) {
  const data = readFileSync(join(root, "test/script/" + id + ".js"), "utf8").match(/url:\s*"([^"]+)"/)[1];
  const p = open(url(id + "/" + data));
  const result = new Engine(compare(p)).search(2);
  assert.equal(result.count, 1);
  assert.equal(accepts(p, result.solution), true);
  assert.equal(accepts(p, []), false);
  for (let n = 4; n <= 16; n++) {
    const player = open(url(`${id}/${n}/${n}/`));
    const b = player.board;
    for (const c of Array.from(b.cell)) c.qnum = id === "statuepark" ? [-1, 1, 2][c.id % 3] : (c.id % 8) - 1;
    for (const c of Array.from(b.excell)) c.qnum = (c.id % (n + 2)) - 1;
    for (const preset of b.bank.presets) {
      if (!preset.constant?.length || (id === "battleship" && preset.shortkey === "p")) continue;
      b.bank.initialize(preset.constant);
      if (b.bank.pieces.reduce((size, p) => size + p.str.split("1").length - 1, 0) <= n * n)
        compare(open(playerURL(player)));
    }
    const q = standalone(id === "statuepark" ? "park" : "ships", n);
    q.field.pieces =
      id === "statuepark" ? ["O4", "L3", "L3", identifyPiece("###/#../##.")] : ["I" + n, "I2", "I1"];
    if (q.field.kind === "park" && n === 4) q.field.allowFull = true;
    assert.deepEqual(compare(open(writePuzzLink(q))).field, q.field);
  }
}
console.log(trips, "piece links round-tripped, two valid and two damaged controls");
if (!process.argv.includes("--sets")) process.exit(0);
function check(kind, pieces, clues = [], totals = []) {
  const q = standalone(kind, 4),
    f = q.field;
  f.pieces = pieces;
  if (kind === "park") f.allowFull = true;
  for (const [i, v] of clues) f.clues[i] = v;
  for (const [i, v] of totals) f.totals[i] = v;
  const source = writePuzzLink(q);
  const p = open(source);
  assert.deepEqual(compare(p).field, f);
  const r = new Engine(q).search(65537, 65537);
  const actual = new Set(r.samples.map((a) => a.join("")));
  assert.equal(actual.size, r.count);
  const cells = Array.from(p.board.cell);
  for (let m = 0; m < 65536; m++) {
    let key = "";
    for (const c of cells) {
      c.qans = (m >> c.id) & 1;
      key += 2 - c.qans;
    }
    p.board.rebuildInfo();
    p.checker.resetCache();
    // A printed Battleships part contributes a shaded cell even if
    // qans is zero. Compare full occupancy, including the printed cells.
    const exact = cells.every((c) => c.isShade() === !!c.qans);
    assert.equal(exact && p.check(false).complete, actual.delete(key), source + " " + m);
    checked++;
  }
  assert.equal(actual.size, 0);
  console.log(source, r.count, "answers");
}
check("ships", ["I1", "I1", "I2"]);
check(
  "ships",
  ["I1", "I2"],
  [
    [2, 2],
    [8, 3],
  ],
  [
    [0, 0],
    [6, 1],
  ],
);
for (const part of [4, 5, 6, 7, 8]) check("ships", ["I3"], [[5, part]]);
check("park", ["I1", "I1", "I2"]);
check(
  "park",
  ["L3", "L3"],
  [
    [0, 1],
    [9, 2],
  ],
);
check("park", ["S4", "T4"]);
check("park", [identifyPiece("###/#../##.")]);
check("park", [identifyPiece("####/####/####/####")]);
console.log(checked, "complete shading comparisons");
