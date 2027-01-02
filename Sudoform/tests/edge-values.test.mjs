import assert from "node:assert/strict";
import test from "node:test";
import { blank, validate } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { edgesOf } from "../dist/chaos.js";
import { compareEdge, edgeValue, editEdge, edgeValues, surveyEdges } from "../dist/edge-analysis.js";
import { withUndecided, openCount } from "../dist/undecided.js";

const digits = new Engine(blank(4)).search(300, 300).samples;
const types = ["difference", "ratio", "less"];
const match = (kind, v, a, b) =>
  !v ||
  (kind === "difference"
    ? Math.abs(a - b) === v
    : kind === "ratio"
      ? a === b * v || b === a * v
      : v === 1
        ? a < b
        : a > b);
const tally = (n, cap) => ({ count: Math.min(cap, n), capped: n > cap });
const compatible = (p, kind, v, [i, j], mask = 0) =>
  digits.filter((a) => match(kind, v, a[i], a[j]) && (!mask || a[0] === 1));
const full = (p, cells, kind) => {
  const entries = compareEdge(p, { kind, cells, cap: 1000, prove: true }).options;
  for (const e of entries) {
    const q = editEdge(p, kind, cells, e.value);
    validate(q);
    const enumerate = (t) => new Set(new Engine(t).search(1000, 1000).samples.map(String));
    const before = enumerate(p),
      after = enumerate(q);
    const common = [...after].filter((x) => before.has(x)).length;
    assert.deepEqual(e.public, tally(after.size, 1000));
    if (e.change)
      assert.deepEqual(e.change, {
        kept: tally(common, 1000),
        gained: tally(after.size - common, 1000),
        lost: tally(before.size - common, 1000),
      });
  }
};
test("An inequality keeps its physical direction when the input pair is reversed", () => {
  const p = blank(4);
  const a = editEdge(p, "less", [4, 0], 1);
  assert.deepEqual(a.elements, [{ kind: "less", cells: [0, 4] }]);
  assert.equal(edgeValue(a, "less", [4, 0]), 1);
  assert.equal(edgeValue(a, "less", [0, 4]), 1);
  const b = editEdge(a, "less", [0, 4], 2);
  assert.deepEqual(b.elements, [{ kind: "less", cells: [4, 0] }]);
  assert.equal(edgeValue(b, "less", [0, 4]), 2);
  assert.deepEqual(editEdge(b, "less", [4, 0], 0), p);
});
test("Every direction and numbered dot choice agrees with full Sudoku enumeration and private goals", () => {
  const cells = [4, 5];
  for (const kind of types) {
    const values = kind === "difference" ? [0, 1, 2, 3] : kind === "ratio" ? [0, 2, 3, 4] : [0, 1, 2];
    assert.deepEqual(edgeValues(kind, 4), values);
    for (const prev of values) {
      const p = editEdge(blank(4), kind, cells, prev);
      p.intentions = [{ layer: "digits", mode: "every", cells: [0], mask: 1, count: 0 }];
      const snapshot = structuredClone(p);
      for (const cap of [1, 8, 500]) {
        const before = compatible(p, kind, prev, cells);
        const report = compareEdge(p, { kind, cells, cap, prove: true });
        assert.equal(report.current, prev);
        assert.equal(report.options.length, values.length);
        for (const e of report.options) {
          const after = compatible(p, kind, e.value, cells);
          const shared = after.filter((a) => before.includes(a)).length;
          assert.deepEqual(e.public, tally(after.length, cap));
          assert.deepEqual(e.joint, tally(compatible(p, kind, e.value, cells, 1).length, cap));
          if (e.answer?.length) assert.ok(after.some((a) => a.join() === e.answer.join()));
          if (e.jointAnswer?.length) assert.equal(e.jointAnswer[0], 1);
          if (e.masks)
            assert.deepEqual(
              e.masks,
              after[0].map((_, i) => after.reduce((m, a) => m | (1 << (a[i] - 1)), 0)),
            );
          if (e.value !== prev)
            assert.deepEqual(e.change, {
              kept: tally(shared, cap),
              gained: tally(after.length - shared, cap),
              lost: tally(before.length - shared, cap),
            });
        }
      }
      assert.deepEqual(p, snapshot);
    }
    for (const v of [-1, 1.1, 5, NaN]) assert.throws(() => editEdge(blank(4), kind, cells, v));
  }
});
test("Numbered dots settle only the selected draft edge. An inequality leaves dot drafts open", () => {
  const q = blank(4),
    edge = [0, 1];
  q.elements = [{ kind: "negativeDifference", cells: [] }];
  const p = withUndecided(q, "dot", edgesOf(4));
  for (const kind of types) {
    const report = compareEdge(p, { kind, cells: edge, cap: 1 });
    const keep = kind === "less";
    assert.equal(report.current, keep ? 0 : -1);
    const next = editEdge(p, kind, edge, kind === "ratio" ? 2 : 1);
    validate(next);
    assert.equal(openCount(next), keep ? 24 : 23);
    assert.equal(openCount(editEdge(p, kind, edge, 0)), keep ? 24 : 23);
    for (const either of [true, false]) {
      p.eitherDotColor = either;
      full(p, edge, kind);
      full(next, edge, kind);
    }
  }
});
test("Parallel edge constraints and styling survive replacement. Blank and marked map results agree with independent counts", () => {
  const p = editEdge(editEdge(blank(4), "difference", [0, 4], 2), "less", [4, 0], 2);
  p.elements[0].color = "#555555";
  p.elements[1].width = 3;
  for (const kind of types) {
    for (const v of edgeValues(kind, 4)) {
      const rows = surveyEdges(p, kind, v, false);
      const next = editEdge(p, kind, [0, 4], v);
      if (kind !== "difference" || v) assert.equal(next.elements[0].color, "#555555");
      if (kind !== "less" || v) assert.equal(next.elements.find((e) => e.kind === "less").width, 3);
      for (const [i, j] of edgesOf(4)) {
        const row = rows.find((r) => r.cells[0] === i && r.cells[1] === j);
        if (edgeValue(p, kind, [i, j]) === v) {
          assert.equal(row, undefined);
          continue;
        }
        const count = digits.filter(
          (a) =>
            match(kind, v, a[i], a[j]) &&
            ((kind === "difference" && i === 0 && j === 4) || Math.abs(a[0] - a[4]) === 2) &&
            ((kind === "less" && i === 0 && j === 4) || a[0] > a[4]),
        ).length;
        assert.equal(row.status, count > 1 ? "multiple" : count ? "unique" : "none");
      }
    }
    full(p, [0, 4], kind);
  }
});

test("Swapping clue types uses the original answer set as baseline and permits only unambiguous replacements", () => {
  const p = editEdge(editEdge(blank(4), "less", [1, 0], 2), "less", [2, 3], 1);
  const cells = [0, 1];
  p.elements.push({ kind: "difference", cells: [2, 3], value: 1 });
  const snapshot = structuredClone(p);
  for (const cap of [1, 8, 500]) {
    const report = compareEdge(p, { kind: "difference", cells, cap, replace: "less" });
    const rest = digits.filter((a) => a[3] === a[2] + 1);
    const before = rest.filter((a) => a[0] > a[1]);
    assert.deepEqual(report.options[0].public, tally(before.length, cap));
    for (const option of report.options.slice(1)) {
      const after = rest.filter((a) => !option.value || Math.abs(a[0] - a[1]) === option.value);
      const shared = after.filter((a) => a[0] > a[1]).length;
      assert.deepEqual(option.public, tally(after.length, cap));
      assert.deepEqual(option.change, {
        kept: tally(shared, cap),
        gained: tally(after.length - shared, cap),
        lost: tally(before.length - shared, cap),
      });
      const next = editEdge(p, "difference", cells, option.value, "less");
      assert.equal(next.elements.filter((e) => e.kind === "less").length, 1);
      assert.equal(new Engine(validate(next)).search(500).count, after.length);
    }
  }
  const rows = surveyEdges(p, "difference", 1, false, undefined, "less");
  assert.deepEqual(rows, [{ cells, status: "multiple" }]);
  assert.throws(() => editEdge(p, "ratio", [2, 3], 2, "less"), /existing/);
  assert.throws(() => editEdge(p, "ratio", [1, 2], 2, "less"), /existing/);
  assert.deepEqual(p, snapshot);
});

test("Edge maps agree with rebuilding each trial for incomplete, strict, constrained and impossible drafts", () => {
  const edges = edgesOf(4);
  const draft = blank(4);
  draft.elements = [
    { kind: "negativeRatio", cells: [] },
    { kind: "negativeDifference", cells: [] },
  ];
  const open = withUndecided(draft, "dot", edges);
  const some = withUndecided(draft, "dot", edges.slice(1));
  const given = blank(4);
  given.givens[0] = 1;
  given.givens[11] = 3;
  const broken = blank(4);
  broken.givens[2] = broken.givens[3] = 4;
  const fixed = blank(4);
  fixed.givens = digits[0].slice();
  const impossible = editEdge(
    fixed,
    "difference",
    [1, 2],
    Math.abs(fixed.givens[1] - fixed.givens[2]) === 1 ? 2 : 1,
  );
  const goals = structuredClone(some);
  goals.intentions = [{ layer: "digits", mode: "every", cells: [0], mask: 1, count: 0 }];
  for (const p of [
    blank(4),
    given,
    broken,
    fixed,
    impossible,
    open,
    some,
    { ...some, eitherDotColor: false },
    draft,
    goals,
  ]) {
    for (const kind of [...types, "dot", "xv"]) {
      for (const value of edgeValues(kind, 4)) {
        const rows = surveyEdges(p, kind, value, false);
        assert.equal(rows.length, edges.filter((c) => edgeValue(p, kind, c) !== value).length);
        for (const row of rows) {
          const q = editEdge(p, kind, row.cells, value);
          const count = new Engine(validate(q)).search(2).count;
          assert.equal(
            row.status,
            count === 2 ? "multiple" : count === 1 ? "unique" : "none",
            kind + " " + value + " " + row.cells,
          );
        }
      }
    }
  }
});
