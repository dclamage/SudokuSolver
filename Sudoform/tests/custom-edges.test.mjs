import test from "node:test";
import assert from "node:assert/strict";
import { blank, validate } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { edgesOf } from "../dist/chaos.js";
import { preset } from "../dist/recipe-presets.js";
import { bit } from "../dist/rules.js";
import { withUndecided, markerFamily, familyEdges } from "../dist/undecided.js";
import { scl } from "../dist/scene.js";
import * as edge from "../dist/edge-analysis.js";

const classic = new Engine(blank(4)).search(300, 300).samples;
const cells = [0, 1];
function stamp(label, formula, negative = false, area = "all") {
  const e = preset("dots", 4);
  return {
    ...e, label, color: "#8c2911", marks: [],
    recipe: { ...e.recipe, formula, negative, area, family: "Twins: A", mark: "text", glyph: "T" },
  };
}
const ratio = () => stamp("Twice", "b==2*a", true, "inside");
const sum = () => stamp("Mark: 5", "a+b==5");
const goal = { layer: "digits", cells: [0], mask: bit(1), mode: "every", count: 0 };
const tally = (count, cap) => ({ count: Math.min(count, cap), capped: count > cap });
const twice = (a, b) => a === b * 2 || b === a * 2;
function draft() {
  const p = blank(4);
  p.elements = [ratio(), sum()];
  const family = markerFamily(p.elements[0]);
  return withUndecided(p, family, familyEdges(p, family));
}

test("a custom mark can repair a broken negative rule without changing the existing marks", () => {
  const p = blank(4);
  p.givens = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
  const e = ratio();
  p.elements.push(e);
  for (const [i, j] of familyEdges(p, markerFamily(e)))
    if ((i || j !== 1) && twice(p.givens[i], p.givens[j])) e.marks.push([i, j]);
  validate(p);
  const kind = edge.stampKey(e);
  const before = structuredClone(p);
  const report = edge.compareEdge(p, { kind, cells, cap: 8 });
  assert.equal(report.current, 0);
  assert.deepEqual(report.options.map((r) => r.public.count), [0, 1]);
  assert.deepEqual(report.options[1].change, { kept: tally(0, 8), gained: tally(1, 8), lost: tally(0, 8) });
  assert.deepEqual(edge.surveyEdges(p, kind, 1, false).filter((r) => r.status !== "none"), [{ cells, status: "unique" }]);
  const q = validate(edge.editEdge(p, kind, [1, 0], 1));
  assert.equal(q.elements.length, 1);
  assert.deepEqual(q.elements[0].marks.at(-1), cells);
  assert.equal(edge.editEdge(q, kind, cells, 1), q);
  assert.deepEqual(edge.editEdge(q, kind, cells, 0), p);
  assert.deepEqual(p, before);
  assert.throws(() => edge.editEdge(p, "mark:missing", cells, 1), /mark/i);
  assert.throws(() => edge.editEdge(p, kind, cells, 2), /marker/);
  assert.throws(() => edge.editEdge(p, kind, [3, 4], 1), /adjacent/);
});

test("mark, blank and undecided compare capped public and private counts against independent enumeration", () => {
  const p = draft();
  p.intentions = [goal];
  const kind = edge.stampKey(p.elements[0]);
  const before = structuredClone(p);
  for (const cap of [1, 8, 1000]) {
    const report = edge.compareEdge(p, { kind, cells, cap });
    assert.equal(report.current, -1);
    assert.deepEqual(report.options.map((x) => x.value), [-1, 0, 1]);
    for (const row of report.options) {
      const matches = classic.filter(([a, b]) => row.value < 0 || twice(a, b) === !!row.value);
      assert.deepEqual(row.public, tally(matches.length, cap));
      assert.deepEqual(row.joint, tally(matches.filter(([a]) => a === 1).length, cap));
      if (row.value >= 0) {
        assert.deepEqual(row.change, {
          kept: row.public,
          gained: tally(0, cap),
          lost: tally(classic.length - matches.length, cap),
        });
        const q = validate(edge.editEdge(p, kind, cells, row.value));
        assert.equal(q.undecided[0].edges.length, 15);
        assert.equal(edge.edgeValue(q, kind, cells), row.value);
        assert.equal(q.elements[0].marks.length, row.value);
      }
    }
  }
  const blankEdge = edge.editEdge(p, kind, cells, 0);
  for (const cap of [1, 1000]) {
    const r = edge.compareEdge(blankEdge, { kind, cells, cap }).options[1];
    assert.deepEqual(r.change, { kept: tally(0, cap), gained: r.public, lost: tally(192, cap) });
  }
  assert.deepEqual(p, before);
});

test("sibling custom marks cover each other's negatives and preview the authored symbol", () => {
  const p = draft();
  const [a, b] = p.elements.map(edge.stampKey);
  const q = edge.editEdge(p, a, cells, 0);
  const next = validate(edge.editEdge(q, b, cells, 1));
  assert.equal(edge.otherClue(next, a, cells), b);
  assert.equal(edge.edgeValue(next, b, cells), 1);
  assert.equal(edge.edgeValue(next, a, cells, b), edge.replacing);
  const after = edge.editEdge(next, a, cells, 1, b);
  assert.deepEqual(after, edge.editEdge(p, a, cells, 1));
  assert.equal(edge.otherClue(after, b, cells), a);
  assert.equal(new Engine(after).search(500).count, classic.filter(([x, y]) => twice(x, y)).length);
  const swap = edge.compareEdge(next, { kind: a, replace: b, cells, cap: 1000 });
  assert.equal(swap.options[0].public.count, classic.filter(([x, y]) => x + y === 5).length);
  assert.equal(swap.options[2].change.kept.count, 0);
  const stacked = validate(edge.editEdge(next, a, cells, 1));
  assert.equal(edge.otherClue(stacked, "dot", cells), undefined);
  assert.equal(new Engine(stacked).search().count, 0);
  const outside = edge.editEdge(after, a, [1, 2], 1);
  assert.equal(outside.undecided[0].edges.length, 15);
  assert.equal(edge.edgeValue(outside, a, [1, 2]), 1);
  const noDraft = { ...after, undecided: undefined };
  const data = scl(noDraft);
  assert.ok(data.overlays.some((o) => o.text === "T" && o.color === "#8c2911"));
  assert.equal(edge.editEdge(noDraft, a, cells, 0).elements[0].marks.length, 0);
});

test("custom maps use the graph overrides, goals and original grid even with shared negative coverage", () => {
  for (const negative of [true, false]) {
    const p = negative ? draft() : blank(4);
    const marker = sum();
    marker.recipe.overrides = [1 * 256 + 2, -(2 * 256 + 3)];
    if (negative) p.elements[1] = marker;
    else p.elements.push(marker);
    p.intentions = [goal];
    p.givens[4] = 4;
    validate(p);
    for (const protect of [true, false]) {
      const rows = edge.surveyEdges(p, edge.stampKey(marker), 1, protect);
      assert.equal(rows.length, edgesOf(4).length);
      for (const { cells: [i, j], status } of rows) {
        const expected = classic.filter((s) => s[4] === 4 &&
          Math.min(s[i], s[j]) === 1 && [2, 4].includes(Math.max(s[i], s[j])));
        const conflict = protect && !expected.some((s) => s[0] === 1);
        assert.equal(status, !expected.length ? "none" : conflict ? "conflict" : expected.length === 1 ? "unique" : "multiple");
      }
    }
  }
});

test("replacing an earlier standard clue finds the same named custom definition after indexes shift", () => {
  const p = blank(4);
  const clue = sum();
  p.elements = [{ kind: "dot", cells, value: 2 }, clue];
  const kind = edge.stampKey(clue);
  const q = validate(edge.editEdge(p, kind, [1, 0], 1, "dot"));
  assert.deepEqual(q.elements, [{ ...clue, marks: [cells] }]);
  const next = edge.editEdge(q, "less", cells, 2, kind);
  assert.deepEqual(next.elements, [clue, { kind: "less", cells: [1, 0] }]);
  assert.equal(edge.otherClue(next, kind, cells), "less");
  assert.deepEqual(edge.surveyEdges(p, kind, 1, false, undefined, "dot"), [{ cells, status: "multiple" }]);
  assert.throws(() => edge.editEdge(next, kind, cells, 1, "dot"), /replace/);
});
