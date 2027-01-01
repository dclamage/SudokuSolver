import assert from "node:assert/strict";
import test from "node:test";
import { Engine } from "../dist/engine.js";
import { standalone, newField, fieldDescription } from "../dist/fields.js";
import { validate, blank } from "../dist/model.js";
import { submittedShading } from "../dist/submitted-shading.js";
import { compareIslands } from "../dist/island-survey.js";
import { survey } from "../dist/layout-analysis.js";
import { sightRule } from "../dist/sight-lines.js";

const expand = (m) => ((m << 4) | (m >>> 4) | ((m & 0x7777) << 1) | ((m & 0xeeee) >>> 1)) & 65535;
function flood(front, region) {
  let reached = 0;
  while (front !== reached) {
    reached = front;
    front |= expand(front) & region;
  }
  return reached;
}
const all = { cave: [], kuromasu: [] };
for (let walls = 0; walls < 65535; walls++) {
  const light = walls ^ 65535;
  if (flood(light & -light, light) !== light) continue;
  const cave = flood(walls & 0xf99f, walls) === walls;
  const separate = !(expand(walls) & walls);
  if (!cave && !separate) continue;
  const counts = [];
  for (let i = 0; i < 16; i++) {
    let total = 0;
    if (light & (1 << i)) {
      // Count the uninterrupted row interval, then the column without the center.
      total = 1;
      for (const step of [-4, 4, -1, 1]) {
        for (let j = i + step; j >= 0 && j < 16 && light & (1 << j); j += step) {
          if (Math.abs(step) === 1 && i >> 2 !== j >> 2) break;
          total++;
        }
      }
    }
    counts.push(total);
  }
  if (cave) all.cave.push({ walls, counts });
  if (separate) all.kuromasu.push({ walls, counts });
}
function layouts(kind, clues) {
  return all[kind]
    .filter(({ counts }) =>
      clues.every((v, i) => !v || (v === 1 ? !counts[i] : v === 2 ? counts[i] > 0 : counts[i] === v - 3)),
    )
    .map((row) => row.walls);
}
const mask = (s) => s.reduce((m, v, i) => m | (v === 1 ? 1 << i : 0), 0);

for (const kind of ["cave", "kuromasu"]) {
  test(kind + " matches independently flooded 4×4 shadings, digit-free counts and full answer sets", () => {
    for (let k = 0; k < 45; k++) {
      const p = standalone(kind, 4);
      const { counts } = all[kind][(k * 751) % all[kind].length];
      if (k)
        for (let i = 0; i < 16; i++) {
          if (counts[i] && (i * k + 3) % 5 === k % 5) p.field.clues[i] = counts[i] + 3;
          else if ((i + k) % 7 === 0) p.field.clues[i] = counts[i] ? 2 : 1;
        }
      if (k % 3 === 2) p.field.clues[k % 16] = 4 + (k % 7);
      const expected = layouts(kind, p.field.clues);
      const e = new Engine(validate(p));
      const { samples, capped } = e.search(65536, 65536);
      assert.equal(capped, false);
      assert.deepEqual(
        samples.map(mask).sort((a, b) => a - b),
        expected,
      );
      const { masks, frequency } = e.trueCandidates(4);
      for (let i = 0; i < 16; i++) {
        const dark = expected.filter((m) => m & (1 << i)).length;
        assert.equal(masks[i], (dark ? 1 : 0) | (expected.length > dark ? 2 : 0));
        assert.equal(frequency[i * 16], Math.min(dark, 4));
        assert.equal(frequency[i * 16 + 1], Math.min(expected.length - dark, 4));
      }
    }
  });
  test(kind + " cell choices, preview rays, map swaps and incompatible clues", () => {
    const p = standalone(kind, 4);
    p.field.clues[0] = 10;
    p.field.clues[12] = 8;
    for (const cell of [0, 1, 5, 12]) {
      const rows = compareIslands(p, cell, 3, true);
      assert.equal(rows.length, 10);
      for (const item of rows) {
        const c = p.field.clues.slice();
        c[cell] = item.after;
        const expected = layouts(kind, c);
        assert.equal(item.count, Math.min(expected.length, 3));
        assert.equal(item.capped, expected.length > 3);
        if (item.after > 3 && item.count) {
          assert.equal(item.view.length, item.after - 4);
          assert.equal(new Set(item.view).size, item.view.length);
          assert.ok(item.view.every((j) => j !== cell && (j >> 2 === cell >> 2 || j % 4 === cell % 4)));
          assert.ok(expected.some((m) => item.view.every((j) => !(m & (1 << j)))));
        }
      }
    }
    for (const brush of [0, 4, 8, 10]) {
      const edits = survey(p, brush, 2, true).edits;
      for (let i = 0; i < 16; i++) {
        if (!brush && !p.field.clues[i]) continue;
        const clues = p.field.clues.slice();
        clues[i] = clues[i] === brush ? 0 : brush;
        assert.equal(edits[i].count, Math.min(2, layouts(kind, clues).length));
      }
    }
    assert.throws(() => survey(p, 11, 1));
    p.field.clues[0] = 11;
    assert.throws(() => validate(p));
  });
}
test("A virtual exterior connects multiple walls and excludes every sealed wall", () => {
  const p = standalone("cave", 4);
  p.field.clues[0] = p.field.clues[15] = 1;
  assert.ok(submittedShading(p)?.shadingComplete);
  p.field.clues[5] = 1;
  assert.equal(submittedShading(p), undefined);
  p.field.clues[4] = 1;
  assert.ok(submittedShading(p)?.shadingComplete);
  p.field.kind = "kuromasu";
  assert.equal(new Engine(p).search().count, 0);
});
test("A sight count can span all 31 cells and coexist with Sudoku restrictions", () => {
  const b = new Uint16Array(256).fill(3);
  const rule = sightRule(16, 0, 31);
  assert.ok(rule.filter(b));
  for (let i = 0; i < 256; i++) assert.equal(b[i], i < 16 || !(i % 16) ? 2 : 3);
  for (const kind of ["cave", "kuromasu"]) {
    const p = blank(4);
    p.field = newField(4, kind, true);
    p.field.allowed = [2];
    p.field.clues[0] = 1;
    p.field.clues[5] = 10;
    const e = new Engine(validate(p));
    const sample = e.search().solution;
    assert.equal(sample[0], 2);
    assert.equal(sample[16], 1);
    assert.match(fieldDescription(p.field, 4), /itself/);
    p.givens[0] = 1;
    assert.equal(new Engine(p).search().count, 0);
  }
});

test("a failed Cave trial cannot erase the exterior for later boards", () => {
  const engine = new Engine(standalone("cave", 4));
  const b = new Uint16Array(16);
  b.fill(2);
  b[5] = 1;
  assert(!engine.propagate(b));
  b.fill(2);
  b[0] = 1;
  assert(engine.propagate(b));
  const valid = new Set(all.cave.map((r) => r.walls));
  // Reuse the same solver across every complete board, including invalid
  // trials that fail before backtracking can reach another valid branch.
  for (let walls = 0; walls < 65536; walls++) {
    for (let i = 0; i < b.length; i++) b[i] = walls & (1 << i) ? 1 : 2;
    assert.equal(engine.propagate(b), valid.has(walls), "wall mask " + walls);
  }
  assert.equal(engine.search(65536).count, valid.size);
});
