import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { readPuzzLink, writePuzzLink } from "../dist/puzzlink.js";
import { readBits, writeBits } from "../dist/puzzlink-codec.js";
import { standalone } from "../dist/fields.js";
import { identifyPiece, tetrominoes, pentominoes } from "../dist/pieces.js";
const url = (body) => "https://puzz.link/p?" + body;
const read = (body) => readPuzzLink(url(body)).puzzle;
const park = "statuepark/7/7/078ii6000000290f0//t",
  ships = "battleship/6/6/g12h2g30g3gk0r3w//c";
test("Inventory links reopen as editable examples with the fleet, totals and circles intact", () => {
  for (const data of [park, ships]) {
    const p = read(data);
    assert.equal(p.puzzLinkSource, url(data));
    assert.equal(writePuzzLink(p), url(data));
    assert.equal(new Engine(p).search(2).count, 1);
    const q = JSON.parse(JSON.stringify(p));
    q.field.pieces.push("I1");
    const link = writePuzzLink(q);
    assert.notEqual(link, url(data));
    assert.equal(q.puzzLinkSource, url(data));
    assert.deepEqual(readPuzzLink(link).puzzle.field, q.field);
  }
  const q = read(ships);
  assert.deepEqual(q.field.totals, [-1, 3, 0, -1, 3, -1, -1, 1, 2, -1, -1, 2]);
  assert.deepEqual(q.field.pieces, ["I1", "I1", "I1", "I2", "I2", "I3"]);
  assert.equal(q.field.clues[5], 2);
  assert.equal(q.field.clues[18], 4);
  q.field.totals[1] = -1;
  q.field.totals[9] = 0;
  q.field.clues[0] = 1;
  assert.throws(() => writePuzzLink(q), /generic/);
  q.field.clues[0] = 5;
  assert.deepEqual(readPuzzLink(writePuzzLink(q)).puzzle.field, q.field);
  assert.deepEqual(read(park).field.pieces, tetrominoes);
});
test("Presets preserve multiplicity, custom rotations survive edits and remixes retain canonical shapes", () => {
  assert.deepEqual(read("statuepark/9/9///p").field.pieces, pentominoes);
  assert.deepEqual(
    read("statuepark/8/8///d").field.pieces,
    tetrominoes.flatMap((x) => [x, x]),
  );
  assert.equal(read("battleship/10/10///e").field.pieces.length, 15);
  const custom = read("statuepark/5/5/000000000/3/12o/21o/23f");
  assert.deepEqual(custom.field.pieces, ["I2", "I2", "S4"]);
  custom.field.clues[0] = 1;
  assert.equal(writePuzzLink(custom), url("statuepark/5/5/i00000000/3/12o/21o/23f"));
  delete custom.puzzLinkSource;
  assert.deepEqual(readPuzzLink(writePuzzLink(custom)).puzzle.field, custom.field);
  const q = standalone("park", 16);
  q.field.pieces = [...tetrominoes, ...pentominoes, identifyPiece("###/#../##."), "I16"];
  assert.deepEqual(readPuzzLink(writePuzzLink(q)).puzzle.field, q.field);
});
test("The player accepts one piece filling a board with no clear cells", () => {
  const p = read("statuepark/4/4/000000/1/44vvvg");
  assert.equal(new Engine(p).search(2).count, 1);
  delete p.field.allowFull;
  assert.equal(new Engine(p).search(2).count, 0);
  assert.throws(() => writePuzzLink(p), /whole grid/);
  p.field.allowFull = 1;
  assert.throws(() => writePuzzLink(p), /covered/);
});
test("Reject missing, disconnected, padded, oversized, unknown or silently unsupported inventory data", () => {
  for (const data of [
    "battleship/4/4/nv",
    "battleship/4/4/5mv//c",
    "battleship/4/4/n7u//c",
    "battleship/4/4/nv//p",
    "battleship/4/4/nv/1/22s",
    "statuepark/4/4///z",
    "statuepark/4/4///x",
    "statuepark/4/4/v/1/11g",
    "statuepark/4/4//2/21o",
    "statuepark/4/4//1/22i",
    "statuepark/4/4//1/21g",
    "statuepark/4/4//1/51v",
    "statuepark/5/5//1/55vvvvv",
    "statuepark/4/4//1/11h",
    "statuepark/v/4/4//1/11g",
    "statuepark/4/5//1/11g",
    "statuepark/4/4//1/11g/11g",
  ])
    assert.throws(() => read(data), undefined, data);
});
test("Shared bitmaps preserve five-cell boundaries and validate trimmed tails", () => {
  for (let n = 1; n <= 256; n++) {
    const values = Array.from({ length: n }, (_, i) => +(i % 11 === 0));
    for (const trim of [true, false])
      assert.deepEqual(readBits(writeBits(values, trim), n, "map", trim), values);
  }
  assert.throws(() => readBits("u", 3, "map", true), /beyond/);
  assert.throws(() => readBits("g", 6, "map"), /incomplete/);
});
