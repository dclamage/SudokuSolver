import test from "node:test";
import assert from "node:assert/strict";
import { blank, ruleGroup } from "../dist/model.js";
import { compileElement, bit } from "../dist/rules.js";
import { Engine } from "../dist/engine.js";
import { namedDigits } from "../dist/named-digits.js";

const equal = (a, b) => ({ kind: "segmentSum", cells: a.concat(b), cuts: [a.length] });
const gap = (a, b, k) => ruleGroup("any", [equal(a, [...b, k]), equal([...a, k], b)]);
const side = [{ id: "difference", role: "answer", length: 1 }];

test("each orientation of an unknown difference respects unconditional exclusions", () => {
  const p = blank(6);
  p.houses = { rows: false, columns: false, regions: false };
  // The first group totals 21. The second has four different digits,
  // so its upper bound is 18. A difference below three is impossible.
  const a = [0, 1, 2, 3, 4, 5],
    b = [6, 7, 8, 9];
  p.elements = [{ kind: "unique", cells: a }, { kind: "unique", cells: b }, gap(a, b, 36)];
  const engine = new Engine(namedDigits(p, side));
  const board = engine.root.slice();
  assert(engine.propagate(board));
  assert.equal(board[36], bit(3) | bit(4) | bit(5) | bit(6));
  board[36] = bit(3);
  assert(engine.propagate(board));
  for (const i of b) assert.equal(board[i], bit(3) | bit(4) | bit(5) | bit(6));
  p.elements.splice(1, 1);
  p.elements.push({ kind: "values", cells: [36], numbers: [1] });
  const repeated = new Engine(namedDigits(p, side));
  assert(repeated.propagate(repeated.root.slice()));
  assert.equal(repeated.search(1).count, 1);
});

test("shared cage offsets keep joint answers, visible answers and capped frequencies", () => {
  const all = new Engine(blank(4)).search(300, 300).samples;
  const sum = (cells, a) => cells.reduce((s, i) => s + a[i], 0);
  for (const [x, y, z] of [
    [
      [0, 1, 2, 3],
      [4, 5, 6],
      [8, 9],
    ],
    [
      [0, 1],
      [4, 5],
      [9, 14],
    ],
    [
      [1, 6, 10],
      [2, 7, 8],
      [11, 14],
    ],
  ]) {
    const p = blank(4);
    p.elements = [gap(x, y, 16), gap(y, z, 16)];
    const truth = [];
    for (const row of all) {
      const d = Math.abs(sum(x, row) - sum(y, row));
      if (d >= 1 && d <= 4 && d === Math.abs(sum(y, row) - sum(z, row))) truth.push([...row, d]);
    }
    assert(truth.length);
    const q = namedDigits(p, side);
    assert.deepEqual(new Engine(q).search(300, 300).samples.map(String).sort(), truth.map(String).sort());
    for (const group of ["grid", "difference"]) {
      const { masks, frequency } = new Engine(q, undefined, [group]).trueCandidates(3);
      for (let i = 0; i < 17; i++)
        for (let d = 1; d <= 4; d++) {
          const patterns = new Set(
            truth.filter((r) => r[i] === d).map((r) => (group === "grid" ? String(r.slice(0, 16)) : r[16])),
          );
          assert.equal(frequency[i * 16 + d - 1], Math.min(3, patterns.size));
          assert.equal(!!(masks[i] & bit(d)), !!patterns.size);
        }
    }
  }
});

test("a difference on three positions keeps exactly the supported digits in both directions", () => {
  const p = blank(4);
  for (const [x, y, z] of [
    [0, 1, 2],
    [0, 2, 4],
    [0, 6, 2],
    [0, 3, 16],
  ]) {
    for (const houses of [false, true]) {
      const [rule] = compileElement(p, gap([x], [y], z), houses);
      const rows = [];
      for (let a = 1; a <= 4; a++)
        for (let b = 1; b <= 4; b++) {
          const d = Math.abs(a - b);
          const peers = (i, j) =>
            j < 16 && (p.regions[i] === p.regions[j] || i >> 2 === j >> 2 || i % 4 === j % 4);
          if (!d || (houses && ((a === d && peers(x, z)) || (b === d && peers(y, z))))) continue;
          rows.push([bit(a), bit(b), bit(d)]);
        }
      const board = new Uint16Array(17);
      for (let a = 1; a <= 15; a++)
        for (let b = 1; b <= 15; b++)
          for (let c = 1; c <= 15; c++) {
            board[x] = a;
            board[y] = b;
            board[z] = c;
            let u = 0,
              v = 0,
              w = 0;
            for (const [i, j, k] of rows)
              if (a & i && b & j && c & k) {
                u |= i;
                v |= j;
                w |= k;
              }
            assert.equal(rule.filter(board), !!w);
            if (w) assert.deepEqual([board[x], board[y], board[z]], [u, v, w]);
          }
    }
  }
});

test("a repeated target or extra condition cannot turn into an absolute difference", () => {
  const p = blank(4);
  const sum = equal([0], [1, 2]);
  const boards = [
    [ruleGroup("any", [sum, equal([1, 2], [0])]), false],
    [ruleGroup("any", [sum, ruleGroup("all", [equal([1], [0, 2]), { kind: "odd", cells: [1] }])]), false],
    [ruleGroup("any", [sum, equal([1], [0, 2])]), true],
  ];
  for (const [clue, expected] of boards) {
    const [r] = compileElement(p, clue);
    assert.equal(r.filter(Uint16Array.of(bit(1), bit(2), bit(1))), expected);
  }
});
