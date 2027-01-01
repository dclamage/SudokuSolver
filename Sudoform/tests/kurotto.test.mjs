import { compareIslands } from "../dist/island-survey.js";
import test from "node:test";
import assert from "node:assert/strict";
import { standalone, fieldSymbol, fieldName, newField } from "../dist/fields.js";
import { blank, validate } from "../dist/model.js";
import { kurottoOverlap } from "../dist/kurotto.js";
import { Engine } from "../dist/engine.js";
import { survey } from "../dist/layout-analysis.js";
import { submittedShading } from "../dist/submitted-shading.js";

// Start with each possible final shading. Assign every component's
// size to its entire light perimeter, once per perimeter cell.
const expand = (m) => ((m >> 4) | (m << 4) | ((m & 0x7777) << 1) | ((m & 0xeeee) >> 1)) & 65535;
const counts = new Uint8Array(65536 * 16);
for (let dark = 1; dark < 65536; dark++) {
  let left = dark;
  while (left) {
    let part = left & -left;
    while (expand(part) & left & ~part) part |= expand(part) & left;
    const size = part.toString(2).replaceAll("0", "").length;
    for (let edge = expand(part) & ~dark; edge; edge &= edge - 1)
      counts[16 * dark + 31 - Math.clz32(edge & -edge)] += size;
    left ^= part;
  }
}

function answerSet(clues) {
  const keys = [];
  outer: for (let m = 0; m < 65536; m++) {
    for (let i = 0; i < 16; i++) {
      const v = clues[i];
      if (!v) continue;
      if ((v === 1) !== !!((m >> i) & 1)) continue outer;
      if (v >= 5 && v - 5 !== counts[m * 16 + i]) continue outer;
    }
    keys.push(m);
  }
  return keys;
}
const mask = (a) => a.reduce((s, v, i) => (v === 1 ? s | (1 << i) : s), 0);

test("Kurotto matches every 4x4 shading for circles, shared groups, empty circles and disconnected areas", () => {
  const p = standalone("kurotto", 4);
  for (let k = 0; k < 55; k++) {
    const m = (197 * k * 23) & 65535;
    for (let i = 0; i < 16; i++) {
      const light = !((m >> i) & 1);
      p.field.clues[i] =
        light && (i + k) % 3 === 1 ? 5 + counts[m * 16 + i] : (i + 2 * k) % 5 === 0 ? (light ? 4 : 1) : 0;
    }
    const c = p.field.clues.findIndex((v) => v >= 5);
    if (c < 0) continue;
    if (k % 4 === 2) p.field.clues[c] = 5 + (k % 16);
    const all = answerSet(p.field.clues);
    const e = new Engine(validate(p));
    const result = e.search(all.length + 1, all.length + 1);
    assert.deepEqual(
      result.samples.map(mask).sort((a, b) => a - b),
      all,
    );
    if (!all.length) continue;
    const { masks, frequency } = e.trueCandidates(2);
    for (let i = 0; i < 16; i++) {
      const hits = all.filter((m) => (m >> i) & 1).length;
      assert.equal(masks[i], hits ? (hits === all.length ? 1 : 3) : 2);
      assert.equal(frequency[i * 16], Math.min(hits, 2));
      assert.equal(frequency[i * 16 + 1], Math.min(all.length - hits, 2));
    }
  }
});
test("A missing count differs from a zero, a wrapping group is counted once and distant dark cells are free", () => {
  const p = standalone("kurotto", 4);
  assert.equal(fieldName(p.field, 4), "Blank circle");
  assert.equal(fieldSymbol(p.field, 5), "0");
  const clues = p.field.clues;
  clues[5] = 4;
  assert.equal(new Engine(p).search(50000).count, 32768);
  clues[5] = 5;
  assert.equal(new Engine(p).search(50000).count, 2048);
  for (const i of [0, 1, 4, 15]) clues[i] = 1;
  clues[5] = 8;
  assert.ok(submittedShading(validate(p)));
  clues[5] = 11;
  assert.equal(submittedShading(validate(p)), undefined);
  for (const v of [3, 21, -1, 5.7]) {
    clues[5] = v;
    assert.throws(() => validate(p));
  }
});
test("Kurotto edit impacts cover replacements, erasing and shade marks on numbered and blank circles", () => {
  const p = standalone("kurotto", 4);
  p.field.clues[1] = 4;
  p.field.clues[4] = 9;
  p.field.clues[8] = 14;
  for (const v of [0, 1, 2, 4, 5, 10, 20]) {
    const r = survey(p, v, 6, true);
    for (let i = 0; i < 16; i++) {
      const q = p.field.clues.slice();
      if (!v && !q[i]) continue;
      q[i] = v === q[i] ? 0 : v;
      const answers = answerSet(q);
      assert.equal(r.cells[i], Math.min(6, answers.length));
      assert.equal(r.edits[i].capped, answers.length > 6);
    }
  }
  const q = blank(4);
  q.field = newField(4, "kurotto", true);
  q.field.allowed = [1];
  q.field.clues[1] = 6;
  q.field.clues[0] = 1;
  const s = new Engine(validate(q)).firstAnswer();
  assert.equal(s[0], 1);
  assert.equal(s[16], 1);
  assert.equal(s[17], 2);
  assert.equal(s[20], 2);
});

test("Overlapping counts reserve enough space for the larger circle outside the smaller one", () => {
  const clues = Array(16).fill(0);
  clues[0] = 6;
  clues[2] = 8;
  const rule = kurottoOverlap(4, clues, 16);
  const b = new Uint16Array(32).fill(15);
  b.fill(3, 16);
  for (const i of [0, 2, 5, 7, 10]) b[16 + i] = 2;
  // Both circles see cell 1. Cells 3 and 6 are the only possible
  // members counted by the 3 but outside the reach of the 1.
  const blocked = b.slice();
  blocked[16 + 6] = 2;
  assert.equal(rule.filter(blocked), false);
  assert.equal(rule.filter(b), true);
  assert.equal(b[16 + 3], 1);
  assert.equal(b[16 + 6], 1);
  assert.equal(b[16 + 1], 3);
  assert.ok(b.slice(0, 16).every((v) => v === 15));
});

test("Multiple words of circle shapes and the large-circle fallback preserve distant free cells", () => {
  for (const [center, target] of [[5, 3], [0, 5], [5, 6], [1, 7]]) {
    const p = standalone("kurotto", 4);
    p.field.clues[center] = target + 5;
    const all = answerSet(p.field.clues);
    const engine = new Engine(p);
    const { samples, capped } = engine.search(65536, 65536);
    assert.equal(capped, false);
    assert.deepEqual(samples.map(mask).sort((a, b) => a - b), all);
    const { frequency } = engine.trueCandidates(64);
    for (let i = 0; i < 16; i++) {
      const dark = all.filter((m) => (m >> i) & 1).length;
      assert.equal(frequency[i * 16], Math.min(64, dark));
      assert.equal(frequency[i * 16 + 1], Math.min(64, all.length - dark));
    }
  }
});

test("Compare Kurotto counts separates wrapping groups, erasing, blank circles and zero", () => {
  const p = standalone("kurotto", 4);
  p.field.clues[0] = 5;
  p.field.clues[1] = 1;
  p.field.clues[8] = 8;
  p.field.clues[11] = 4;
  for (const cell of [0, 1, 6, 8, 11]) {
    const rows = compareIslands(p, cell, 6, true);
    assert.equal(rows.length, 20);
    for (const row of rows) {
      const clues = p.field.clues.slice();
      clues[cell] = row.after;
      const all = answerSet(clues);
      assert.equal(row.count, Math.min(all.length, 6));
      assert.equal(row.capped, all.length > 6);
    }
  }
  const q = blank(4);
  q.field = newField(4, "kurotto", true);
  q.field.allowed = [1, 2];
  q.field.clues.fill(2);
  q.field.clues[1] = 1;
  q.intentions = [{ cells: [4], layer: "layout", mask: 1, mode: "every", count: 1 }];
  const rows = compareIslands(q, 4, 4, true);
  for (const row of rows) {
    const test = structuredClone(q);
    test.field.clues[4] = row.after;
    const result = new Engine(test).search(4);
    assert.equal(row.count, result.count);
    assert.equal(row.capped, result.capped);
    if (result.count) assert.equal(row.intended, row.after <= 1);
  }
});
