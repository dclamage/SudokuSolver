import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { mineRing, clueSafeCells } from "../dist/mines.js";
import { blank, range, validate } from "../dist/model.js";
import { newField, standalone, fieldDescription, fieldSymbol } from "../dist/fields.js";
import { survey } from "../dist/layout-analysis.js";
import { compareIslands } from "../dist/island-survey.js";
import { submittedShading } from "../dist/submitted-shading.js";
import { scl } from "../dist/scene.js";
import { canBeMines, penpaMines } from "../dist/penpa-islands.js";

const cells = range(16);
const near = (i) =>
  cells.filter((j) => i !== j && Math.abs((i % 4) - (j % 4)) <= 1 && Math.abs((i >> 2) - (j >> 2)) <= 1);
const total = (m, a = cells) => a.reduce((k, i) => k + ((m >> i) & 1), 0);
const read = (a) => cells.reduce((m, i) => m | ((a[i] === 1 ? 1 : 0) << i), 0);

test("overlapping mine rings and totals agree with all binary layouts, including literal zero", () => {
  const masks = range(65536);
  const p = standalone("mines", 4),
    f = p.field;
  for (const i of cells) assert.deepEqual(mineRing(4, i), near(i));
  for (const m of [0, 0x01, 0x7a3, 0x7750, 0x951a, 0x75, 0x8014, 0xb9ab, 0xa840]) {
    const indices = cells.filter((i) => !(m & (1 << i))).slice(0, 5);
    f.clues.fill(0);
    for (const i of indices) f.clues[i] = 4 + total(m, near(i));
    f.clues[cells.find((i) => !indices.includes(i))] =
      m & (1 << cells.find((i) => !indices.includes(i))) ? 1 : 2;
    const rings = cells.map(near);
    const all = masks.filter((x) =>
      f.clues.every(
        (v, i) =>
          !v || (v <= 2 ? v === (x & (1 << i) ? 1 : 2) : !(x & (1 << i)) && v === 4 + total(x, rings[i])),
      ),
    );
    assert.ok(all.includes(m));
    for (const count of [undefined, total(m), total(m) + 1]) {
      f.total = count;
      const answers = all.filter((x) => count === undefined || total(x) === count);
      const e = new Engine(validate(p)),
        r = e.search(65537, 65537);
      assert.equal(r.count, answers.length);
      assert.deepEqual(r.samples.map(read).sort(), answers.slice().sort());
      assert.equal(e.search(65537, 0).count, answers.length);
      if (!r.count) continue;
      const tc = e.trueCandidates(3);
      for (const i of cells)
        for (const k of [0, 1])
          assert.equal(
            tc.frequency[i * 16 + k],
            Math.min(3, answers.filter((x) => !!(x & (1 << i)) === (k === 0)).length),
          );
    }
  }
});
test("Minesweeper allows unconstrained boards, contradictory edges, totals and no mines", () => {
  const p = standalone("mines", 4);
  assert.equal(new Engine(p).search(70000, 0).count, 65536);
  p.field.total = 0;
  assert.equal(new Engine(p).search(2).count, 1);
  assert.ok(submittedShading(p).shadingComplete);
  p.field.total = 17;
  assert.throws(() => validate(p));
  delete p.field.total;
  p.field.clues[0] = 8;
  assert.equal(new Engine(p).search(2).count, 0);
  p.field.clues[0] = 4;
  assert.equal(fieldSymbol(p.field, 4), "0");
  assert.equal(new Engine(p).search(5000).count, 4096);
  assert.ok(scl(p).overlays.some((x) => x.text === "0"));
  p.field.clues[0] = 13;
  assert.throws(() => validate(p));
});
test("Minesweeper trials include replacements and erasures on a contradiction", () => {
  const p = standalone("mines", 4);
  p.field.clues[0] = 4;
  p.field.clues[1] = 1;
  p.field.total = 3;
  for (const i of [0, 1, 6]) {
    const options = compareIslands(p, i, 6, true);
    assert.equal(options.length, 12);
    for (const { after, count, capped } of options) {
      const q = structuredClone(p);
      q.field.clues[i] = after;
      const r = new Engine(q).search(6, 0);
      assert.equal(count, r.count);
      assert.equal(capped, r.capped);
      const impact = survey(p, after, 6, true);
      if (after !== p.field.clues[i]) assert.equal(impact.cells[i], r.count);
    }
  }
});
test("an example fills only empty safe cells, retaining the intended hybrid layout", () => {
  const p = blank(4);
  p.field = newField(4, "mines", true);
  p.field.allowed = [2];
  p.field.total = 4;
  p.field.clues[0] = 1;
  p.field.clues[1] = 2;
  const r = new Engine(p).search(2000, 1);
  assert.equal(r.count, 72);
  const full = clueSafeCells(4, p.field.clues, r.solution, 16);
  assert.deepEqual(full.slice(0, 2), [1, 2]);
  assert.equal(full.filter((v) => !v).length, 3);
  p.field.clues = full;
  assert.ok(new Engine(p).search(1).count);
  assert.match(fieldDescription(p.field, 4), /exactly 4 mines/);
});
test("Penpa mine checks protect zero clues and do not supply a total or any hidden cells", () => {
  const d = {
    n: 4,
    title: "Test",
    author: "",
    cell: (i) => (i >= 0 && i < 16 ? i : -1),
    q: { number: { 0: ["1", 1, "1"], 15: ["0", 1, "1"] } },
    answer: [[], [], [], [], [], ["5,4I"]],
  };
  assert.ok(canBeMines(d));
  const { p, checked } = penpaMines(d);
  assert.ok(checked);
  assert.deepEqual(p, penpaMines({ ...d, answer: undefined }).p);
  assert.equal(p.field.total, undefined);
  assert.equal(p.field.clues[5], 0);
  assert.equal(p.field.clues[15], 4);
  for (const v of [["5,1E"], ["5,4I", "5,4I"], ["10,4I"], ["0,4I"], []]) {
    d.answer[5] = v;
    assert.throws(() => penpaMines(d));
  }
  d.q.number[0] = ["0", 1, "1"];
  assert.equal(penpaMines(d).checked, true);
  d.q.number[0] = ["9", 1, "1"];
  assert.equal(canBeMines(d), false);
  assert.throws(() => penpaMines(d));
});
test("a drawn minefield turns into clues without leaking its mines or overwriting conflicts", async () => {
  const { clueMineSketch } = await import("../dist/mines.js");
  const p = standalone("mines", 4);
  const marks = p.field.clues;
  marks[3] = marks[8] = 1;
  marks[0] = 2;
  assert.throws(() => clueMineSketch(4, marks, 1), /total/);
  marks[7] = 4;
  assert.throws(() => clueMineSketch(4, marks, 2), /r2c4/);
  marks[7] = 5;
  p.field.clues = clueMineSketch(4, marks, 2);
  assert.equal(p.field.clues[0], 2);
  assert.equal(p.field.clues.filter(Boolean).length, 14);
  assert.equal(p.field.clues.includes(1), false);
  const r = new Engine(p).search(2);
  assert.equal(r.count, 1);
  assert.equal(read(r.solution), read(marks));
});
