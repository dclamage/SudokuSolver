// Optional check of every connected partition into four unlabeled regions.
// Inspect the two non-touching 4x4 layouts directly. In hybrids, combine
// them with all 576 Latin squares before testing the region rules.
import assert from "node:assert/strict";
import { blank, range } from "../dist/model.js";
import { standalone } from "../dist/field-editor.js";
import { newField } from "../dist/fields.js";
import { surveyStarRegions, changeRegion } from "../dist/star-analysis.js";
import { Engine } from "../dist/engine.js";
const all = range(16);
const near = all.map((i) =>
  all
    .filter((j) => Math.abs((i % 4) - (j % 4)) + Math.abs((i >> 2) - (j >> 2)) === 1)
    .reduce((s, j) => s | (1 << j), 0),
);
const connected = new Uint8Array(65536),
  size = new Uint8Array(65536);
for (let m = 1; m < 65536; m++) {
  size[m] = size[m & (m - 1)] + 1;
  let seen = m & -m,
    old = 0;
  while (seen !== old) {
    old = seen;
    for (let u = seen; u; u &= u - 1) seen |= m & near[31 - Math.clz32(u & -u)];
  }
  connected[m] = Number(m === seen);
}
function* regions(m = 65535, n = 4) {
  if (n === 1) {
    if (connected[m]) yield [m];
    return;
  }
  const bit = m & -m;
  const free = m ^ bit;
  let extra = free;
  do {
    const area = bit | extra;
    if (connected[area] && size[m ^ area] >= n - 1)
      for (const rest of regions(m ^ area, n - 1)) yield [area, ...rest];
    if (extra === 0) break;
    extra = (extra - 1) & free;
  } while (true);
}
const star = [0x4182, 0x2814];
const verify = star.map((mask) => all.filter((i) => mask & (1 << i)));
const p = standalone("stars", 4);
const latin = blank(4);
latin.houses = { rows: true, columns: true, regions: false };
const squares = new Engine(latin).search(1000, 1000).samples;
assert.equal(squares.length, 576);
const choices = range(4);
let boards = 0,
  total = 0,
  same = 0,
  repairs = 0,
  swaps = 0,
  hybrids = 0,
  hchanges = 0;
function masks(areas) {
  return star.reduce((s, m, i) => s + (areas.every((a) => size[a & m] === 1) ? 1 << i : 0), 0);
}
for (const a of regions()) {
  const original = masks(a);
  p.regions = all.map((i) => a.findIndex((v) => v & (1 << i)));
  for (let key = 0; key < 20; key++) {
    const req = {
      connected: true,
      cap: 2,
      protect: false,
      ...(key < 4 ? { region: key } : { anchor: key - 4 }),
    };
    const result = surveyStarRegions(p, req);
    assert.equal(result.current.public.count, size[original]);
    const opt = new Map(result.options.map((v) => [v.swap ?? v.cell, v]));
    for (let i = 0; i < 16; i++) {
      const pos = key < 4 ? i : key - 4;
      const source = p.regions[pos],
        dest = key < 4 ? key : p.regions[i];
      if (source === dest) {
        assert.ok(!opt.has(i));
        continue;
      }
      const toggle = (1 << pos) | (key < 4 ? 0 : 1 << i);
      const valid = Boolean(connected[a[source] ^ toggle] && connected[a[dest] ^ toggle]);
      assert.equal(opt.has(i), valid);
      if (!valid) continue;
      const edited = a.slice();
      edited[source] ^= toggle;
      edited[dest] ^= toggle;
      const next = masks(edited),
        row = opt.get(i);
      assert.equal(row.total.count, size[next]);
      assert.equal(row.turnover.kept.count, size[next & original]);
      assert.equal(row.turnover.gained.count, size[next & ~original]);
      assert.equal(row.turnover.lost.count, size[original & ~next]);
      if (next === original) same++;
      if (next && !original) repairs++;
      if (key >= 4) swaps++;
      total++;
    }
  }
  if (a.every((v) => size[v] === 4)) {
    const h = blank(4);
    h.field = newField(4, "stars", true);
    h.regions = p.regions.slice();
    if (hybrids % 2) h.field.allowed = [1, 3];
    const solve = (board) => {
      const labels = board.regions;
      const answers = new Set();
      for (const g of squares) {
        if (choices.some((r) => new Set(all.filter((i) => labels[i] === r).map((i) => g[i])).size !== 4))
          continue;
        for (const v of verify)
          if (
            new Set(v.map((i) => labels[i])).size === 4 &&
            v.every((i) => board.field.allowed.includes(g[i]))
          )
            answers.add(g.join("") + "-" + v.join(""));
      }
      return answers;
    };
    const before = solve(h);
    for (const anchor of all) {
      const s = surveyStarRegions(h, { anchor, connected: true, cap: 1000, protect: false, prove: true });
      assert.equal(s.current.public.count, Math.min(1000, before.size));
      assert.equal(s.current.public.capped, before.size > 1000);
      for (const row of s.options) {
        const r = solve(changeRegion(h, row));
        assert.equal(row.total.count, Math.min(1000, r.size));
        assert.equal(row.total.capped, r.size > 1000);
        const common = [...r].filter((k) => before.has(k)).length;
        if (before.size <= 1000 && r.size <= 1000) assert.equal(row.turnover.kept.count, common);
        else if (before.size && r.size) assert.equal(row.turnover, undefined);
        hchanges++;
      }
    }
    hybrids++;
  }
  if (++boards % 5000 === 0) console.log(new Date().toISOString(), boards, total, swaps, hybrids, hchanges);
}
console.log({ boards, total, same, repairs, swaps, hybrids, hchanges });
assert.equal(boards, 62741);
assert.equal(total, 2017712);
assert.equal(hybrids, 117);
assert.equal(hchanges, 1040);
