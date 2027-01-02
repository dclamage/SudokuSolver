import assert from "node:assert/strict";
import test from "node:test";
import { blank, validate } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { editEdge } from "../dist/edge-analysis.js";
import { withUndecided } from "../dist/undecided.js";
import { playerExport, readPuzzLink, writePuzzLink } from "../dist/puzzlink.js";
import { readCircles, writeCircles } from "../dist/puzzlink-codec.js";

const url = (payload) => "https://puzz.link/p?" + payload;
const parse = (payload) => readPuzzLink(url(payload));
const read = (payload) => parse(payload).puzzle;
const reload = (q) => readPuzzLink(writePuzzLink(validate(structuredClone(q)))).puzzle;
const kp = "kropki/4/4/aa7fioco",
  mi = "minarism/4/4/hhhq21pgi",
  sky = "skyscrapers/4/4/k13h4j3g";
test("Latin imports have two sets of houses, preserve raw public clues and solve uniquely", () => {
  for (const [data, clues, answer] of [
    [kp, 15, "4312213414233241"],
    [mi, 6, "4321241312343142"],
    [sky, 4, "2143123443123421"],
  ]) {
    const { puzzle: q, clues: count } = parse(data);
    assert.equal(count, clues);
    assert.equal(writePuzzLink(q), url(data));
    assert.deepEqual(reload(q), q);
    assert.deepEqual(q.houses, { rows: true, columns: true, regions: false });
    assert.equal(new Set(q.regions).size, 1);
    const result = new Engine(q).search(2);
    assert.equal(result.count, 1);
    assert.equal(result.solution.join(""), answer);
  }
});
test("Both dot colors keep 1–2 and settling a blank reinstates both negative rules", () => {
  const q = read(kp);
  const black = editEdge(q, "dot", [3, 2], 2),
    empty = editEdge(black, "dot", [3, 2], 0);
  assert.equal(writePuzzLink(black), url("kropki/4/4/ba7fioco"));
  assert.deepEqual(new Engine(q).search(2).solution, new Engine(reload(black)).search(2).solution);
  assert.equal(new Engine(reload(empty)).search(1).count, 0);
  const pending = withUndecided(empty, "dot", [[2, 3]]);
  assert.equal(new Engine(pending).search(1).count, 1);
  assert.match(playerExport(pending).reason, /unfinished/);
  black.eitherDotColor = false;
  assert.equal(new Engine(black).search(1).count, 0);
  assert.match(playerExport(black).reason, /1–2/);
  q.elements.splice(1, 1);
  assert.match(playerExport(q).reason, /both negative/);
  q.elements[0].numbers = [2, 3];
  assert.match(playerExport(q).reason, /ratio of 2/);
});
test("A Minarism inequality keeps its pointed end and shares edge addresses with differences", () => {
  const q = read(mi);
  assert.deepEqual(
    q.elements.map((e) => e.cells),
    [
      [1, 0],
      [2, 1],
      [3, 2],
      [0, 4],
      [1, 5],
      [10, 14],
    ],
  );
  q.elements[0].cells.reverse();
  q.elements.at(-1).cells.reverse();
  q.elements.reverse();
  assert.equal(writePuzzLink(q), url("minarism/4/4/ghhq21phi"));
  q.elements.push({ kind: "difference", cells: [1, 0], value: 1 });
  assert.match(playerExport(q).reason, /one clue/);
  q.elements = [];
  assert.equal(writePuzzLink(q), url("minarism/4/4/zn"));
  assert.equal(new Engine(reload(q)).search(577).count, 576);
});
test("Views face inwards from all four sides and carry optional givens separately", () => {
  const q = read("skyscrapers/4/4/1i2i3i4i1u");
  assert.deepEqual(
    q.elements.map((e) => e.cells),
    [
      [0, 4, 8, 12],
      [12, 8, 4, 0],
      [0, 1, 2, 3],
      [3, 2, 1, 0],
    ],
  );
  assert.equal(q.givens[0], 1);
  q.givens.fill(0);
  q.givens[15] = 4;
  q.elements.reverse();
  assert.equal(writePuzzLink(q), url("skyscrapers/4/4/1i2i3i4iu4"));
  assert.deepEqual(reload(q).givens, q.givens);
  q.elements.push(q.elements[0]);
  assert.match(playerExport(q).reason, /one outside/);
  for (const alias of ["skyscraper", "building"])
    assert.deepEqual(read(sky.replace("skyscrapers", alias)), read(sky));
});
test("Latin drafts export on rule compatibility, without depending on a player example", () => {
  const q = blank(16);
  q.houses = { rows: true, columns: true, regions: false };
  q.regions.fill(0);
  q.elements.push({ kind: "sky", cells: Array.from({ length: 16 }, (_, i) => 15 - i), value: 16 });
  q.givens[0] = 16;
  assert.deepEqual(reload(q).elements, q.elements);
  assert.deepEqual(reload(q).givens, q.givens);
  q.elements[0].value = 17;
  assert.match(playerExport(q).reason, /height count/);
  q.elements = [{ kind: "less", cells: [1, 0] }];
  assert.match(playerExport(q).reason, /given digits/);
  q.givens[0] = 0;
  q.elements[0].color = "#ff0000";
  assert.match(playerExport(q).reason, /styling/);
  delete q.elements[0].color;
  q.elements.push({ kind: "thermo", cells: [3, 4] });
  assert.match(playerExport(q).reason, /constraints/);
});
test("Circle groups share three places per symbol and reject invalid values or nonempty padding", () => {
  for (let i = 0; i < 27; i++) {
    const s = i.toString(27);
    assert.equal(writeCircles(readCircles(s, 3, "test")), s);
  }
  for (const n of [0, Infinity, 4097]) assert.throws(() => readCircles("", n, "test"));
  assert.throws(() => readCircles("1", 2, "test"), /past/);
  assert.throws(() => writeCircles([0, 1, 3]));
});
test("Incomplete, out of range and unsupported Latin clues are rejected before opening", () => {
  for (const [data, reason] of [
    [kp + "0", /grid size/],
    [kp.replace("4/4", "4/5"), /square/],
    [kp.replace("4/4", "a/4/4"), /option/],
    [mi + ".", /Extra/],
    [mi.slice(0, -1), /ends/],
    [mi.replace("hhh", ".hh"), /difference/],
    [mi.replace("21", "01"), /difference/],
    [mi.replace("21", "41"), /difference/],
    ["minarism/4/4/zz", /past/],
    ["minarism/4/4/-0", /inequality/],
    [sky.replace("13", "53"), /height count/],
    [sky.replace("13", ".3"), /numbered/],
    [sky + "g", /ends/],
    [sky + "vv", /Extra/],
    [sky + "u0", /given height/],
  ])
    assert.throws(() => parse(data), reason, data);
});
