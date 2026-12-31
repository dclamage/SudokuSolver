import assert from "node:assert/strict";
import test from "node:test";
import { blank, validate, ruleGroup } from "../dist/model.js";
import { edgesOf } from "../dist/chaos.js";
import { compareEdge, editEdge, markerValues, surveyEdges } from "../dist/edge-analysis.js";
import { measureEdit } from "../dist/edit-outcomes.js";
import { Engine } from "../dist/engine.js";
import { bit } from "../dist/rules.js";

const cells = [0, 1];
const classic = new Engine(blank(4)).search(300, 300).samples;
const goal = (cell, digit) => ({
  layer: "digits",
  mode: "every",
  cells: [cell],
  mask: bit(digit),
  count: 0,
});
const tally = (n, cap) => ({ count: Math.min(cap, n), capped: n > cap });

function broken() {
  const p = blank(4);
  p.givens = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
  p.elements = [
    { kind: "negativeRatio", cells: [] },
    { kind: "negativeDifference", cells: [] },
  ];
  for (const [i, j] of edgesOf(4)) {
    if (i === 0 && j === 1) continue;
    const a = p.givens[i],
      b = p.givens[j];
    const value = Math.abs(a - b) === 1 ? 1 : a === 2 * b || b === 2 * a ? 2 : 0;
    if (value) p.elements.push({ kind: "dot", cells: [i, j], value });
  }
  return p;
}

test("a dot can repair an impossible draft, including a 1–2 edge under both negatives", () => {
  const p = broken();
  validate(p);
  const before = structuredClone(p);
  const report = compareEdge(p, { kind: "dot", cells, cap: 8 });
  assert.deepEqual(
    report.options.map((x) => x.public.count),
    [0, 1, 1],
  );
  for (const x of report.options.slice(1)) {
    assert.deepEqual(x.change, { kept: tally(0, 8), lost: tally(0, 8), gained: tally(1, 8) });
    assert.deepEqual(x.answer, p.givens);
    assert.deepEqual(x.masks, p.givens.map(bit));
  }
  const repairs = surveyEdges(p, "dot", 2, false);
  assert.deepEqual(
    repairs.filter((r) => r.status === "unique"),
    [{ cells, status: "unique" }],
  );
  assert.deepEqual(p, before);
  p.eitherDotColor = false;
  assert.deepEqual(
    compareEdge(p, { kind: "dot", cells, cap: 8 }).options.map((x) => x.public.count),
    [0, 0, 0],
  );
});

test("edge replacements use independent sets, including overlap when the public count is capped", () => {
  for (const kind of ["dot", "xv"]) {
    for (const current of markerValues(kind)) {
      const p = editEdge(blank(4), kind, [1, 0], current);
      p.intentions = [goal(0, 1), goal(1, 2)];
      const legal = (v, d) =>
        !d ||
        (kind === "dot"
          ? d === 1
            ? Math.abs(v[0] - v[1]) === 1
            : v[0] === 2 * v[1] || v[1] === 2 * v[0]
          : v[0] + v[1] === d);
      const old = classic.filter((v) => legal(v, current));
      for (const cap of [1, 8, 64, 300]) {
        const report = compareEdge(p, { kind, cells, cap });
        assert.equal(report.current, current);
        for (const x of report.options) {
          const valid = classic.filter((v) => legal(v, x.value));
          const joint = valid.filter((v) => v[0] === 1 && v[1] === 2);
          assert.deepEqual(x.public, tally(valid.length, cap));
          assert.deepEqual(x.joint, tally(joint.length, cap));
          if (joint.length) assert.ok(joint.some((v) => String(v) === String(x.jointAnswer)));
          if (valid.length > cap) assert.equal(x.masks, undefined);
          if (current !== x.value) {
            const kept = valid.filter((v) => old.includes(v)).length;
            assert.deepEqual(x.change, {
              kept: tally(kept, cap),
              lost: tally(old.length - kept, cap),
              gained: tally(valid.length - kept, cap),
            });
          }
        }
      }
    }
  }
});

test("a white dot can retain some answers and admit new ones with all ratios given", () => {
  const p = blank(6);
  p.elements.push({ kind: "negativeRatio", cells: [] });
  const white = () => compareEdge(p, { kind: "dot", cells, cap: 1, prove: true }).options[1];
  const change = white().change;
  assert.ok(change.kept.count && change.gained.count && change.lost.count);
  p.eitherDotColor = false;
  assert.deepEqual(white().change.gained, tally(0, 1));
});

test("editing a mark preserves other clues and private goals never change the public counts", () => {
  const p = editEdge(blank(4), "dot", cells, 1);
  p.elements[0].color = "#123456";
  p.elements.push({ kind: "xv", value: 5, cells: cells.slice() });
  const q = editEdge(p, "dot", [1, 0], 2);
  assert.equal(q.elements[0].color, "#123456");
  assert.deepEqual(editEdge(q, "dot", cells, 0).elements, [p.elements[1]]);
  assert.equal(p.elements[0].value, 1);
  p.intentions = [goal(0, 1), goal(1, 2)];
  assert.equal(surveyEdges(p, "dot", 0, true)[0].status, "conflict");
  assert.equal(surveyEdges(p, "dot", 0, false)[0].status, "multiple");
  const report = compareEdge(p, { kind: "dot", cells, cap: 8 });
  assert.ok(report.options.every((x) => !x.joint.count));
  assert.ok(report.options[0].public.count);
  assert.throws(() => editEdge(p, "dot", [3, 4], 1), /adjacent/);
  assert.throws(() => editEdge(p, "dot", cells, 3), /valid marker/);
});

test("incomplete counts cannot imply impossibility, uniqueness or an exact candidate grid", () => {
  const p = blank(4);
  p.intentions = [goal(0, 1)];
  const { outcome } = measureEdit(p, 8, 0);
  assert.equal(outcome.public, undefined);
  assert.equal(outcome.joint, undefined);
  assert.equal(outcome.masks, undefined);
  assert.throws(() => measureEdit(p, 0, 100), /limit/);
  p.elements = [
    ruleGroup("any", [
      { kind: "negativeDifference", cells: [] },
      { kind: "values", cells: [3], numbers: [2] },
    ]),
  ];
  const x = compareEdge(p, { kind: "dot", cells, cap: 1 });
  assert.deepEqual(x.options[1].change, {});
});
