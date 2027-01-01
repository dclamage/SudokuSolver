import assert from "node:assert/strict";
import { scene } from "../dist/scene.js";
import test from "node:test";
import { colorFacts, colorGroups, digitList } from "../dist/color-facts.js";
import { Engine } from "../dist/engine.js";
import { blank, validate, range, symbol } from "../dist/model.js";
import { settingExamples } from "../dist/setting-examples.js";

const example = () => validate(settingExamples.find((e) => e.tool === "coloring").make());
test("A fully labeled grid has 45 known parities and no fixed digit before one Little Killer", () => {
  const p = example();
  const input = structuredClone(p);
  const engine = new Engine(p);
  const solutions = engine.search(9, 9);
  assert.equal(solutions.count, 8);
  const data = engine.trueCandidates(1),
    before = structuredClone(data);
  const groups = colorGroups(9, "parity");
  const view = colorFacts(p, data, groups);
  assert.equal(view.known, 45);
  assert.equal(view.fixed, 0);
  assert.equal(view.category.filter((c) => c === 0).length, 27);
  assert.equal(view.category.filter((c) => c === 1).length, 18);
  for (const i of range(81)) {
    const values = new Set(solutions.samples.map((row) => row[i]));
    assert.equal(digitList(view.members[i].mask), Array.from(values).sort().join(""));
    assert.equal(view.members[i].cells.length, 9);
    const classes = new Set(Array.from(values, (d) => (d % 2 === 1 ? 0 : 1)));
    assert.equal(view.category[i], classes.size === 1 ? [...classes][0] : -1);
  }
  assert.deepEqual(data, before);
  assert.deepEqual(p, input);
  const cells = [4, 12, 20, 28, 36];
  assert.equal(cells.map((i) => view.members[i].labels[0]).join(""), "EGICE");
  const total = (row) => cells.reduce((s, i) => s + row[i], 0);
  const even = solutions.samples.filter((row) => total(row) % 2 === 0);
  assert.equal(even.length, 4);
  for (const i of range(81)) assert.ok(even.every((row) => row[i] % 2 === even[0][i] % 2));
  p.elements.push({ kind: "little", value: 28, cells });
  const after = new Engine(validate(p));
  const result = after.search(2);
  assert.equal(result.count, 1);
  assert.equal(result.solution.slice(0, 9).join(""), "432156789");
  const resolved = colorFacts(p, after.trueCandidates(1), groups);
  assert.equal(resolved.fixed, 81);
  assert.equal(resolved.known, 81);
});

test("Only explicit clone links merge labels, including transitive overlaps", () => {
  const p = blank(4);
  p.elements = [
    { kind: "clone", cells: [0, 6], label: "A" },
    { kind: "clone", cells: [6, 9], label: "B" },
    { kind: "clone", cells: [1, 7], label: "C" },
  ];
  const groups = colorGroups(4, "parity");
  const data = { masks: Array(16).fill(15) };
  data.masks[0] = 7;
  data.masks[9] = 13;
  const view = colorFacts(validate(p), data, groups);
  assert.equal(view.known, 3);
  assert.deepEqual(view.members[6], { cells: [0, 6, 9], labels: ["A", "B"], mask: 5 });
  const shared = scene(4, p.elements).overlays.filter(({ center: [y, x] }) => Math.floor(y) === 1 && Math.floor(x) === 2);
  assert.deepEqual(shared.map((m) => m.text), ["A", "B"]);
  assert.ok(shared[0].center[1] < shared[1].center[1]);
  assert.ok(shared.every((m) => m.center[0] < 1.25));
  assert.notEqual(view.members[1], view.members[0]);
  assert.equal(view.category[7], -1);
  assert.throws(() => colorFacts(p, { ...data, pending: [1] }, groups), /confirmed/);
  data.masks[6] = 2;
  assert.throws(() => colorFacts(p, data, groups), /no shared/);
  data.masks[6] = 0;
  assert.throws(() => colorFacts(p, data, groups), /No solution/);
});

test("Built-in and personal groups partition all symbols once", () => {
  for (const n of range(13).map((i) => i + 4)) {
    const digits = range(n)
      .map((i) => symbol(i + 1))
      .join("");
    for (const kind of ["parity", "mod3", "prime", ...(n % 3 ? [] : ["thirds"])]) {
      const groups = colorGroups(n, kind);
      const text = groups.map((g) => digitList(g.mask)).join(" / ");
      assert.equal(text.replaceAll(" / ", "").split("").sort().join(""), digits);
      assert.deepEqual(
        colorGroups(n, "custom", text.toLowerCase()).map((g) => g.mask),
        groups.map((g) => g.mask),
      );
    }
  }
  for (const value of ["", "123/", "1234", "12/2/4", "12/345", "1/23/", "12//34", "12/3A"])
    assert.throws(() => colorGroups(4, "custom", value));
});
