import test from "node:test";
import assert from "node:assert/strict";
import { sameValues } from "../dist/multiset.js";
import { Engine } from "../dist/engine.js";
import { blank, ruleFor, ruleGroup, validate, range } from "../dist/model.js";
import { newField } from "../dist/fields.js";
import { bit, compileElement } from "../dist/rules.js";
import { testLinked, bindInputs, sameValueRule, valueCheck } from "../dist/linked.js";
import { linkedClue } from "../dist/link-presets.js";
import { scene, scl } from "../dist/scene.js";

const clue = (paths) =>
  linkedClue(
    "Same values",
    sameValueRule,
    paths,
    valueCheck(paths.length),
    "",
    paths.map(() => "none"),
  );
const key = (values) => values.toSorted().join(",");
const agrees = (paths, b) => {
  const first = key(paths[0].map((i) => b[i]));
  return paths.every((path) => key(path.map((i) => b[i])) === first);
};

test("a pair matches exactly the supported occurrences in small domains", () => {
  let seed = 1293348;
  const next = () => (seed = Math.imul(seed, 1664525) + 1013904223) >>> 0;
  for (const k of [1, 2, 3, 4]) {
    const paths = [range(k), range(k).map((i) => i + k)];
    const rule = sameValues(paths);
    const board = new Uint16Array(2 * k),
      kept = board.slice(),
      assignment = board.slice();
    function visit(i) {
      if (i === board.length) {
        if (agrees(paths, assignment)) for (let j = 0; j < i; j++) kept[j] |= assignment[j];
        return;
      }
      for (let d = 1; d <= 4; d++)
        if (board[i] & bit(d)) {
          assignment[i] = bit(d);
          visit(i + 1);
        }
    }
    for (let j = 0; j < 160; j++) {
      for (let i = 0; i < board.length; i++) board[i] = 1 + (next() % 15);
      kept.fill(0);
      visit(0);
      assert.equal(rule.filter(board), !!kept[0]);
      if (kept[0]) assert.deepEqual(board, kept);
    }
  }
});

test("overlaps, repeated visits and three groups agree with complete grids, also in a choice", () => {
  const p = blank(4);
  const grids = new Engine(p).search(300, 300).samples;
  for (const paths of [
    [
      [0, 1, 4],
      [1, 0, 10],
    ],
    [
      [0, 0, 11],
      [4, 11, 4],
    ],
    [
      [0, 1, 2],
      [6, 7, 4],
      [9, 10, 11],
    ],
    [
      [0, 1],
      [1, 0],
    ],
    [
      [0, 1, 6, 9],
      [1, 4, 11, 14],
    ],
  ]) {
    const e = clue(paths),
      alternative = { kind: "even", cells: [2] };
    for (const useChoice of [true, false]) {
      const part = useChoice ? ruleGroup("any", [e, alternative]) : e;
      const q = validate({ ...p, elements: [part] });
      const results = new Engine(q).search(300, 300).samples;
      assert.deepEqual(
        results.map((a) => a.join("")).sort(),
        grids
          .filter((a) => agrees(paths, a) || (useChoice && a[2] % 2 === 0))
          .map((a) => a.join(""))
          .sort(),
      );
    }
  }
});
test("large inputs retain multiplicity and honor capacity at the 16-position boundary", () => {
  for (const k of [15, 16, 17, 32, 128, 256]) {
    const paths = [range(k), range(k).map((i) => k + i)];
    const rule = sameValues(paths);
    const b = Uint16Array.from(range(k * 2), (i) => bit(((i % k) % 16) + 1));
    assert(rule.filter(b.slice()));
    const other = b.slice();
    other[k + 2] = bit(1);
    assert.equal(rule.filter(other), false);
    b[k + 2] |= bit(16);
    assert(rule.filter(b));
    assert.equal(b[k + 2], bit(3));
    const y = new Uint16Array(2 * k).fill(bit(2));
    y[0] = bit(1);
    y[k] = y[k + 1] = bit(1) | bit(2);
    assert(rule.filter(y));
    assert.equal(y[k], 3);
  }
});
test("the linked editor validates group sizes, letter names, partial fills and unequal repeat counts", () => {
  const p = blank(4),
    e = clue([
      [0, 4, 9],
      [1, 5, 10],
      [2, 6, 11],
    ]);
  for (const s of ["132 321 231", "121 211 112", "12. 211 .12"]) assert(testLinked(p, e, s).valid);
  for (const s of ["121 112 122", "112 121 111", "1.1 112 22."])
    assert.equal(testLinked(p, e, s).valid, false);
  for (const invalid of ["sameValues(A,B,D)", "sameValues(A)", "sameValues(A,A)", "sameValues(A,B) == 1"]) {
    e.linked.checks = invalid;
    assert.throws(() => validate({ ...p, elements: [e] }));
  }
  e.linked.checks = valueCheck(3);
  bindInputs(e, [[0, 1], [3], [2, 3]]);
  assert.throws(() => testLinked(p, e, "12 1 21"), /B has 1 .*Match A with 2/);
});

test("existing clues supply just their cells, and references follow moves and deletions", () => {
  const p = blank(9);
  const a = { kind: "palindrome", cells: [0, 9, 19] },
    b = { kind: "zipper", cells: [44, 52, 60] };
  const e = clue([a.cells, b.cells]);
  p.elements = [a, b, e];
  const art = scl(validate(p));
  assert.deepEqual(art.lines, scene(p.n, [a, b]).lines);
  assert.match(art.metadata.rules, /Palindrome at r1c1/);
  p.elements.splice(0, 1);
  assert.match(ruleFor(e, p), /r1c1, r2c1, r3c2/);
  bindInputs(e, [[1, 2, 3], b.cells]);
  assert.match(ruleFor(e, p), /r1c2, r1c3, r1c4/);
  e.description = "The zipper copies the marked cells.";
  assert.equal(ruleFor(e, p), e.description);
  e.linked.inputs[0].shape = "cage";
  bindInputs(e, [[], b.cells]);
  assert.equal(scene(p.n, [e]).cages.length, 0);
});

test("house exclusions affect only digit bindings on active houses during grid solving", () => {
  const p = blank(4);
  const e = clue([
    [0, 1],
    [4, 5],
  ]);
  const rule = () => compileElement(p, e, true)[0];
  const fresh = () => new Uint16Array(16).fill(15);
  assert(testLinked(p, e, "12 12").valid);
  assert.equal(rule().filter(fresh()), false);
  p.houses = { rows: true, columns: true, regions: false };
  const b = fresh();
  b[0] = bit(1);
  assert(rule().filter(b));
  assert.equal(b[5], bit(1));
  p.houses.columns = false;
  const free = fresh();
  free[0] = bit(1);
  assert(rule().filter(free));
  assert.equal(free[5], 15);
  p.houses.columns = p.houses.regions = true;
  p.field = newField(p.n, "yin");
  for (const input of e.linked.inputs) input.read = "field";
  const binary = new Uint16Array(16).fill(bit(1));
  assert(rule().filter(binary));
  binary[4] = bit(2);
  assert(!rule().filter(binary));
});
