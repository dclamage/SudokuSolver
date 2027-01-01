import assert from "node:assert/strict";
import test from "node:test";
import { Engine } from "../dist/engine.js";
import { blank, validate, range } from "../dist/model.js";
import { fieldDescription } from "../dist/fields.js";
import { countSteps } from "../dist/hybrid-logic.js";
import { presetColors, toggleColor } from "../dist/count-colors.js";
import { editCount, crossCreek } from "../dist/puzzle-types.js";
import { hybridCreekExample, typePuzzle } from "../dist/type-library.js";
import { compareRoom } from "../dist/room-survey.js";
import { setTip, tipFor } from "../dist/count-logic.js";
import { scl } from "../dist/scene.js";

// Enumerate digit grids and shade each permitted occurrence independently.
const sudokus = [];
function extend(board) {
  const i = board.length;
  if (i === 16) {
    sudokus.push(board);
    return;
  }
  const r = i >> 2,
    c = i % 4;
  for (let d = 1; d <= 4; d++) {
    if (
      board.some(
        (v, j) => v === d && (j >> 2 === r || j % 4 === c || (j >> 3 === i >> 3 && (j & 2) === (i & 2))),
      )
    )
      continue;
    extend([...board, d]);
  }
}
extend([]);
const odd = { dark: [1, 3], light: [2, 4] };
const loose = { dark: [1, 2, 3], light: [2, 4] };
function enumerate(colors) {
  const all = [];
  for (const digits of sudokus) {
    function add(t) {
      const i = t.length;
      if (i === 16) {
        all.push([...digits, ...t]);
        return;
      }
      if (colors.dark.includes(digits[i])) add([...t, 1]);
      if (colors.light.includes(digits[i])) add([...t, 2]);
    }
    add([]);
  }
  return all;
}
const exact = enumerate(odd),
  flexible = enumerate(loose);
const totals = [
  [17, [9, 10, 13, 14], 1],
  [29, [0, 5, 8], 2],
  [33, [4, 9, 12], 2],
];
const fits = (q, a, at = -1, after = -1) =>
  q.givens.every((d, i) => !d || d === a[i]) &&
  q.field.clues.every((v, i) => !v || v === a[16 + i]) &&
  totals.every(([id, area, tone]) => {
    const target = id === at ? after : q.field.counts[id];
    return target === -1 || target === area.filter((i) => a[16 + i] === tone).length;
  });
const distinct = (a, id) =>
  id === "digits" ? a.slice(0, 16).join("") : id === "layout" ? a.slice(16).join("") : a.join("");

test("Hybrid counts and every projected replacement agree with independent Sudoku and shading enumeration", () => {
  assert.equal(sudokus.length, 288);
  assert.equal(flexible.length, 4608);
  for (const [colors, oracle] of [
    [odd, exact],
    [loose, flexible],
  ]) {
    const p = hybridCreekExample();
    p.field.allowed = colors;
    const before = structuredClone(p);
    for (const group of ["all", "layout", "digits"]) {
      const ok = oracle.filter((a) => fits(p, a));
      const engine = new Engine(validate(p), undefined, group === "all" ? undefined : [group]);
      const search = engine.search(10000, 10000);
      const expected = new Set(ok.map((a) => distinct(a, group)));
      assert.equal(search.count, expected.size);
      assert.deepEqual(new Set(search.samples.map((a) => distinct(a, group))), expected);
      for (const [at] of totals) {
        for (const cap of [1, 8, 10000]) {
          for (const row of compareRoom(p, at, cap, true, undefined, group)) {
            const possible = new Set(
              oracle.filter((a) => fits(p, a, at, row.after)).map((a) => distinct(a, group)),
            );
            assert.equal(row.count, Math.min(cap, possible.size));
            assert.equal(row.capped, possible.size > cap);
          }
        }
      }
    }
    assert.deepEqual(p, before);
  }
  const p = hybridCreekExample();
  const counts = (id) => compareRoom(p, 17, 8, true, undefined, id).map((r) => r.count);
  assert.deepEqual(counts("all"), [7, 4, 2, 1, 0, 0]);
  assert.deepEqual(counts("layout"), [4, 1, 2, 1, 0, 0]);
  const description = fieldDescription(p.field, 4);
  assert.match(description, /1, 3 are dark.*2, 4 are light/);
  assert.match(JSON.stringify(scl(p)), /1, 3 are dark/);
});

test("A single digit answer can support every count through different layout witnesses", () => {
  const q = typePuzzle(crossCreek, 4, "sudoku");
  q.givens = sudokus[0];
  const rows = compareRoom(validate(q), 6, 1, true, undefined, "digits");
  assert.deepEqual(
    rows.map((r) => r.after),
    [-1, 0, 1, 2, 3, 4],
  );
  assert.ok(rows.every((r) => r.count === 1 && !r.capped));
  q.intentions = [{ cells: [0, 1, 4, 5], mask: 1, layer: "layout", mode: "every", count: 0 }];
  assert.deepEqual(
    compareRoom(q, 6, 1, true, undefined, "digits").map((r) => r.intended),
    [true, false, false, false, false, true],
  );
  const single = typePuzzle(crossCreek, 4);
  assert.throws(() => compareRoom(single, 6, 1, false, undefined, "digits"));
});

test("The guided hybrid example solves through digit colors, two-way overlaps and singles", () => {
  const q = hybridCreekExample();
  const expected = exact.filter((a) => fits(q, a));
  assert.equal(expected.length, 1);
  let placed = 0;
  for (let i = 0; i < 25; i++) {
    const m = countSteps(q)[0];
    assert.ok(m);
    if (i === 1) {
      assert.equal(m.derived.label, "Column 1");
      assert.deepEqual(m.anchors, [29]);
      assert.deepEqual(m.dark, [12]);
      assert.match(m.reason, /smaller count are shared/);
      assert.doesNotMatch(m.reason, /allows at most 2/);
      setTip(q.field, m, "Count the column.");
      const copy = validate(JSON.parse(JSON.stringify(q)));
      assert.equal(tipFor(copy.field, countSteps(copy)[0]), "Count the column.");
      copy.field.allowed = loose;
      assert.equal(
        countSteps(copy).some((x) => tipFor(copy.field, x)),
        false,
      );
      editCount(copy.field, 29, 2);
      assert.deepEqual(
        copy.field.tips.map((t) => t.text),
        ["Hint 0"],
      );
    }
    setTip(q.field, m, "Hint " + i);
    assert.equal(tipFor(q.field, m), "Hint " + i);
    validate(q);
    if (m.place) {
      q.givens[m.place.cell] = m.place.digit;
      placed++;
    }
    for (const i of m.dark) q.field.clues[i] = 1;
    for (const i of m.light) q.field.clues[i] = 2;
  }
  assert.equal(placed, 13);
  assert.deepEqual(countSteps(q), []);
  assert.deepEqual([...q.givens, ...q.field.clues], expected[0]);
  assert.doesNotMatch(JSON.stringify(scl(q)), /Hint 1/);
});

test("Every listed step is true across all completions of 288 partial hybrids, including ambiguous colors", () => {
  const p = typePuzzle(crossCreek, 4, "sudoku");
  let checked = 0;
  for (let trial = 0; trial < 288; trial++) {
    const collection = trial % 2 ? exact : flexible;
    const a = collection[(trial * 317 + 5) % collection.length];
    const q = structuredClone(p);
    q.field.allowed = trial % 2 ? odd : loose;
    for (let i = 0; i < 16; i++) {
      if ((i * 37 + trial) % 7 <= 1) q.givens[i] = a[i];
      if ((i * 31 + trial) % 11 <= 2) q.field.clues[i] = a[16 + i];
    }
    for (const [id, area, tone] of totals)
      if ((id + trial) % 3 !== 0) q.field.counts[id] = area.filter((i) => a[i + 16] === tone).length;
    const ok = collection.filter((v) => fits(q, v));
    assert.ok(ok.length);
    const moves = countSteps(q);
    for (const m of moves) {
      checked++;
      if (m.place) assert.ok(ok.every((v) => v[m.place.cell] === m.place.digit));
      for (const i of m.dark) assert.ok(ok.every((v) => v[16 + i] === 1));
      for (const i of m.light) assert.ok(ok.every((v) => v[16 + i] === 2));
    }
    const engine = new Engine(validate(q));
    assert.equal(engine.search(10000).count, ok.length);
    if (trial % 17 === 0) {
      const { frequency } = engine.trueCandidates(2);
      for (const i of range(32))
        for (const k of range(i < 16 ? 4 : 2))
          assert.equal(frequency[16 * i + k], Math.min(2, ok.filter((v) => v[i] === k + 1).length));
    }
  }
  assert.ok(checked > 1000);
});

test("Free digits have no Sudoku quotas and adding a layout keeps all original rules and givens", () => {
  const base = blank(4);
  base.title = "Free digits";
  base.houses = { rows: false, columns: false, regions: false };
  base.regions.fill(0);
  base.givens.fill(1);
  const q = typePuzzle(crossCreek, 4, base);
  q.field.allowed = odd;
  assert.equal(new Engine(validate(q)).search(2).count, 1);
  assert.equal(countSteps(q).length, 1);
  assert.equal(countSteps(q)[0].dark.length, 16);
  assert.equal(q.title, base.title);
  assert.deepEqual(q.givens, base.givens);
  assert.equal(base.field, undefined);
  assert.throws(() => typePuzzle(crossCreek, 4, q));
  assert.throws(() => typePuzzle(crossCreek, 6, base));
  assert.throws(() => typePuzzle(crossCreek, 4, { ...base, fill: {} }));
  for (const allowed of [
    null,
    {},
    { dark: [1, 1, 3], light: [2, 4] },
    { dark: [1, 3], light: [2] },
    { dark: [], light: [1, 2, 3, 4] },
  ]) {
    q.field.allowed = allowed;
    assert.throws(() => validate(q));
  }
  assert.deepEqual(presetColors(4, "Odd"), odd);
  assert.deepEqual(toggleColor(4, odd, "dark", 2), loose);
  assert.deepEqual(toggleColor(4, loose, "light", 2), { dark: [1, 2, 3], light: [4] });
  assert.deepEqual(toggleColor(4, odd, "dark", 1), { dark: [3], light: [1, 2, 4] });
  assert.throws(() => toggleColor(4, { dark: [3], light: [1, 2, 4] }, "dark", 3));
});
