import assert from "node:assert/strict";
import test from "node:test";
import { Engine } from "../dist/engine.js";
import { newFill } from "../dist/fillomino.js";
import { FillSearch } from "../dist/fill-search.js";
import { standalone } from "../dist/fields.js";
import { validate } from "../dist/model.js";
import { rulesText } from "../dist/scene.js";
import { compareRuns } from "../dist/stream-survey.js";
import { edgesOf } from "../dist/chaos.js";
import { playerExport, readPuzzLink, writePuzzLink } from "../dist/puzzlink.js";

const url = (payload) => "https://puzz.link/p?" + payload;
const read = (payload) => readPuzzLink(url(payload)).puzzle;
const copy = (q) => readPuzzLink(writePuzzLink(validate(JSON.parse(JSON.stringify(q))))).puzzle;
const yin = "yinyang/5/5/016612300",
  runs = "cts/5/5/03g21g.2g1h4h3h01g12g.h1h",
  fill = "fillomino/6/6/h4j53g2k5233k2g14j3h";

test("Circle, run and size examples are unique and preserve their editable clues", () => {
  for (const data of [yin, runs, fill]) {
    const q = read(data);
    assert.equal(q.puzzLinkSource, url(data));
    assert.equal(writePuzzLink(q), url(data));
    assert.deepEqual(copy(q), q);
    assert.equal((q.fill ? new FillSearch(q) : new Engine(q)).search(2).count, 1);
  }
});
test("Yin-Yang keeps white and black in player order and rejects incompatible color rules", () => {
  const q = read("yinyang/4/4/f00000");
  assert.deepEqual(q.field.clues.slice(0, 3), [2, 1, 0]);
  assert.equal(new Engine(q).search(100).count, 12);
  q.field.clues[15] = 1;
  assert.equal(writePuzzLink(q), url("yinyang/4/4/f0000i"));
  q.field.connected = 2;
  assert.match(playerExport(q).reason, /both colors/);
  q.field.connected = 3;
  q.field.noSquare = 1;
  assert.match(playerExport(q).reason, /both colors/);
});
test("Blank player margins are explicit zeros only for Nonograms", () => {
  const q = read("nonogram/6/6/12g1111h11112j12g11g21j11g3h");
  assert.deepEqual(q.field.runs, [
    "2 1",
    "1 1",
    "1 2",
    "0",
    "1 1",
    "3",
    "2 1",
    "1 1 1",
    "1",
    "1 1 1",
    "2 1",
    "0",
  ]);
  assert.deepEqual(copy(q).field, q.field);
  assert.equal(new Engine(q).search(2).count, 1);
  assert.doesNotMatch(rulesText(q), /Connect all|No 2×2/);
  const empty = read("nonogram/4/4/v");
  assert.ok(empty.field.runs.every((s) => s === "0"));
  assert.equal(writePuzzLink(empty), url("nonogram/4/4/v"));
  assert.ok(read("cts/4/4/v").field.runs.every((s) => s === ""));
  for (const symbol of ["0", "."]) assert.throws(() => read("nonogram/4/4/" + symbol + "u"), /positive/);
  q.field.runs[3] = "";
  assert.match(playerExport(q).reason, /Row 4.*undecided/);
  q.field.runs[3] = "?";
  assert.match(playerExport(q).reason, /Row 4.*wildcard/);
  q.field.runs[3] = "0";
  q.field.connected = 1;
  assert.match(playerExport(q).reason, /Cross the Streams/);
  q.field.connected = 0;
  q.field.clues[0] = 1;
  assert.match(playerExport(q).reason, /fixed shading/);
});
test("Run groups count from the board outward, preserving printed order and both wildcard kinds", () => {
  const q = read(runs);
  assert.deepEqual(q.field.runs, ["3", "1 *", "2 1", "?", "1", "3 *", "1 2", "2 ?", "1", "4"]);
  assert.equal(q.field.allowEmpty, true);
  assert.match(rulesText(q), /all light/);
  q.field.runs[3] = "0";
  assert.match(playerExport(q).reason, /Row 4.*zero/);
  q.field.runs[3] = "1";
  q.field.runs[6] = "* 1 * 1 *";
  assert.match(playerExport(q).reason, /Column 2.*3 spaces/);
  q.field.runs[6] = "?";
  q.field.clues[0] = 2;
  assert.match(playerExport(q).reason, /fixed shading/);
  q.field.clues[0] = 0;
  assert.deepEqual(copy(q).field.runs, q.field.runs);
});
test("An all-light grid changes only the empty case, including after removing the last required run", () => {
  const q = read("cts/4/4/v");
  const old = standalone("streams", 4);
  assert.equal(new Engine(old).search(5000).count, 3755);
  assert.match(rulesText(old), /at least one/);
  assert.match(playerExport(old).reason, /Allow all light/);
  assert.equal(new Engine(q).search(5000).count, 3756);
  for (const s of ["", "*", "* *", "?", "* ?", "? *", "1 2", "2 1"]) {
    q.field.runs[0] = old.field.runs[0] = s;
    const now = new Engine(copy(q)).search(5000).count;
    const was = new Engine(old).search(5000).count;
    assert.equal(now - was, /[?12]/.test(s) ? 0 : 1, s);
  }
  const comparison = compareRuns(q, 0, 10000, true);
  assert.equal(comparison.choices.find((c) => c.clue === "").count, 3756);
  assert.equal(comparison.choices.find((c) => c.clue === "?").count, 2670);
  q.field.allowEmpty = 1;
  assert.throws(() => validate(q), /all-light/);
});
test("Fillomino supports all region sizes and open walls, including isolated segments", () => {
  for (let n = 4; n <= 16; n++) {
    const q = newFill(n);
    q.givens[n * n - 1] = n * n;
    assert.equal(copy(q).givens.at(-1), n * n);
    q.givens.fill(0);
    q.fill.borders = edgesOf(n).filter((_, i) => i % 7 === 0);
    assert.deepEqual(copy(q).fill.borders, q.fill.borders);
  }
  const q = newFill(4);
  q.givens[1] = 16;
  assert.equal(new FillSearch(copy(q)).search(1).count, 1);
  q.fill.borders = [[0, 1]];
  assert.equal(writePuzzLink(q), url("fillomino/4/4/g-10tg00000"));
  assert.equal(new FillSearch(copy(q)).search(1).count, 0);
  q.fill.joins = [[0, 4]];
  assert.match(playerExport(q).reason, /joins/);
  assert.match(playerExport(newFill(5, 4)).reason, /largest/);
});
test("Invalid and lossy player links report a reason before opening", () => {
  for (const [data, reason] of [
    ["cts/4/4/g1t", /Align/],
    ["cts/4/4/22t", /Column 1/],
    ["cts/4/4/v0", /Extra/],
    ["cts/4/4/+", /run/],
    ["yinyang/4/4/000001", /past/],
    ["yinyang/4/4/0", /grid size/],
    ["fillomino/4/4/.u", /r1c1/],
    ["fillomino/4/4/0u", /r1c1/],
    ["fillomino/4/4/-11u", /1 to 16/],
    ["fillomino/4/4/v0", /borders/],
    ["fillomino/4/4/v0000001", /Extra/],
  ])
    assert.throws(() => read(data), reason, data);
  for (const id of ["fillomino", "cts", "yinyang"]) {
    assert.throws(() => read(id + "/b/4/4/v"), /option/);
    assert.throws(() => read(id + "/4/3/v"), /square/);
  }
});
