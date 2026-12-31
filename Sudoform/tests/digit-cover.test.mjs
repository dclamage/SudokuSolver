import assert from "node:assert/strict";
import test from "node:test";
import { digitCover } from "../dist/digit-cover.js";
import { Engine } from "../dist/engine.js";
import { blank, range, ruleGroup as group } from "../dist/model.js";
import { bit, compile, digit } from "../dist/rules.js";

const pairs = (i, others, kind = "palindrome") => others.map((j) => ({ kind, cells: [i, j] }));
const values = (i, ...numbers) => ({ kind: "values", cells: [i], numbers });

function board(n) {
  const p = blank(n);
  p.houses = { rows: true, columns: true, regions: false };
  const indices = range(n * n);
  p.elements = indices.slice(0, 2 * n).map((i) =>
    group(
      "any",
      pairs(
        i,
        indices.filter((j) => Math.floor(j / n) !== Math.floor(i / n) && j % n !== i % n),
      ),
    ),
  );
  return p;
}

function check(p, expected) {
  const engine = new Engine(p);
  const root = engine.root.slice();
  const plan = digitCover(p.n, root, engine.rules);
  assert.ok(plan);
  const answers = [];
  assert.equal(
    plan.search(root, 10000, (b) => answers.push(Array.from(b, digit).join(""))),
    expected.length,
  );
  assert.deepEqual(answers.sort(), expected.map((a) => a.join("")).sort());
  const masks = p.givens.map(() => 0),
    frequency = Array(p.n * p.n * 16).fill(0);
  for (const a of expected)
    a.forEach((d, i) => {
      masks[i] |= bit(d);
      frequency[i * 16 + d - 1]++;
    });
  for (const cap of [1, 2, 8, 32, 100]) {
    let checked;
    const tc = engine.trueCandidates(cap, 0, { priority: 2, checked: (r) => (checked = r) });
    assert.deepEqual(tc, { masks, frequency: frequency.map((c) => Math.min(c, cap)) });
    assert.equal(checked.count, Math.min(2, expected.length));
    assert.equal(checked.capped, expected.length > 2);
    if (expected.length) assert.ok(answers.includes(checked.solution.join("")));
  }
  // A failed probe or early exit must not poison later searches.
  const probe = root.slice();
  probe[0] = 0;
  assert.equal(
    plan.search(probe, 1, () => assert.fail()),
    0,
  );
  assert.equal(
    plan.search(root, 1, () => {}),
    Math.min(1, expected.length),
  );
  assert.equal(
    plan.search(root, 10000, () => {}),
    expected.length,
  );
}

test("Placement covers count a board once even when several alternatives match", () => {
  const p = board(4);
  const base = blank(4);
  base.houses = p.houses;
  const latin = new Engine(base).search(600, 600).samples;
  assert.equal(latin.length, 576);
  check(p, latin);
  p.elements[0] = group("any", [
    group("all", [values(0, 1, 3), group("any", pairs(0, [5, 10]))]),
    group("all", [...pairs(0, [5, 10], "unique"), values(0, 2, 4)]),
    group("all", [values(0, 3), ...pairs(0, [10])]),
  ]);
  p.elements.push({ kind: "unique", cells: [1, 6, 11, 12] }, { kind: "unique", cells: [0, 9] });
  const expected = latin.filter(
    (a) =>
      (a[0] % 2 === 1) === (a[0] === a[5] || a[0] === a[10]) &&
      new Set([a[1], a[6], a[11], a[12]]).size === 4 &&
      a[0] !== a[9],
  );
  assert.ok(expected.length);
  check(p, expected);
  p.givens[0] = p.givens[9] = 1;
  check(p, []);
});

test("Placements span all three words, including bit 31 of each full word", () => {
  for (const n of [5, 6, 7, 8, 9]) {
    const p = board(n);
    const a = range(n * n).map((i) => (((i % n) + Math.floor(i / n)) % n) + 1);
    // Only the first two symbols may trade places around their single cycle.
    p.givens = a.map((d) => (d <= 2 ? 0 : d));
    check(p, [a, a.map((d) => (d <= 2 ? 3 - d : d))]);
  }
});

test("Unsupported rules, sparse boards and very loose placement lists use the ordinary search", () => {
  const p = board(4);
  const eligible = () => digitCover(4, new Uint16Array(16).fill(15), compile(p));
  assert.ok(eligible());
  p.houses.columns = false;
  assert.equal(eligible(), undefined);
  p.houses.columns = true;
  const original = p.elements[0];
  for (const e of [
    group("any", [values(0, 1), values(1, 2)]),
    group("any", pairs(0, [6]).concat(pairs(1, [8]))),
    group("one", pairs(0, [6, 9])),
    group("any", [group("none", pairs(0, [6, 9])), values(0, 1)]),
    { kind: "sum", cells: [0, 1], value: 3 },
    p.elements[1],
  ]) {
    p.elements[0] = e;
    assert.equal(eligible(), undefined);
  }
  p.elements[0] = original;
  p.elements.pop();
  assert.equal(eligible(), undefined);
  assert.equal(digitCover(8, new Uint16Array(64).fill(255), compile(board(8))), undefined);
});
