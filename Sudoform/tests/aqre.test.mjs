import assert from "node:assert/strict";
import test from "node:test";
import { Engine } from "../dist/engine.js";
import { validate, blank, range } from "../dist/model.js";
import { standalone, newField } from "../dist/fields.js";
import { missingCounts, replaceCount } from "../dist/aqre.js";
import { compareRoom } from "../dist/room-survey.js";
import { scl } from "../dist/scene.js";
import { canBeAqre, penpaAqre } from "../dist/penpa-aqre.js";

const cells = range(16),
  masks = [];
const read = (a) => cells.reduce((m, i) => m | (a[i] === 1 ? 1 << i : 0), 0);
// Independent binary-board check. For 4x4, each full row and column
// must have at least one cell of each color.
for (let m = 0; m < 65536; m++) {
  if ([15, 240, 3840, 61440, 4369, 8738, 17476, 34952].some((line) => !(m & line) || (m & line) === line))
    continue;
  const q = [cells.find((i) => m & (1 << i))];
  let seen = 1 << q[0];
  for (const i of q)
    for (const j of cells)
      if (m & ~seen & (1 << j) && Math.abs((i >> 2) - (j >> 2)) + Math.abs((i % 4) - (j % 4)) === 1) {
        seen |= 1 << j;
        q.push(j);
      }
  if (seen === m) masks.push(m);
}
test("Aqre checks straight runs across borders, connected dark cells, and actual room counts", () => {
  const p = standalone("aqre", 4),
    f = p.field;
  for (const v of [-1, 0, 2, 4, 6]) {
    f.counts[5] = v;
    const answers = masks.filter((m) => v < 0 || cells.filter((i) => i < 8 && m & (1 << i)).length === v);
    const e = new Engine(validate(p)),
      r = e.search(70000, 70000);
    assert.equal(r.count, answers.length);
    assert.deepEqual(r.samples.map(read).sort(), answers.slice().sort());
    assert.equal(
      range(3).reduce((n, i) => n + e.countPart(70000, i, 3).count, 0),
      answers.length,
    );
    if (!r.count) continue;
    const tc = e.trueCandidates(2);
    for (const i of cells)
      for (const k of [0, 1])
        assert.equal(
          tc.frequency[16 * i + k],
          Math.min(2, answers.filter((m) => !!(m & (1 << i)) === (k === 0)).length),
        );
  }
});
test("room choices reveal repairs, preserve zero and move a count without duplicating it", () => {
  const p = standalone("aqre", 4),
    f = p.field;
  f.counts[4] = 0;
  assert.equal(new Engine(p).search(2).count, 0);
  const options = compareRoom(p, 5, 20, true);
  assert.equal(options.length, 10);
  for (const row of options) {
    const q = structuredClone(p);
    q.field.counts = replaceCount(f.counts, range(8), 5, row.after);
    assert.equal(q.field.counts[4], -1);
    const result = new Engine(q).search(20, 0);
    assert.deepEqual([row.count, row.capped], [result.count, result.capped]);
  }
  assert.equal(f.counts[4], 0);
  assert.ok(scl(p).overlays.some((x) => x.text === "0"));
  f.counts[5] = 2;
  assert.throws(() => validate(p), /Two counts/);
  f.counts[5] = -1;
  f.counts[4] = 9;
  assert.throws(() => validate(p), /exceeds/);
  f.counts[4] = -2;
  assert.throws(() => validate(p));
});
test("room totals sampled from an example use only the shading layer and leave existing labels in place", () => {
  const p = blank(4);
  p.field = newField(4, "aqre", true);
  const f = p.field;
  f.counts[5] = 6;
  const one = new Engine(validate(p)).search(1, 1);
  assert.equal(one.count, 1);
  f.counts = missingCounts(4, f, one.solution);
  assert.equal(f.counts[5], 6);
  assert.equal(f.counts[0], -1);
  assert.equal(f.counts[8], one.solution.slice(24).filter((x) => x === 1).length);
  const choices = compareRoom(p, 0, 4, true);
  assert.ok(choices.find((x) => x.after === 6).count);
});
test("Aqre import keeps centered or corner counts at their cells and permits dark labels and dark 2×2 squares", () => {
  const q = {
    lineE: { "151,152": 21, "152,153": 21, "153,154": 21, "154,155": 21 },
    number: { 32: ["6", 1, "1"] },
    numberS: { 648: ["4", 1] },
  };
  const d = {
    q,
    n: 4,
    stride: 10,
    plane: 120,
    origin: 22,
    title: "",
    author: "",
    cell(id) {
      const x = (id % 10) - 2,
        y = Math.floor(id / 10) - 2;
      return Number.isInteger(id) && x >= 0 && x < 4 && y >= 0 && y < 4 ? 4 * y + x : -1;
    },
    answer: [["22", "23", "24", "32", "33", "34", "42", "44", "45", "55"], [], [], [], [], []],
  };
  assert.equal(canBeAqre(d), true);
  const { p, checked } = penpaAqre(d);
  assert.ok(checked);
  assert.equal(p.field.counts[4], 6);
  assert.equal(p.field.counts[8], 4);
  assert.ok(!p.field.clues.some(Boolean));
  assert.deepEqual(penpaAqre({ ...d, answer: undefined }).p, p);
  d.answer[0].pop();
  assert.throws(() => penpaAqre(d));
  q.numberS[649] = ["3", 1];
  assert.equal(canBeAqre(d), false);
});

test("a room search restart respects the original budget and discards partial samples", () => {
  const p = standalone("aqre", 8);
  const f = p.field;
  for (const room of new Set(f.areas)) f.counts[f.areas.indexOf(room)] = 4;
  const engine = new Engine(p);
  const before = engine.root.slice();
  const r = engine.boundedSearch(100, 100, 10000);
  assert.equal(r.count, 100);
  assert.equal(r.capped, true);
  assert.ok(r.visits > 512);
  assert.equal(new Set(r.samples.map((a) => a.join())).size, 100);
  assert.deepEqual(engine.root, before);
  const retry = new Engine(p);
  assert.equal(retry.boundedSearch(100, 100, r.visits - 1), undefined);
  assert.equal(retry.search(100, 100).count, 100);
  assert.deepEqual(retry.root, before);
});
