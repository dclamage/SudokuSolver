import test from "node:test";
import assert from "node:assert/strict";
import { range, blank } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { standalone, newField } from "../dist/fields.js";
import { starCounts } from "../dist/star-counts.js";
import { starStrip } from "../dist/star-lines.js";
import { starPacking } from "../dist/star-packing.js";

// Enumerate placements without using masks or the solver's attack tables.
function placements(n, area, quota, board, stars = [], begin = 0) {
  if (quota === 0) return area.some((i) => board[i] === 1 && !stars.includes(i)) ? [] : [stars];
  const result = [];
  for (let j = begin; j <= area.length - quota; j++) {
    const i = area[j];
    if (board[i] === 2 || stars.some((k) => touch(n, i, k))) continue;
    result.push(...placements(n, area, quota - 1, board, [...stars, i], j + 1));
  }
  return result;
}
const touch = (n, i, j) =>
  Math.abs((i % n) - (j % n)) <= 1 && Math.abs(Math.floor(i / n) - Math.floor(j / n)) <= 1;
function random() {
  let seed = 99;
  return () => (seed = (seed * 16807) % 2147483647) % 10;
}

test("a pair of lines retains every independent placement including at width 16", () => {
  const next = random();
  for (const [n, k] of [
    [8, 2],
    [12, 3],
    [16, 4],
  ]) {
    const a = range(n),
      b = a.map((i) => i + n),
      both = a.concat(b),
      rule = starStrip(a, b, k, 0);
    let ok = 0;
    for (let t = 0; t < 90; t++) {
      const board = Uint16Array.from(both, () => (next() < 3 ? 2 : 3));
      if (t % 2) board[t % board.length] = 1;
      const left = placements(n, a, k, board),
        right = placements(n, b, k, board);
      const filtered = board.slice(),
        valid = rule.filter(filtered);
      for (const x of left)
        for (const y of right) {
          if (x.some((i) => y.some((j) => touch(n, i, j)))) continue;
          ok++;
          assert.ok(valid);
          for (const i of both) assert.ok(filtered[i] & (x.includes(i) || y.includes(i) ? 1 : 2));
        }
    }
    assert.ok(ok > 0);
  }
});

test("room capacity and outside eliminations agree with exhaustive enumeration through bit 31", () => {
  const n = 16,
    offset = n * n,
    next = random();
  for (const length of [7, 15, 16, 17, 32]) {
    const area = range(length).map((i) => Math.floor(i / 6) * n + (i % 6));
    const rule = starPacking(n, 3, offset)(area);
    for (let t = 0; t < 66; t++) {
      const board = new Uint16Array(2 * offset).fill(511, 0, offset).fill(3, offset);
      const layer = board.subarray(offset);
      for (const i of area) if (next() < t % 8) layer[i] = 2;
      if (t % 2) layer[area.at(-1)] = 1;
      const possible = placements(n, area, 3, layer);
      assert.equal(rule.filter(board), possible.length > 0);
      assert.ok(board.subarray(0, offset).every((v) => v === 511));
      if (!possible.length) continue;
      for (const index of rule.cells) {
        const i = index - offset;
        const star = area.includes(i)
          ? possible.some((s) => s.includes(i))
          : possible.some((s) => s.every((j) => !touch(n, i, j)));
        const empty = possible.some((s) => !s.includes(i));
        assert.equal(layer[i], Number(star) + 2 * Number(empty));
      }
    }
  }
});

test("general star candidates agree with the indexed layouts after contradictions and edits", () => {
  const p = standalone("stars", 9);
  p.field.count = 2;
  for (const [i, v, cap] of [
    [0, 0, 1],
    [0, 1, 6],
    [1, 1, 8],
    [1, 2, 3],
    [0, 2, 2],
  ]) {
    p.field.clues[i] = v;
    const result = new Engine(p).trueCandidates(cap),
      ref = starCounts(p, cap);
    assert.deepEqual(result.masks, ref.masks);
    assert.deepEqual(result.frequency, ref.frequency);
  }
});

test("a digit hybrid keeps non-star domains and falls back to quotas for rooms over 32 cells", () => {
  const p = blank(9);
  p.field = newField(9, "stars", true);
  // Start with a known placement, then add three empty cells from each
  // other row to the first room without changing its star count.
  const stars = [1, 3, 15, 17, 20, 22, 27, 34, 39, 41, 46, 53, 58, 60, 63, 65, 77, 79];
  p.regions = range(81).map((i) => Math.floor(i / 9));
  for (let r = 1; r < 9; r++) {
    const free = range(9).map((c) => 9 * r + c).filter((i) => !stars.includes(i));
    for (const i of free.slice(-3)) p.regions[i] = 0;
  }
  p.houses = { rows: true, columns: true, regions: false };
  const e = new Engine(p),
    b = e.root.slice();
  b[81 + 1] = b[81 + 3] = 1;
  assert.equal(e.propagate(b), true);
  assert.equal(b[81 + 80], 2);
  assert.ok(b.slice(0, 81).every((m) => m === 511));
});
