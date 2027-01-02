import assert from "node:assert/strict";
import test from "node:test";
import { Engine } from "../dist/engine.js";
import { alignedAqre, readBorders, roomAnchor, writeBorders } from "../dist/puzzlink-rooms.js";
import { readPuzzLink, writePuzzLink, playerExport } from "../dist/puzzlink.js";

const url = (payload) => "https://puzz.link/p?" + payload;
const read = (payload) => readPuzzLink(url(payload)).puzzle;
const examples = [
  "lits/4/4/9q02jg",
  "aqre/6/6/444400vvo3u0012345g",
  "starbattle/6/6/1/4ilbhgdnmhou",
  "factors/5/5/rvvcm9jf54653-28ca2833-14",
];
const labels = [0, 0, 1, 1, 0, 1, 1, 2, 0, 1, 2, 2, 3, 3, 2, 2];
const border = writeBorders(4, 4, labels);
test("Room examples keep every wall, editable clue, answer and public source", () => {
  for (const data of examples) {
    const q = read(data);
    assert.equal(q.puzzLinkSource, url(data));
    assert.equal(writePuzzLink(q), url(data));
    assert.deepEqual(readPuzzLink(writePuzzLink(q)).puzzle, q);
    assert.equal(new Engine(q).search(2).count, 1);
  }
});

test("Padded room runs are independent by axis and reading order differs from the printed corner", () => {
  for (let w = 2; w <= 16; w++)
    for (let h = 2; h <= 16; h++) {
      const input = Array.from(
        { length: w * h },
        (_, i) => Math.floor(i / w) * Math.ceil(w / 2) + Math.floor((i % w) / 2),
      );
      const s = writeBorders(w, h, input);
      assert.equal(s.length, Math.ceil(((w - 1) * h) / 5) + Math.ceil(((h - 1) * w) / 5));
      const data = readBorders(s + "123", w, h);
      assert.equal(data.cursor, s.length);
      assert.deepEqual(data.labels, input);
    }
  const data = readBorders(border, 4, 4);
  assert.deepEqual(data.groups[1], [2, 3, 5, 6, 9]);
  assert.equal(roomAnchor(4, data.groups[1]), 5);
  for (const side of [1, 1.5, 17, Infinity]) assert.throws(() => readBorders("", side, 4), /dimensions/);
  assert.throws(() => readBorders("g0", 2, 2), /partial wall/);
  assert.throws(() => readBorders("01", 2, 2), /past the room/);
  assert.throws(() => readBorders("0", 2, 2), /invalid room/);
  assert.throws(() => writeBorders(4, 4, [0]), /per cell/);
});
test("Aqre alignment preserves blanks and real zeroes without moving the setter's labels on export", () => {
  const source = "aqre/4/4/" + border + "g02g",
    q = read(source),
    f = q.field;
  assert.deepEqual(f.areas, labels);
  assert.equal(f.counts[5], 0);
  assert.equal(f.counts[10], 2);
  assert.equal(f.counts[0], -1);
  const saved = f.counts.slice();
  f.counts[2] = 0;
  f.counts[5] = -1;
  assert.deepEqual(alignedAqre(4, f), { counts: saved, moved: 1 });
  assert.equal(writePuzzLink(q), url(source));
  assert.equal(f.counts[2], 0);
  f.counts[5] = 0;
  assert.match(playerExport(q).reason, /Two counts/);
  assert.throws(() => read("aqre/4/4/" + border + "g06g"), /exceeds/);
  assert.throws(() => read("aqre/4/4/" + border + "g.2g"), /question/);
});
test("Star Battle shares cell geometry, refuses disconnected regions and keeps the star count", () => {
  const data = "starbattle/4/4/1/" + border;
  const q = read(data);
  assert.deepEqual(q.regions, labels);
  assert.equal(q.field.count, 1);
  q.field.count = 2;
  assert.equal(writePuzzLink(q), url("starbattle/4/4/2/" + border));
  q.field.regions = false;
  assert.match(playerExport(q).reason, /each region/);
  q.field.regions = true;
  q.regions[15] = 0;
  assert.match(playerExport(q).reason, /connected/);
  assert.throws(() => read("starbattle/4/4/1/000000"), /4 regions/);
  assert.throws(() => read("starbattle/4/4/0/" + border), /stars/);
});
test("Product clues travel with editable cages, including unnumbered outlines", () => {
  const data = "factors/4/4/" + border + "2g4c";
  const q = read(data);
  assert.deepEqual(q.houses, { rows: true, columns: true, regions: false });
  assert.deepEqual(q.elements[1], { kind: "tomtom", cells: [2, 3, 5, 6, 9], label: "" });
  q.elements.reverse();
  assert.equal(writePuzzLink(q), url(data));
  q.elements[0].value = 3;
  assert.equal(writePuzzLink(q), url("factors/4/4/" + border + "2g43"));
  for (const [change, re] of [
    [(p) => (p.elements[0].operation = "+"), /multiplication/],
    [(p) => (p.elements[0].color = "#112233"), /styling/],
    [(p) => p.elements[0].cells.push(0), /overlap/],
    [(p) => p.elements.pop(), /every cell/],
    [(p) => (p.givens[1] = 1), /given digits/],
    [(p) => (p.houses.regions = true), /rows and columns/],
    [(p) => p.elements[1].cells.push(p.elements[0].cells.shift()), /connected/],
  ]) {
    const p = structuredClone(q);
    change(p);
    assert.match(playerExport(p).reason, re);
  }
  assert.throws(() => read("factors/4/4/" + border + "0g43"), /positive product/);
});
test("Room exports reject new fixed marks and unknown player data", () => {
  for (const data of examples) {
    assert.throws(() => read(data + "0"), /Extra/);
    assert.throws(() => read(data.replace("/", "/v/")), /option/);
    assert.throws(() => read(data.replace(/\/\d+\//, "/3/")), /square/);
    const q = read(data);
    if (q.field) {
      q.field.clues[1] = 1;
      assert.match(playerExport(q).reason, /fixed layout/);
    }
  }
});
