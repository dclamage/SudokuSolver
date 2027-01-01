import test from "node:test";
import assert from "node:assert/strict";
import { blank, ruleGroup, validate } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { fullRank, noRankTies } from "../dist/full-rank.js";
import { bit } from "../dist/rules.js";
import { scene } from "../dist/scene.js";
import { translate } from "./iss/translate.mjs";

function rays(n) {
  const list = [];
  for (let i = 0; i < n; i++) {
    const row = Array.from({ length: n }, (_, j) => n * i + j);
    const col = Array.from({ length: n }, (_, j) => n * j + i);
    list.push(row, row.toReversed(), col, col.toReversed());
  }
  return list;
}
const rank = (cells, value) => ({ kind: "fullRank", cells, value });
const ties = { kind: "noRankTies", cells: [] };
const lines = rays(4);
const p = blank(4);
const solutions = new Engine(p).search(300, 300).samples;
function literal(grid, lines) {
  const words = lines.map((r) => r.map((i) => grid[i].toString(17)).join(""));
  const sorted = words.slice().sort();
  return words.map((w) => (sorted.indexOf(w) === sorted.lastIndexOf(w) ? sorted.indexOf(w) + 1 : 0));
}
const expected = solutions.map((s) => literal(s, lines));

test("every 4×4 rank in all directions matches a direct sort including ties and reversals", () => {
  assert.equal(solutions.length, 288);
  for (const [j, ray] of lines.entries())
    for (let value = 1; value <= 16; value++) {
      const e = rank(ray, value);
      const result = new Engine(validate({ ...p, elements: [e] })).search(300, 300);
      assert.deepEqual(
        result.samples.map(String).sort(),
        solutions
          .filter((_, k) => expected[k][j] === value)
          .map(String)
          .sort(),
      );
    }
  const distinct = solutions.filter((_, k) => !expected[k].includes(0));
  assert.equal(distinct.length, 96);
  assert.deepEqual(
    new Engine(validate({ ...p, elements: [ties] })).search(300, 300).samples.map(String).sort(),
    distinct.map(String).sort(),
  );
});

test("a rank can be one branch of an editable group without forcing its first digit", () => {
  const either = ruleGroup("any", [rank(lines[0], 1), rank(lines[0], 16)]);
  const r = new Engine(validate({ ...p, elements: [either] })).search(300, 300);
  assert.deepEqual(
    r.samples.map(String).sort(),
    solutions
      .filter((_, k) => [1, 16].includes(expected[k][0]))
      .map(String)
      .sort(),
  );
  assert.deepEqual(new Set(r.samples.map((s) => s[0])), new Set([1, 4]));
  const artwork = scene(4, [rank(lines[0], 16)]);
  assert(artwork.overlays.some((o) => o.text === "#16" && o.center[1] < 0));
  for (const value of [0, 17, 1.5])
    assert.throws(() => validate({ ...p, elements: [rank(lines[0], value)] }));
  assert.throws(() => validate({ ...p, elements: [rank([0, 1], 1)] }));
});

test("without Latin houses, tied unclued sequences and uneven leading digits use the actual order", () => {
  let seed = 731;
  const random = () => 1 + ((seed = (seed * 16807) % 2147483647) % 4);
  const noHouses = { rows: false, columns: false, regions: false };
  const unique = noRankTies(4);
  for (let j = 0; j < 200; j++) {
    const grid = Array.from({ length: 16 }, random);
    const s = literal(grid, lines);
    const board = Uint16Array.from(grid, bit);
    assert.equal(unique.filter(board), !s.includes(0));
    const i = j % 16;
    for (let value = 1; value <= 16; value++) {
      assert.equal(fullRank(4, lines[i], value, false).filter(board), s[i] === value);
      if (value === s[i]) {
        const q = { ...p, houses: noHouses, givens: grid, elements: [rank(lines[i], value)] };
        assert.equal(new Engine(validate(q)).search().count, 1);
      }
    }
  }
});

test("ISS rank translation checks tie policy and rank bounds", () => {
  const geo = {
    numRows: 4,
    numCols: 4,
    numValues: 4,
    gridType: "Sudoku",
    valueOffset: 0,
    constructor: { boxRegions: () => [] },
    parseCellId: (x) => ({ cellIndex: x }),
  };
  const parsed = (ties) => ({
    getGeometry: () => geo,
    constraints: [
      { type: "FullRankTies", ties },
      { type: "FullRank", value: 12, getCells: () => lines[1] },
    ],
  });
  const q = translate(parsed("none"));
  assert.equal(q.elements[0].kind, "noRankTies");
  assert.deepEqual(q.elements[1].cells, [3, 2, 1, 0]);
  assert.equal(translate(parsed("only-unclued")).elements.length, 1);
  assert.throws(() => translate(parsed("any")), /tie policy/);
});
