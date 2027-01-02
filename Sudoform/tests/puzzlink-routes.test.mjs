import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { validate } from "../dist/model.js";
import { routeLabel, routeDescription, edgeOffset } from "../dist/route.js";
import { simpleLoop, loopCounts } from "../dist/simple-loop.js";
import { writeNumbers, absent } from "../dist/puzzlink-codec.js";
import { readPuzzLink, writePuzzLink } from "../dist/puzzlink.js";

const url = (data) => "https://puzz.link/p?" + data;
const read = (data) => readPuzzLink(url(data)).puzzle;
const copy = (q) => readPuzzLink(writePuzzLink(validate(JSON.parse(JSON.stringify(q))))).puzzle;
const loop = "simpleloop/5/5/sg020",
  number = "numlin/5/5/1j2h3m1h2j3",
  letters = "arukone/4/4/12l3123j";
test("Block and endpoint examples have one edge set, retaining original labels and coverage", () => {
  for (const data of [loop, number, letters]) {
    const q = read(data);
    assert.equal(q.puzzLinkSource, url(data));
    assert.equal(writePuzzLink(q), url(data));
    assert.deepEqual(copy(q), q);
    assert.equal(new Engine(q).search(2).count, 1);
  }
  const q = read(letters);
  q.route.cover = "some";
  assert.equal(writePuzzLink(q), url("arukone/e/4/4/12l3123j"));
  assert.equal(new Engine(copy(q)).search(10).count, 2);
  assert.equal(q.puzzLinkSource, url(letters));
  q.route.numbered = true;
  assert.equal(writePuzzLink(q), url("numlin/4/4/12l3123j"));
  assert.match(routeDescription(q.route), /matching numbers/);
  q.route.cover = "all";
  assert.throws(() => writePuzzLink(q), /Partial/);
});
test("Simple Loop blocks are row-major with zero padding and an empty map is optional", () => {
  for (const n of [4, 5, 6, 9, 16]) {
    const p = read(`simpleloop/${n}/${n}//`);
    assert.ok(simpleLoop(p));
    assert.deepEqual(copy(p), p);
    if (n === 4) assert.equal(loopCounts(p, 10, "count").count, 6);
    for (let i = 0; i < n * n; i++) {
      p.route.cells[i] = 2;
      assert.deepEqual(copy(p).route.cells, p.route.cells);
      p.route.cells[i] = 0;
    }
  }
  assert.equal(writePuzzLink(read("simpleloop/4/4/0000")), url("simpleloop/4/4//"));
  assert.throws(() => read("simpleloop/4/4/vvvg"), /unblocked/);
  assert.throws(() => read("simpleloop/4/4/0001"), /beyond/);
  assert.throws(() => read("simpleloop/4/4/00"), /invalid/);
});
test("Lowercase and three-digit labels keep their identity, including endpoints 32 apart", () => {
  const q = read(letters);
  const engine = new Engine(q);
  for (const [a, b, c, numbered] of [
    [1, 33, 52, false],
    [26, 27, 52, false],
    [999, 967, 1, true],
  ]) {
    const p = structuredClone(q);
    p.route.marks = p.route.marks.map((v) => [0, a, b, c][v]);
    if (numbered) {
      p.route.numbered = true;
      p.route.cover = "some";
    }
    const r = copy(p);
    assert.deepEqual(r.route, p.route);
    const tc = new Engine(r).trueCandidates(5);
    const reference = numbered ? new Engine(read("arukone/e/4/4/12l3123j")) : engine;
    assert.deepEqual(tc.frequency, reference.trueCandidates(5).frequency);
    assert.equal(routeLabel(r.route, c), numbered ? "1" : "z");
  }
  assert.equal(routeLabel(q.route, 26), "Z");
  assert.equal(routeLabel(q.route, 27), "a");
});
test("More than 32 simultaneous pairs cover the grid without collisions", () => {
  const marks = Array.from({ length: 100 }, (_, i) => (i >> 1) + 1);
  const q = read("arukone/10/10/" + writeNumbers(marks));
  assert.equal(edgeOffset(q), 100);
  assert.deepEqual(copy(q), q);
  assert.equal(new Engine(q).search(2).count, 1);
  const r = q.route;
  [r.marks[65], r.marks[1]] = [r.marks[1], r.marks[65]];
  assert.equal(new Engine(copy(q)).search(2).count, 0);
});
test("Route links reject unmatched labels and extra public rules", () => {
  for (const data of [
    "numlin/4/4/1u",
    "numlin/4/4/111s",
    "numlin/4/4/..t",
    "numlin/4/4/00t",
    "arukone/4/4/-35-35t",
    "arukone/x/4/4/11t",
    "arukone/4/4/11tx",
    "numlin/4/4/v",
    "numlin/4/5/11x",
    "numlin/4/4/" + writeNumbers([1000, 1000, ...Array(14).fill(absent)]),
  ])
    assert.throws(() => read(data), undefined, data);
  for (const data of [letters, number, loop]) {
    for (const patch of [
      { diagonal: true },
      { induced: true },
      { walls: [[0, 1]] },
      { links: [[0, 1]] },
      { blocked: [[0, 1]] },
    ]) {
      const q = read(data);
      Object.assign(q.route, patch);
      assert.throws(() => writePuzzLink(q));
    }
    const q = read(data);
    q.route.cells[6] = 1;
    assert.throws(() => writePuzzLink(q));
  }
  const q = read(letters);
  q.route.marks[0] = 0;
  assert.throws(() => validate(q), /pair A/);
  q.route.numbered = true;
  assert.throws(() => validate(q), /pair 1/);
});
