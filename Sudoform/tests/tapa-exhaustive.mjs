// Direct reference for round clues and their effect on a 4×4 board.
// Inspect all binary grids without using Sudoform's propagation rules.
import assert from "node:assert/strict";
import { standalone } from "../dist/field-editor.js";
import { Engine } from "../dist/engine.js";
import { setTapa, surveyTapa } from "../dist/tapa-analysis.js";
import { tapaRule, tapaValues } from "../dist/tapa.js";

function label(s) {
  const gap = s.indexOf("0");
  const lengths = (s.slice(gap) + s.slice(0, gap))
    .split(/0+/)
    .map((v) => v.length)
    .filter(Boolean);
  return 4 + Number(lengths.sort().join(""));
}
const patterns = new Map();
for (let bits = 0; bits < 256; bits++) {
  const s = bits.toString(2).padStart(8, "0");
  const key = label(s);
  if (!patterns.has(key)) patterns.set(key, []);
  patterns.get(key).push([...s].map((ch) => (ch === "1" ? 1 : 2)));
}
assert.deepEqual(
  [...patterns.keys()].sort((a, b) => a - b),
  tapaValues,
);
const around = [0, 1, 2, 6, 10, 9, 8, 4];
let checked = 0;
for (const [value, words] of patterns) {
  const rule = tapaRule(4, 5, value);
  const b = new Uint16Array(16);
  for (let code = 0; code < 3 ** 8; code++) {
    b.fill(3);
    let digits = code;
    for (const i of around) {
      b[i] = (digits % 3) + 1;
      digits = Math.floor(digits / 3);
    }
    const fits = words.filter((word) => word.every((v, j) => v & b[around[j]]));
    assert.equal(rule.filter(b), !!fits.length);
    if (fits.length) {
      assert.equal(b[5], 2);
      for (let j = 0; j < 8; j++)
        assert.equal(
          b[around[j]],
          fits.reduce((m, w) => m | w[j], 0),
        );
    }
    checked++;
  }
}
const all = Array.from({ length: 16 }, (_, i) => i);
const neighbors = all.map((i) =>
  all.filter((j) => Math.abs((i % 4) - (j % 4)) + Math.abs((i >> 2) - (j >> 2)) === 1),
);
const squares = all.filter((i) => i % 4 < 3 && i < 12).map((i) => 51 << i);
const layouts = [];
for (let m = 1; m < 65536; m++) {
  if (squares.some((q) => (q & m) === q)) continue;
  let seen = m & -m;
  for (let old = 0; old !== seen;) {
    old = seen;
    for (const i of all) if (seen & (1 << i)) for (const j of neighbors[i]) seen |= m & (1 << j);
  }
  if (seen !== m) continue;
  const clues = all.map((i) => {
    if (m & (1 << i)) return 1;
    const x = i % 4,
      y = i >> 2;
    const at = (a, b) => Number(a >= 0 && a < 4 && b >= 0 && b < 4 && !!(m & (1 << (4 * b + a))));
    return label(
      [
        at(x - 1, y - 1),
        at(x, y - 1),
        at(x + 1, y - 1),
        at(x + 1, y),
        at(x + 1, y + 1),
        at(x, y + 1),
        at(x - 1, y + 1),
        at(x - 1, y),
      ].join(""),
    );
  });
  layouts.push(clues);
}
const start = standalone("tapa", 4);
assert.equal(new Engine(start).search(65536, 0).count, layouts.length);
let changes = 0,
  switched = 0,
  repairs = 0,
  privateEdits = 0;
function verify(p, i, cap, request = { cell: i }) {
  const options = surveyTapa(p, { ...request, cap, protect: true, prove: true });
  const seed = layouts.filter((g) => p.field.clues.every((v, j) => j === i || !v || v === g[j]));
  const prior = seed.filter((g) => !p.field.clues[i] || g[i] === p.field.clues[i]);
  const check = (t, n) => {
    assert.equal(t.count, Math.min(n, cap));
    assert.equal(t.capped, n > cap);
  };
  check(options.current.public, prior.length);
  for (const row of options.options) {
    const next = seed.filter((g) => !row.value || g[row.cell] === row.value);
    check(row.total, next.length);
    if (p.intentions) {
      const fit = next.filter((g) => g[0] === 1 || g[5] === 1);
      check(row.joint, fit.length);
      assert.equal(row.status === "conflict", !!next.length && !fit.length);
      privateEdits++;
    }
    if (prior.length === 1 && next.length === 1 && prior[0] !== next[0]) switched++;
    if (!prior.length && next.length) repairs++;
    changes++;
  }
}
for (const cell of all)
  for (const old of [0, ...tapaValues]) {
    const p = setTapa(start, cell, old);
    for (const i of all) verify(p, i, 8);
    if (cell === 0) verify(start, -1, 8, { value: old || 4 });
  }
let seed = 5234;
const rnd = (n) => (seed = (seed * 16807) % 2147483647) % n;
for (let t = 0; t < 2000; t++) {
  const p = standalone("tapa", 4),
    g = layouts[rnd(layouts.length)];
  for (const i of all) if (g[i] !== 1 && rnd(3)) p.field.clues[i] = g[i];
  const i = rnd(16);
  if (t % 3 === 0) p.field.clues[i] = tapaValues[rnd(tapaValues.length)];
  p.intentions = [{ layer: "layout", cells: [0, 5], mask: 1, mode: "some", count: 1 }];
  verify(p, i, [1, 2, 8, 100][t % 4]);
}
console.log({ checked, layouts: layouts.length, changes, switched, repairs, privateEdits });
