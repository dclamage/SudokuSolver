// Enumerate Latin squares directly, with and without extra houses, and
// compare every possible arrangement of positive and negative knight clues.
import assert from "node:assert/strict";
import { digitCover } from "../dist/digit-cover.js";
import { blank, range, ruleGroup } from "../dist/model.js";
import { compile, compileElement, digit } from "../dist/rules.js";

const p = blank(4);
p.houses = { rows: true, columns: true, regions: false };
const cells = range(16);
const neighbors = cells.map((i) =>
  cells.filter((j) => Math.abs((i >> 2) - (j >> 2)) * Math.abs((i % 4) - (j % 4)) === 2),
);
const options = neighbors.map((list, i) => {
  const same = ruleGroup(
    "any",
    list.map((j) => ({ kind: "palindrome", cells: [i, j] })),
  );
  const different = ruleGroup(
    "all",
    list.map((j) => ({ kind: "unique", cells: [i, j] })),
  );
  const withDigit = (d, condition) =>
    ruleGroup("all", [{ kind: "values", cells: [i], numbers: [d] }, condition]);
  return [false, true].map((positive) => {
    // The marked digit must do the opposite of the other three digits.
    const e = ruleGroup(
      "any",
      [1, 2, 3, 4].map((d) => withDigit(d, (d === 1 + (i % 4)) === positive ? same : different)),
    );
    const rules = compileElement(p, e, true);
    assert.equal(rules.length, 1);
    return rules[0];
  });
});
const squares = [];
const grid = [];
function visit(i) {
  if (i === 16) {
    let mask = 0;
    for (const j of cells) {
      const hit = neighbors[j].some((k) => grid[k] === grid[j]);
      if ((grid[j] === 1 + (j % 4)) === hit) mask |= 1 << j;
    }
    squares.push([mask, grid.slice()]);
    return;
  }
  next: for (let d = 1; d <= 4; d++) {
    for (let j = 0; j < i; j++) if ((i >> 2 === j >> 2 || i % 4 === j % 4) && grid[j] === d) continue next;
    grid[i] = d;
    visit(i + 1);
  }
}
visit(0);
assert.equal(squares.length, 576);
const root = new Uint16Array(16).fill(15);
let checked = 0,
  valid = 0;
for (const units of [
  [],
  [
    [0, 1, 4, 5],
    [2, 3, 6, 7],
    [8, 9, 12, 13],
    [10, 11, 14, 15],
  ],
  [
    [1, 6, 11, 12],
    [0, 9],
  ],
]) {
  p.elements = units.map((cells) => ({ kind: "unique", cells }));
  const houses = compile(p);
  const reference = new Map();
  for (const [mask, a] of squares) {
    if (units.some((u) => new Set(u.map((i) => a[i])).size !== u.length)) continue;
    if (!reference.has(mask)) reference.set(mask, []);
    reference.get(mask).push(a.join(""));
  }
  valid += reference.size;
  for (let mask = 0; mask < 65536; mask++) {
    const rules = houses.concat(cells.map((i) => options[i][(mask >> i) & 1]));
    const plan = digitCover(4, root, rules);
    assert.ok(plan);
    const expected = reference.get(mask) ?? [],
      found = [];
    assert.equal(
      plan.search(root, 577, (b) => found.push(Array.from(b, digit).join(""))),
      expected.length,
    );
    assert.deepEqual(found.sort(), expected.sort());
    checked++;
  }
}
console.log({ checked, valid, empty: checked - valid });
