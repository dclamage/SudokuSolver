import assert from "node:assert/strict";
import test from "node:test";
import { Engine } from "../dist/engine.js";
import { blank, range, ruleGroup, validate } from "../dist/model.js";
import { bit } from "../dist/rules.js";
import { generateMachine } from "../dist/formula.js";
import { segmentCounts } from "../dist/segment-counts.js";

const path = range(8),
  cuts = [2, 4, 6];
function rule(next, accept) {
  return {
    kind: "machine",
    label: "Cage",
    description: "Read the segments.",
    cells: path,
    cuts,
    machine: generateMachine({ start: "0", next, accept }, 4, "symbol"),
  };
}
function permitted(a, b) {
  const good = `(s==${a}||s==${b})`;
  return rule(`d==0?${good}?0:-1:s+d>7?-1:s+d`, good);
}
function count(total, target) {
  // Carry finished matches in the tens, the new total in the ones.
  const done = `(s/10+(s%10==${total}))`;
  return rule(`d==0?${done}>${target}?-1:10*${done}:s%10+d>7?-1:s+d`, `${done}==${target}`);
}
const option = (a, b, k) => ruleGroup("all", [permitted(a, b), count(a, k), count(b, 4 - k)]);
const branches = [option(3, 7, 2), option(4, 6, 2)];
function fits(a) {
  const sums = [0, 2, 4, 6]
    .map((i) => a[i] + a[i + 1])
    .sort()
    .join(",");
  return sums === "3,3,7,7" || sums === "4,4,6,6";
}

test("shared cage count alternatives keep one vote per answer and exact candidate counts", () => {
  const p = validate({ ...blank(4), elements: [ruleGroup("any", branches)] });
  assert.ok(segmentCounts(p, branches));
  const expected = new Engine(blank(4)).search(300, 300).samples.filter(fits);
  assert.ok(expected.length > 0 && expected.length < 288);
  const e = new Engine(p);
  assert.deepEqual(new Set(e.search(300, 300).samples.map(String)), new Set(expected.map(String)));
  for (const cap of [1, 8, 128]) {
    const result = e.trueCandidates(cap);
    for (let i = 0; i < 16; i++)
      for (let d = 1; d <= 4; d++)
        assert.equal(
          result.frequency[i * 16 + d - 1],
          Math.min(cap, expected.filter((a) => a[i] === d).length),
        );
  }
});

test("a category cannot use cages already needed by another total, even across restored domains", () => {
  const r = segmentCounts(blank(4), branches);
  const pairs = [];
  for (let a = 1; a <= 4; a++) for (let b = 1; b <= 4; b++) if (a !== b) pairs.push([a, b]);
  const legal = [];
  for (const a of pairs)
    for (const b of pairs)
      for (const c of pairs)
        for (const d of pairs) {
          const word = [...a, ...b, ...c, ...d];
          if (fits(word)) legal.push(word.map(bit));
        }
  const input = new Uint16Array(8),
    expect = input.slice();
  let seed = 2222;
  for (let i = 0; i < 1500; i++) {
    for (let j = 0; j < 8; j++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      if (!i || !(seed & 3)) input[j] = 1 + (seed % 15);
    }
    expect.fill(0);
    for (const row of legal)
      if (row.every((d, j) => d & input[j])) for (let j = 0; j < 8; j++) expect[j] |= row[j];
    assert.equal(r.filter(input), !!expect[0]);
    if (expect[0]) assert.deepEqual(input, expect);
  }
});

test("unproved order, quota, boundary and uniqueness assumptions retain ordinary machine filters", () => {
  const p = blank(4);
  const wrongCount = rule("0", "1");
  const ordered = rule("d==0?0:d", "s==2");
  for (const bad of [wrongCount, ordered]) {
    const changed = structuredClone(branches);
    changed[0].group.children[1] = bad;
    assert.equal(segmentCounts(p, changed), undefined);
  }
  const reset = structuredClone(branches);
  reset[0].group.children[0].machine.boundary = "restart";
  assert.equal(segmentCounts(p, reset), undefined);
  const reordered = structuredClone(branches);
  reordered[0].group.children[1].cells = path.toReversed();
  assert.equal(segmentCounts(p, reordered), undefined);
  p.houses = { rows: false, columns: false, regions: false };
  assert.equal(segmentCounts(p, branches), undefined);
  p.elements = [
    { kind: "unique", cells: path.slice(0, 4) },
    { kind: "unique", cells: path.slice(4) },
  ];
  assert.ok(segmentCounts(p, branches));
});
