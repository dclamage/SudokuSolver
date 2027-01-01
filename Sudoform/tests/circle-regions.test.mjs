import test from "node:test";
import assert from "node:assert/strict";
import { blank, range, validate } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { emptyChaos } from "../dist/chaos.js";
import { regionCircleBounds } from "../dist/circle-regions.js";
import { generateMachine } from "../dist/formula.js";
import { compile, bit } from "../dist/rules.js";

function family(n, cells) {
  return range(n).map((i) => {
    const d = i + 1;
    return {
      kind: "machine",
      cells,
      label: "Occurrences",
      description: "Each appearing digit d occurs d times.",
      machine: generateMachine({ start: "0", next: `d==${d}?s==${d}?-1:s+1:s`, accept: `s==0||s==${d}` }, n),
    };
  });
}

test("three equal rings need enough space together even if every pair fits", () => {
  const cells = [0, 1, 2, 3, 4];
  const rules = compile({ ...blank(4), elements: family(4, cells) });
  const areas = cells.map((at, i) => ({
    at,
    cells:
      i <= 2
        ? [
            [0, 3, 4, 5],
            [1, 3, 6, 7],
            [2, 4, 6, 7],
          ][i]
        : [i, i + 4],
    enclosed: true,
    shift: 0,
  }));
  // 5 circles with no 1 require two 2s and three 3s. Each pair of
  // large footprints covers six or more cells, but their union has eight.
  const filter = () => regionCircleBounds(4, [], rules, areas)[0];
  assert(!filter().filter(new Uint16Array(16).fill(15)));
  areas[2].cells.push(8);
  const b = new Uint16Array(16).fill(15);
  assert(filter().filter(b));
  assert.deepEqual(Array.from(b.slice(0, 5)), [4, 4, 4, 2, 2]);
  assert(!regionCircleBounds(4, [[0, 1]], rules, areas)[0].filter(b));
  assert.deepEqual(regionCircleBounds(4, [], rules.slice(0, -1), areas), []);
  assert.deepEqual(regionCircleBounds(4, [], rules, areas.slice(1)), []);
});

test("combined counting and region clues agree with exhaustive independent partitions", () => {
  const p = blank(4);
  p.chaos = emptyChaos();
  const all = new Engine(p).search(20000, 20000);
  assert(!all.capped);
  let total = 0,
    impossible = 0;
  const templates = family(4, [0, 1, 2, 3, 4]);
  for (let k = 0; k < 32; k++) {
    const cells = range(5).map((j) => (k * 5 + j * (1 + 2 * Math.floor(k / 4))) % 16);
    const marks = cells.map((at, i) => ({
      at,
      kind: "near",
      include: !(i === 2 && k % 2),
      directions: k % 3 === 1 ? 85 : 255,
    }));
    const q = validate({
      ...p,
      chaos: { ...p.chaos, marks },
      elements: templates.map((e) => ({ ...e, cells })),
    });
    let expected = 0;
    for (const row of all.samples) {
      if (!cells.every((i) => cells.filter((j) => row[j] === row[i]).length === row[i])) continue;
      if (
        marks.every(({ at, directions, include }) => {
          let amount = +include;
          for (let j = 0; j < 16; j++) {
            if (j === at || row[16 + j] !== row[16 + at]) continue;
            const dx = Math.abs((at % 4) - (j % 4)),
              dy = Math.abs((at >> 2) - (j >> 2));
            if (dx <= 1 && dy <= 1 && (directions === 255 || dx + dy === 1)) amount++;
          }
          return amount === row[at];
        })
      )
        expected++;
    }
    const result = new Engine(q).search(expected + 1, 0);
    assert.equal(result.count, expected, String(k));
    total += expected;
    if (!expected) impossible++;
  }
  assert(total > 0 && impossible > 0);
});

test("a broad domain never treats a setup budget as a placement proof", () => {
  const cells = range(30);
  const rules = compile({ ...blank(9), elements: family(9, cells) });
  const area = cells.map((at) => ({ at, cells: range(81), enclosed: false, shift: 0 }));
  const b = new Uint16Array(81).fill(511);
  assert(regionCircleBounds(9, [], rules, area)[0].filter(b));
  // 30 = 1 + 5 + 7 + 8 + 9. The whole board is available.
  for (const d of [1, 5, 7, 8, 9]) for (const i of cells) assert(b[i] & bit(d));
});
