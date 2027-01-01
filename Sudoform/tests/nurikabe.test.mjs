import { compareIslands } from "../dist/island-survey.js";
import test from "node:test";
import assert from "node:assert/strict";
import { standalone, newField } from "../dist/fields.js";
import { validate, blank } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { survey } from "../dist/layout-analysis.js";
import { submittedShading } from "../dist/submitted-shading.js";

// An independent complete 4×4 oracle. Flood the sea once, then each
// island. Components and all counts are derived from the final colors.
function pieces(mask) {
  const groups = [];
  while (mask) {
    let part = mask & -mask,
      expanded;
    for (;;) {
      expanded =
        part | (mask & ((part << 4) | (part >> 4) | ((part & 0x7777) << 1) | ((part & 0xeeee) >> 1)));
      if (expanded === part) break;
      part = expanded;
    }
    mask ^= part;
    groups.push(part);
  }
  return groups;
}
const layouts = [];
for (let water = 1; water < 65536; water++) {
  if (water & (water >> 1) & (water >> 4) & (water >> 5) & 0x777) continue;
  if (pieces(water).length !== 1) continue;
  const groups = pieces(65535 ^ water);
  layouts.push({
    water,
    groups,
    key: Array.from({ length: 16 }, (_, i) => ((water >> i) & 1 ? 1 : 2)).join(""),
  });
}
function answers(clues) {
  let sea = 0,
    land = 0,
    givens = 0;
  for (const [i, c] of clues.entries()) {
    if (c === 1) sea |= 1 << i;
    else if (c) land |= 1 << i;
    if (c > 3) givens |= 1 << i;
  }
  return layouts
    .filter(({ water, groups }) => {
      if ((water & sea) !== sea || water & land) return false;
      return groups.every((g) => {
        const id = g & givens;
        return (
          id &&
          !(id & (id - 1)) &&
          clues[31 - Math.clz32(id)] === g.toString(2).replaceAll("0", "").length + 3
        );
      });
    })
    .map((a) => a.key);
}

function verify(p) {
  const all = answers(p.field.clues);
  const key = p.field.clues.join();
  const e = new Engine(validate(p));
  const result = e.search(10000, 10000);
  assert.deepEqual(result.samples.map((a) => a.join("")).sort(), all.sort(), key);
  if (all.length) {
    const cap = 3;
    const { masks, frequency } = e.trueCandidates(cap);
    for (let i = 0; i < 16; i++) {
      let mask = 0;
      for (const d of [1, 2]) {
        const count = all.filter((s) => +s[i] === d).length;
        if (count) mask |= d;
        assert.equal(frequency[i * 16 + d - 1], Math.min(count, cap), key);
      }
      assert.equal(masks[i], mask, key);
    }
  }
}

test("Nurikabe growth, sea cuts and size bounds preserve complete shadings and candidate counts", () => {
  const p = standalone("nurikabe", 4);
  verify(p);
  for (let k = 0; k < layouts.length; k += 19) {
    const { water, groups } = layouts[k];
    const clues = p.field.clues.fill(0);
    for (const part of groups) {
      const squares = Array.from({ length: 16 }, (_, i) => i).filter((i) => (part >> i) & 1);
      clues[squares[k % squares.length]] = squares.length + 3;
    }
    verify(p);
    for (let i = 0; i < 16; i++) if (!clues[i] && !(i % 3)) clues[i] = 1 + (1 - ((water >> i) & 1));
    verify(p);
    const next = clues.findIndex((x) => x > 3);
    clues[next]++;
    verify(p);
  }
});

test("Large island candidate probes count distinct layouts across both land and sea", () => {
  const p = standalone("nurikabe", 5);
  p.field.clues[0] = 16;
  const e = new Engine(p);
  const { samples, capped } = e.search(300, 300);
  assert.equal(capped, false);
  assert.equal(samples.length, 208);
  for (const cap of [1, 10, 128]) {
    const { masks, frequency } = e.trueCandidates(cap);
    for (let i = 0; i < 25; i++) {
      const sea = samples.filter((s) => s[i] === 1).length;
      assert.equal(frequency[i * 16], Math.min(sea, cap));
      assert.equal(frequency[i * 16 + 1], Math.min(samples.length - sea, cap));
      assert.equal(masks[i], !sea ? 2 : sea === samples.length ? 1 : 3);
    }
  }
});

test("Nurikabe exact dark submissions, joint Sudoku restrictions and data limits", () => {
  const base = standalone("nurikabe", 4);
  base.field.clues[0] = 18;
  base.field.clues[15] = 1;
  assert.ok(submittedShading(base)?.shadingComplete);
  const p = blank(4);
  p.field = newField(4, "nurikabe", true);
  p.field.allowed = [2];
  p.field.clues = base.field.clues.slice();
  const a = new Engine(validate(p)).search(1, 1);
  assert.equal(a.solution[15], 2);
  assert.deepEqual(a.solution.slice(16), [...Array(15).fill(2), 1]);
  p.givens[15] = 1;
  assert.equal(new Engine(validate(p)).search(1).count, 0);
  for (const value of [3, 4.5, 20, -1]) {
    p.field.clues[0] = value;
    assert.throws(() => validate(p));
  }
});

test("Impact checks additions from zero, replacements, toggles, erasing and private intent independently", () => {
  const p = standalone("nurikabe", 4);
  p.intentions = [{ cells: [9], layer: "layout", mask: 1, mode: "every", count: 1 }];
  p.field.clues[0] = 6;
  assert.equal(new Engine(validate(p)).search(1).count, 0);
  assert.equal(survey(p, 6, 1).edits[2].count, 1);
  for (const brush of [0, 1, 2, 4, 6, 12, 18]) {
    const original = JSON.stringify(p);
    const result = survey(p, brush, 3);
    for (const [i, item] of result.edits.entries()) {
      const clues = p.field.clues.slice();
      const old = clues[i];
      clues[i] = old === brush ? 0 : brush;
      if (!old && !brush) {
        assert.equal(item.count, undefined);
        continue;
      }
      const all = answers(clues);
      assert.equal(result.cells[i], Math.min(3, all.length));
      assert.equal(item.after, clues[i]);
      assert.equal(item.capped, all.length > 3);
      if (all.length)
        assert.equal(
          item.intended,
          all.some((s) => s[9] === "1"),
        );
    }
    assert.equal(JSON.stringify(p), original);
  }
  for (const value of [3, 2.9, 20, -2]) assert.throws(() => survey(p, value, 3));
});

test("Compare island sizes revives impossible layouts, honors goals and leaves clues unchanged", () => {
  const p = standalone("nurikabe", 4);
  p.field.clues[0] = 6;
  p.intentions = [{ cells: [9], layer: "layout", mask: 1, mode: "every", count: 1 }];
  const before = structuredClone(p);
  for (const cell of [0, 1, 2, 7, 12]) {
    const rows = compareIslands(p, cell, 2, true);
    assert.equal(rows.length, 19);
    for (const row of rows) {
      const clues = p.field.clues.slice();
      clues[cell] = row.after;
      const all = answers(clues);
      assert.equal(row.count, Math.min(2, all.length));
      assert.equal(row.capped, all.length > 2);
      if (all.length) assert.equal(row.intended, all.some((a) => a[9] === "1"));
    }
  }
  assert.deepEqual(p, before);
  for (const cell of [-1, 1.5, 16]) assert.throws(() => compareIslands(p, cell, 5));
  for (const cap of [0, 1.1, 10001]) assert.throws(() => compareIslands(p, 0, cap));
});
