import assert from "node:assert/strict";
import test from "node:test";
import { removeAlternating } from "./iss/removal.mjs";
import { Engine } from "../dist/engine.js";
import { shadeArea } from "../dist/shading.js";
import { translate, translateForSearch, Unsupported } from "./iss/translate.mjs";

function shape(width, height, n, constraints = [], gridType = "Raw", offset = 0) {
  const base = width * height;
  const declared = constraints.filter((c) => c.type === "Var" || c.type === "YinYang");
  let size = base;
  const vars = declared.map((c) => {
    const prefix = c.prefix ?? "YY",
      length = c.length ?? base;
    return { prefix, cells: Array.from({ length }, () => size++) };
  });
  const g = {
    numRows: height,
    numCols: width,
    numValues: n,
    valueOffset: offset,
    gridType,
    constructor: { boxRegions: () => [] },
    parseCellId: (cell) => ({ cellIndex: Number(cell) }),
    addVarCellsForConstraints() {},
    varCellGroups: () => vars,
    varCellsForGroup: (p) => vars.find((v) => v.prefix === p)?.cells,
    totalCells: () => size,
  };
  return { getGeometry: () => g, constraints };
}
function answers(doc, limit = 500) {
  const e = new Engine(translateForSearch(doc));
  const { samples, capped } = e.search(limit, limit);
  assert(!capped);
  const offset = doc.getGeometry().valueOffset;
  return samples.map((a) => a.map((v) => v + offset).join("")).sort();
}
const given = (cell, ...values) => ({ type: "Given", cell, values });
const sum = (cells, sum, coeffs) => ({ type: "Sum", cells, sum, coeffs });
const pair = (type, i, j) => ({ type, adjacentPairs: () => [[i, j]] });

test("raw rectangles have no implicit houses, even when the alphabet matches one side", () => {
  const raw = shape(3, 2, 2);
  assert.throws(() => translate(raw), Unsupported);
  assert.equal(answers(raw).length, 64);
  const latin = shape(3, 2, 3, [], "Sudoku");
  assert.equal(answers(latin).length, 12);
  assert.throws(() => translateForSearch(shape(2, 2, 2, [], "Other")), Unsupported);
  assert.throws(() => translateForSearch(shape(2, 2, 2, [{ type: "Unknown" }])), Unsupported);
  assert.throws(() => translateForSearch(shape(2, 2, 2, [given(4, 1)])), Unsupported);
  assert.throws(() => translateForSearch(shape(2, 2, 2, [given(1, 1.5)])), Unsupported);
});

test("zero is a digit in sums, ratios, arrows, cages and repeated signed equations", () => {
  const check = (rule, f) => {
    const doc = shape(3, 1, 4, [rule], "Raw", -1);
    const expected = [];
    for (let a = 0; a < 4; a++)
      for (let b = 0; b < 4; b++) for (let c = 0; c < 4; c++) if (f(a, b, c)) expected.push("" + a + b + c);
    assert.deepEqual(answers(doc), expected);
  };
  check(sum([0, 1, 2], 2), (a, b, c) => a + b + c === 2);
  check(sum([0, 1, 0, 2], 1, [2, -1, 2, -2]), (a, b, c) => 4 * a - b - 2 * c === 1);
  check({ type: "Arrow", cells: [0, 1, 2] }, (a, b, c) => a === b + c);
  check(
    { type: "Cage", cells: [0, 1, 2], sum: 3 },
    (a, b, c) => a + b + c === 3 && new Set([a, b, c]).size === 3,
  );
  check(pair("BlackDot", 0, 1), (a, b) => a === 2 * b || b === 2 * a);
  check({ type: "EqualSum", segments: [[0, 1], [2]] }, (a, b, c) => a + b === c);
  check({ type: "CountDistinct", cells: [0, 1, 2] }, (a, b, c) => a === new Set([b, c]).size);
  check({ type: "ValueIndexing", cells: [0, 1, 1, 2] }, (a, b, c) =>
    b === 1 ? a === b : b === 2 && a === c,
  );
  check({ type: "CountingCircles", cells: [0, 1, 2] }, (a, b, c) =>
    [a, b, c].every((k) => [a, b, c].filter((v) => v === k).length === k),
  );
});

test("negatives respect marks in either direction, either color, and never wrap rows", () => {
  const rules = [
    { type: "StrictKropki" },
    pair("BlackDot", 1, 0),
    given(0, 1),
    given(1, 2),
    given(2, 1),
    given(3, 0),
  ];
  assert.deepEqual(answers(shape(2, 2, 3, rules, "Raw", -1)), []);
  rules[4] = given(2, 3);
  rules[5] = given(3, 0);
  assert.deepEqual(answers(shape(2, 2, 4, rules, "Raw", -1)), ["1230"]);
  rules[1] = pair("WhiteDot", 0, 1);
  assert.deepEqual(answers(shape(2, 2, 4, rules, "Raw", -1)), ["1230"]);
  assert.deepEqual(
    answers(
      shape(
        2,
        2,
        4,
        rules.filter((_, i) => i !== 1),
        "Raw",
        -1,
      ),
    ),
    [],
  );
  const xv = [given(0, 0), given(1, 5), { type: "StrictXV" }];
  assert.deepEqual(answers(shape(2, 1, 6, xv, "Raw", -1)), []);
  assert.deepEqual(answers(shape(2, 1, 6, [...xv, pair("V", 1, 0)], "Raw", -1)), ["05"]);
});

test("an answer stream is exact, borrows a buffer and can distinguish the board from named slots", () => {
  const doc = shape(2, 1, 2, [given(0, 0), { type: "Var", prefix: "A", length: 2 }, given(2, 1)], "Raw", -1);
  const p = translateForSearch(doc);
  assert.equal(p.gridLength, 2);
  assert.deepEqual([...p.domains], [1, 3, 2, 3]);
  const e = new Engine(p);
  const values = [];
  let first;
  assert.deepEqual(
    e.visitAnswers(4, (v) => {
      first ??= v;
      assert.equal(first, v);
      values.push(v.join(""));
    }),
    { count: 4, capped: false },
  );
  assert.deepEqual(values.sort(), ["1121", "1122", "1221", "1222"]);
  const projected = new Engine(p, undefined, ["grid"]);
  assert.deepEqual(
    projected.visitAnswers(2, () => {}),
    { count: 2, capped: false },
  );
  assert.deepEqual(
    projected.visitAnswers(0, () => assert.fail()),
    { count: 0, capped: true },
  );
  let calls = 0;
  assert.deepEqual(
    e.visitAnswers(3, () => calls++),
    { count: 3, capped: true },
  );
  assert.equal(calls, 3);
  assert.throws(() => e.visitAnswers(-1, () => {}));
  assert.equal(e.search(10).count, 4);
});

test("shading tables preserve all legal completions of every partial square", () => {
  const cells = [0, 1, 2, 3];
  for (let noSquare = 0; noSquare < 4; noSquare++)
    for (let connected = 0; connected < 4; connected++) {
      const rule = shadeArea(2, cells, { clues: [], connected, noSquare });
      for (let code = 0; code < 81; code++) {
        const board = Uint16Array.from(cells, (i) => 1 + (Math.floor(code / 3 ** i) % 3));
        const expected = new Uint16Array(4);
        for (let set = 0; set < 16; set++) {
          const colors = cells.map((i) => 1 + ((set >> i) & 1));
          if (colors.some((color, i) => !(board[i] & color))) continue;
          if (connected && (set === 6 || set === 9)) continue;
          if (!set && ((noSquare & 1) || (connected & 2))) continue;
          if (set === 15 && ((noSquare & 2) || (connected & 1))) continue;
          for (const i of cells) expected[i] |= colors[i];
        }
        const ok = rule.filter(board);
        if (expected[0]) {
          assert.ok(ok);
          for (const i of cells) assert.equal(board[i] & expected[i], expected[i]);
        }
        // With both colors connected and both monochrome squares banned,
        // the entire two-by-two relation fits in the face table.
        if (connected === 3 && noSquare === 3) {
          assert.equal(ok, !!expected[0]);
          if (ok) assert.deepEqual(board, expected);
        }
      }
    }
});

test("rectangular shading uses only the indicated layer, with no horizontal wrapping", () => {
  function legal(bits, w) {
    for (const v of [1, 2]) {
      const start = bits.indexOf(v);
      if (start < 0) return false;
      const seen = new Set([start]);
      for (const i of seen)
        for (let j = 0; j < bits.length; j++)
          if (
            bits[j] === v &&
            Math.abs((j % w) - (i % w)) + Math.abs(Math.floor(j / w) - Math.floor(i / w)) === 1
          )
            seen.add(j);
      if (bits.filter((d) => d === v).length !== seen.size) return false;
      for (let i = 0; i + w + 1 < bits.length; i++)
        if (i % w < w - 1 && [i, i + 1, i + w, i + w + 1].every((j) => bits[j] === v)) return false;
    }
    return true;
  }
  for (const [w, h] of [
    [1, 5],
    [2, 3],
    [3, 2],
    [4, 3],
  ]) {
    const length = w * h;
    const cells = Array.from({ length }, (_, i) => 2 * i + 1);
    const filter = shadeArea(w, cells, { clues: [], connected: 3, noSquare: 3 }).filter;
    let count = 0;
    for (let m = 0; m < 1 << length; m++) {
      const bits = cells.map((_, j) => ((m >> j) & 1) + 1);
      const board = new Uint16Array(2 * length).fill(15);
      cells.forEach((id, i) => (board[id] = bits[i]));
      const ok = legal(bits, w);
      assert.equal(filter(board), ok, w + "x" + h + " " + m);
      assert(board.every((v, j) => j % 2 || v === 15));
      if (ok) count++;
    }
    const q = shape(w, h, 2, [], "YinYang", -1);
    assert.equal(new Engine(translateForSearch(q)).search(5000).count, count);
  }
  const layer = translateForSearch(shape(2, 2, 3, [{ type: "YinYang" }, given(0, 3)]));
  assert.equal(new Engine(layer, undefined, ["YY"]).search(100).count, 12);
  assert.equal(new Engine(layer).search(500).count, 324);
});

test("alternating edits preserve implicit layers and do not shift clue parity", () => {
  const types = [
    "Shape", "YinYang", "Given", "RegionSameValues", "Doppelganger", "NFA", "ChaosConstruction", "Arrow",
  ];
  const { removed, retained } = removeAlternating(types.map((type) => ({ type })));
  assert.deepEqual(
    removed.map((c) => c.type),
    ["Given", "Arrow"],
  );
  assert.deepEqual(
    retained.map((c) => c.type),
    ["Shape", "YinYang", "RegionSameValues", "Doppelganger", "NFA", "ChaosConstruction"],
  );
});

test("outside rays, indexing and shared houses read the physical dimensions", () => {
  const getCells = () => [0, 1, 2];
  const sky = shape(3, 1, 4, [{ type: "Skyscraper", getCells, value: 3 }], "Sudoku");
  assert.deepEqual(answers(sky), ["123", "124", "134", "234"]);
  for (const type of ["Raw", "Sudoku"]) {
    const hidden = shape(3, 1, 4, [{ type: "HiddenSkyscraper", getCells, value: 0 }], type, -1);
    const all = answers(shape(3, 1, 4, [], type, -1));
    assert.deepEqual(answers(hidden), all.filter((s) =>
      s[1] === "0" || (s[1] > s[0] && s[2] === "0")
    ));
  }
  const xsum = shape(3, 1, 4, [{ type: "XSum", getCells, value: 2 }], "Raw", -1);
  assert.deepEqual(answers(xsum), ["200", "201", "202", "203"]);
  const index = shape(3, 1, 4, [{ type: "Indexing", indexType: "C", cells: [0] }], "Sudoku", -1);
  const all = answers(shape(3, 1, 4, [], "Sudoku", -1));
  assert.deepEqual(
    answers(index),
    all.filter((a) => a[0] !== "0" && a[+a[0] - 1] === "1"),
  );
  const shared = shape(3, 2, 4, [{ type: "RegionSameValues" }], "Sudoku");
  assert.equal(answers(shared).length, 48);
  const region = shape(
    3,
    1,
    4,
    [
      { type: "RegionSumLine", cells: [0, 1, 2] },
      { type: "Jigsaw", cells: [0, 1] },
      { type: "Jigsaw", cells: [2] },
    ],
    "Sudoku",
    -1,
  );
  assert.deepEqual(answers(region), ["123", "213"]);
});

test("a zero-based Rellik cage forbids subsets of displayed digits", () => {
  const board = (sum) => shape(3, 1, 4, [{ type: "RellikCage", cells: [0, 1, 2], sum }], "Raw", -1);
  assert.deepEqual(answers(board(0)), ["123", "132", "213", "231", "312", "321"]);
  assert.deepEqual(answers(board(5)), answers(board(8)).filter((v) => !v.includes("2") || !v.includes("3")));
});
