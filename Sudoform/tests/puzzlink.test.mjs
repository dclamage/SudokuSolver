import assert from "node:assert/strict";
import test from "node:test";
import { blank, validate, range } from "../dist/model.js";
import { emptyMarks } from "../dist/marks.js";
import { standalone } from "../dist/fields.js";
import { Engine } from "../dist/engine.js";
import { compareIslands } from "../dist/island-survey.js";
import { playerLink, readNumbers, writeNumbers } from "../dist/puzzlink-codec.js";
import { readPuzzLink, writePuzzLink, playerExport } from "../dist/puzzlink.js";

const url = (payload) => "https://puzz.link/p?" + payload;
const read = (payload) => readPuzzLink(url(payload)).puzzle;
const copy = (q) => readPuzzLink(writePuzzLink(validate(JSON.parse(JSON.stringify(q))))).puzzle;
const examples = ["sudoku/4/4/1h4g4l3h1", "mines/4/4/h10g32g4k20", "nurikabe/4/4/1h1k2k2"];

test("Raw player query and number codes preserve punctuation, zero, blanks and extended values", () => {
  assert.deepEqual(playerLink(" https://puzz.link/p?abc_edit/f/5/6/+100%100/part/ "), {
    id: "abc",
    width: 5,
    height: 6,
    body: "+100%100/part",
    flag: "f",
  });
  const values = [
    -2,
    -1,
    0,
    15,
    16,
    255,
    256,
    4095,
    4096,
    8191,
    8192,
    12239,
    12240,
    77775,
    77776,
    1126351,
    ...Array(45).fill(-1),
  ];
  const encoded = writeNumbers(values);
  assert.equal(encoded, ".g0f-10-ff+100+fff=000=fff@000@fcf*0000*ffff$00000$fffffzzk");
  assert.deepEqual(readNumbers(encoded + "/next", values.length), { values, cursor: encoded.length });
  assert.equal(readNumbers("%1bc", 1).values[0], 8192 + 0x1bc);
  for (const value of [-3, 0.1, 1126352, NaN]) assert.throws(() => writeNumbers([value]));
  for (const length of [-1, 0, 3.5, 4097]) assert.throws(() => readNumbers("g", length));
  for (const input of ["-0g", "-0", "+", "=", "%xz0", "$0", "*0", "/"])
    assert.throws(() => readNumbers(input, 1));
});

test("All three examples are unique and reopen with the same editable clues", () => {
  for (const data of examples) {
    const q = read(data);
    assert.equal(new Engine(q).search(2).count, 1);
    assert.deepEqual(copy(q), q);
    assert.equal(writePuzzLink(q), url(data));
    assert.equal(q.puzzLinkSource, url(data));
    const [id, ...tail] = data.split("/");
    assert.deepEqual(readPuzzLink("http://pzv.jp/p.html?" + id + "_play/" + tail.join("/") + "/").puzzle, q);
    assert.deepEqual(readPuzzLink("puzz.link/p?" + id + "_edit/" + tail.join("/")).puzzle, q);
  }
  const q = read(examples[1]);
  assert.equal(q.field.clues[3], 4);
  assert.equal(q.field.clues[1], 0);
  assert.equal(q.field.total, undefined);
  assert.equal(q.field.digits, false);
  q.field.clues[3] = 0;
  assert.notEqual(writePuzzLink(q), q.puzzLinkSource);
  assert.deepEqual(copy(q).field.clues, q.field.clues);
});

test("Reader rejects variants, incomplete runs, missing dimensions, extra payloads and lossy clues", () => {
  const bad = [
    ["sudoku/4/4/t", /ends/],
    ["sudoku/4/4/w", /past/],
    ["sudoku/4/4/vv", /Extra/],
    ["sudoku/4/4/v//", /Extra/],
    ["sudoku/4/4/0u", /1 to 4/],
    ["sudoku/4/4/5u", /r1c1/],
    ["sudoku/8/8/zzzj", /boxes/],
    ["sudoku/4/5/z", /rectangular/],
    ["sudoku/v:extra/4/4/v", /variant/],
    ["sudoku/e/4/4/v", /option/],
    ["mines/4/4/.u", /question mark/],
    ["mines/4/4/9u", /0 to 8/],
    ["mines/1/3/i", /width/],
    ["nurikabe/4/4/0u", /1 to 16/],
    ["nurikabe/4/4/-11u", /1 to 16/],
    ["nurikabe/16/16/+10", /extended/],
    ["mines/000/000/v", /width/],
    ["sudoku/4", /height/],
    ["sudoku/4/4/v?a=1", /parameters/],
    ["sudoku/4/4/v#more", /parameters/],
    ["pzprv3/sudoku/4/4", /saved/],
    ["type=player&pzprv3%2Fsudoku", /saved/],
    ["unknown/4/4/v", /type/],
    ["sudoku/4/4/" + "g".repeat(17000), /16,384/],
  ];
  for (const [data, pattern] of bad) assert.throws(() => read(data), pattern, data);
  for (const badHost of [
    "https://puzz.link.fake",
    "https://other.test",
    "file:///puzz.link",
    "https://puzz.link@elsewhere.com",
  ])
    assert.throws(() => readPuzzLink(badHost + "/p?sudoku/4/4/v"), /direct/);
});

test("Only clue data travels. Private notes and credits are excluded, unsupported public rules block export", () => {
  const q = read(examples[0]);
  q.author = "Author";
  q.title = "Private title";
  q.notes = emptyMarks(q);
  q.notes.center[1] = 3;
  q.intentions = [{ cells: [0], mask: 1, layer: "digits", mode: "every", count: 1 }];
  assert.equal(writePuzzLink(q), url(examples[0]));
  assert.equal(copy(q).author, "");
  assert.equal(copy(q).intentions, undefined);
  q.givenMarks = emptyMarks(q);
  q.givenMarks.corner[1] = 3;
  assert.match(playerExport(q).reason, /given pencilmarks/);
  delete q.givenMarks;
  q.rules = "Extra rule";
  assert.throws(() => writePuzzLink(q), /written rules/);
  q.rules = "";
  q.elements.push({ kind: "thermo", cells: [1, 2] });
  assert.throws(() => writePuzzLink(q), /constraints/);
  const free = blank(4);
  free.houses = { rows: false, columns: false, regions: false };
  assert.throws(() => writePuzzLink(free), /standard/);
  for (const n of [4, 6, 9, 16]) {
    const p = blank(n);
    p.givens[n * n - 1] = n;
    p.regions = p.regions.map((i) => n - 1 - i);
    assert.deepEqual(copy(p).givens, p.givens);
    [p.regions[0], p.regions[n * n - 1]] = [p.regions[n * n - 1], p.regions[0]];
    assert.throws(() => writePuzzLink(p), /boxes/);
  }
  const m = read(examples[1]);
  m.field.total = 0;
  assert.throws(() => writePuzzLink(m), /mine total/);
  delete m.field.total;
  m.field.clues[0] = 2;
  assert.throws(() => writePuzzLink(m), /fixed mark/);
  m.field.digits = true;
  assert.throws(() => writePuzzLink(m), /hybrid/);
});

test("Nurikabe's optional empty sea persists through a deleted last clue, impact and fresh reload", () => {
  const classic = standalone("nurikabe", 4);
  classic.field.clues[0] = 19;
  assert.equal(new Engine(classic).search(2).count, 0);
  assert.throws(() => writePuzzLink(classic), /empty sea/);
  const q = read("nurikabe/4/4/-10u");
  assert.equal(new Engine(q).search(2).count, 1);
  q.field.clues[0] = 0;
  const reopened = copy(q);
  assert.equal(new Engine(reopened).search(2).count, 0);
  assert.equal(compareIslands(reopened, 0, 2, true).at(-1).count, 1);
  assert.equal(compareIslands(classic, 0, 2, true).at(-1).count, 0);
  const large = standalone("nurikabe", 16);
  large.field.emptySea = true;
  large.field.clues[255] = 259;
  assert.ok(writePuzzLink(large).endsWith("+100"));
  assert.deepEqual(copy(large).field, large.field);
  assert.equal(new Engine(large).search(2).count, 1);
  q.field.emptySea = "yes";
  assert.throws(() => validate(q), /empty/);
});

test("Changing a contradictory Mine count restores the exact answer set, including a real zero", () => {
  const q = read("mines/4/4/8u");
  assert.equal(new Engine(q).search(2).count, 0);
  q.field.clues[0] = 4;
  const ok = copy(q);
  const expected = range(65536).filter((m) => !(m & 51));
  const found = new Engine(ok).search(65536, 65536);
  assert.deepEqual(
    found.samples.map((a) => a.reduce((v, c, i) => v | ((c === 1) << i), 0)).sort((x, y) => x - y),
    expected,
  );
  q.field.clues[0] = 0;
  assert.equal(new Engine(copy(q)).search(65537, 0).count, 65536);
});
