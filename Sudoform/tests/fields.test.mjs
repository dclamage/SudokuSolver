import test from "node:test";
import assert from "node:assert/strict";
import { blank, validate } from "../dist/model.js";
import { newField } from "../dist/fields.js";
import { Engine } from "../dist/engine.js";
import { makeUnique, impact } from "../dist/impact.js";

function puzzle(kind, digits = false, n = 4) {
  const p = blank(n);
  p.field = newField(n, kind, digits);
  if (!digits) p.houses = { rows: false, columns: false, regions: false };
  return validate(p);
}
function compareAll(p, expected) {
  const e = new Engine(validate(p));
  const search = e.search(10000, 10000);
  assert.equal(search.capped, false);
  assert.deepEqual(search.samples.map((a) => a.join("")).sort(), expected.slice().sort());
  const { masks, frequency } = e.trueCandidates(10000);
  for (let i = 0; i < masks.length; i++) {
    let mask = 0;
    for (let d = 1; d <= p.n; d++) {
      const count = expected.filter((sol) => Number(sol[i]) === d).length;
      if (count) mask |= 1 << (d - 1);
      assert.equal(frequency[i * 16 + d - 1], count);
    }
    assert.equal(masks[i], mask);
  }
  assert.deepEqual(e.trueCandidates(1).masks, masks);
  assert.equal(
    [0, 1, 2].reduce((n, id) => n + e.countPart(10000, id, 3).count, 0),
    expected.length,
  );
}
test("Star Battle counts standalone layouts and joint digit-layout answers", () => {
  const p = puzzle("stars");
  const layouts = ["2122222112222212", "2212122222212122"];
  compareAll(p, layouts);
  const hybrid = puzzle("stars", true);
  hybrid.field.allowed = [1, 3];
  const grids = new Engine(blank(4)).search(300, 300).samples;
  const expected = grids.flatMap((g) =>
    layouts.filter((l) => g.every((d, i) => l[i] === "2" || d % 2)).map((l) => g.join("") + l),
  );
  assert.equal(expected.length, 104);
  assert.equal(new Set(expected.map((s) => s.slice(0, 16))).size, 100);
  compareAll(hybrid, expected);
  hybrid.givens = Array.from("2134342112434312", Number);
  compareAll(
    hybrid,
    layouts.map((l) => hybrid.givens.join("") + l),
  );
  assert.throws(() => makeUnique(hybrid), /layouts/);
  assert.equal(impact(hybrid, { kind: "dot", value: 1, cells: [] }, 2, false).base, 2);
  hybrid.field.clues[1] = 1;
  compareAll(hybrid, [hybrid.givens.join("") + layouts[0]]);
  hybrid.field.clues[2] = 1;
  compareAll(hybrid, []);
  p.regions.fill(0);
  assert.equal(new Engine(p).search().count, 0);
  p.field.regions = false;
  compareAll(p, layouts);
});
test("Yin-Yang counts have no phantom digit choices, independent even on equal digits", () => {
  const p = puzzle("yin");
  const e = new Engine(p);
  assert.equal(e.search(100).count, 96);
  const q = puzzle("yin", true);
  q.houses = p.houses;
  q.givens.fill(1);
  assert.equal(new Engine(q).search(100).count, 96);
  q.field.allowed = [2];
  assert.equal(new Engine(q).search(100).count, 0);
});
// Independently inspect every 4×4 coloring as an induced graph. Use
// flood-fill only on completed boards, without the solver's propagation.
const cells = Array.from({ length: 16 }, (_, i) => i);
const neighbors = cells.map((i) =>
  cells.filter((j) => Math.abs((i % 4) - (j % 4)) + Math.abs((i >> 2) - (j >> 2)) === 1),
);
function components(indices) {
  const left = new Set(indices),
    groups = [];
  while (left.size) {
    const group = [left.values().next().value];
    left.delete(group[0]);
    for (const i of group) for (const j of neighbors[i]) if (left.delete(j)) group.push(j);
    groups.push(group);
  }
  return groups;
}
function paths() {
  const results = [];
  for (let mask = 1; mask < 65535; mask++) {
    const body = cells.filter((i) => mask & (1 << i));
    const degree = (i) => neighbors[i].filter((j) => mask & (1 << j)).length;
    if (body.some((i) => degree(i) > 2 || degree(i) === 0)) continue;
    const ends = body.filter((i) => degree(i) === 1);
    if (ends.length !== 2 || components(body).length !== 1) continue;
    const eggs = components(cells.filter((i) => !body.includes(i)));
    if (eggs.some((e) => e.length > 4)) continue;
    const layout = cells.map((i) => (body.includes(i) ? 1 : 2)).join("");
    const sizes = eggs.map((g) => g.length).sort();
    results.push({ layout, sizes, ends, eggs });
  }
  return results;
}
test("every 4×4 snake inventory, repeated sizes, endpoints, merging fragments and Sudoku eggs", () => {
  const all = paths();
  const inventories = new Set(all.map((x) => x.sizes.join("")));
  inventories.add("123");
  const grids = new Engine(blank(4)).search(300, 300).samples;
  for (const key of inventories) {
    const valid = all.filter((x) => x.sizes.join("") === key);
    const p = puzzle("snake");
    p.field.sizes = Array.from(key, Number);
    compareAll(
      p,
      valid.map((s) => s.layout),
    );
    if (!valid.length) continue;
    const { eggs, ends } = valid[0];
    const egg = eggs.find((g) => g.length > 1) ?? eggs[0];
    p.field.clues[ends[0]] = 3;
    p.field.clues[egg[0]] = egg.length + 3;
    p.field.clues[egg.at(-1)] = egg.length + 3;
    compareAll(
      p,
      valid
        .filter(
          (s) =>
            s.ends.includes(ends[0]) &&
            [egg[0], egg.at(-1)].every((i) => s.eggs.some((g) => g.includes(i) && g.length === egg.length)),
        )
        .map((s) => s.layout),
    );
    const q = puzzle("snake", true);
    q.field.sizes = p.field.sizes;
    const joint = valid.flatMap(({ eggs, layout }) =>
      grids
        .filter((g) =>
          eggs.every((egg) =>
            egg
              .map((i) => g[i])
              .sort()
              .every((d, i) => d === i + 1),
          ),
        )
        .map((g) => g.join("") + layout),
    );
    compareAll(q, joint);
  }
});
test("9×9 Snake Egg inventory constrains the snake, without assuming uniqueness on a free grid", () => {
  const p = puzzle("snake", true, 9);
  p.givens = Array.from(
    "268974351731256489594138726473562918659817234812493567985341672146725893327689145",
    Number,
  );
  const e = new Engine(p);
  const b = e.root.slice();
  assert.ok(e.propagate(b));
  for (let i = 0; i < 81; i++) if (p.givens[i] === 9) assert.equal(b[i + 81], 1);
  const s = e.search(1).solution;
  const snake = s.slice(0, 81).filter((_, i) => s[i + 81] === 1);
  assert.equal(snake.length, 45);
  assert.equal(
    snake.reduce((a, b) => a + b, 0),
    285,
  );
  for (let d = 1; d <= 9; d++) assert.equal(snake.filter((v) => v === d).length, d);
  const q = puzzle("snake", true);
  q.houses = { rows: false, columns: false, regions: false };
  q.field.clues = Array.from("1112121212122112", Number);
  // Assign 1..k to each egg and 1 everywhere else.
  q.givens.fill(1);
  for (const egg of components(cells.filter((i) => q.field.clues[i] === 2)))
    egg.forEach((i, j) => (q.givens[i] = j + 1));
  assert.equal(new Engine(q).search().count, 1);
});
test("invalid layout settings and ignored digit restrictions are rejected at import", () => {
  for (const f of [
    null,
    {},
    { kind: "unknown" },
    { ...newField(4, "stars"), count: 0 },
    { ...newField(4, "snake"), sizes: [4, 4, 4, 4] },
    { ...newField(4, "yin"), allowed: [] },
  ])
    assert.throws(() => validate({ ...puzzle("stars"), field: f }));
  const p = puzzle("snake");
  p.field.clues.fill(3);
  assert.throws(() => validate(p), /two ends/);
  assert.throws(() => validate({ ...blank(4), field: newField(4, "stars") }), /digit grid/);
});
