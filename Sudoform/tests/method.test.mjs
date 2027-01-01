import assert from "node:assert/strict";
import test from "node:test";
import { blank, validate, range } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { startLogic, movesFor, applyMove, trace } from "../dist/logic.js";
import { testDeduction } from "../dist/deduction.js";
import { settingExamples } from "../dist/setting-examples.js";
import { captureMethod, prepareMethods, methodMove } from "../dist/method.js";
import { readMethod } from "../dist/method-model.js";
import { matchHints, makeHint } from "../dist/logical-hints.js";
import { excludes } from "../dist/bypass.js";

const info = { name: "Odd bulb", id: "odd-bulb", revision: 1, creator: "Setter" };
const request = { clues: [1, 0], houses: [], facts: [], claim: { kind: "digits", cell: 2, keep: 341 } };
function bulb() {
  const p = settingExamples.find((e) => e.tool === "deduction").make();
  const s = startLogic(p);
  const m = captureMethod(p, s, request, info, "Consider the two addends.");
  p.methods = [m];
  return { p: validate(p), s, m };
}
const found = (p, s = startLogic(p)) => movesFor(p, s, false).filter((m) => m.citation);

test("A complete small local table supports both individual cases and a stronger conclusion", () => {
  const { p, s } = bulb();
  const r = testDeduction(p, s, request);
  const rows = range(9).flatMap((a) =>
    range(9).flatMap((b) => (Math.abs(a - b) === 1 && a + b + 2 <= 9 ? [[a + 1, b + 1, a + b + 2]] : [])),
  );
  assert.equal(rows.length, 8);
  assert.deepEqual(r.local.cases.map((a) => a.slice(0, 3)).sort(), rows.sort());
  assert.ok(r.local.cases.every((a) => a.slice(3).every((d) => d === 0)));
  const keep = rows.reduce((v, r) => v | (1 << (r[2] - 1)), 0);
  assert.equal(keep, 340);
  assert.equal(testDeduction(p, s, { ...request, claim: { ...request.claim, keep } }).local.status, "proved");
  const open = { ...request, clues: [], facts: [0, 1] };
  assert.equal(testDeduction(p, s, open).local.cases, undefined);
  assert.equal(testDeduction(p, s, { ...request, budget: 1 }).local.cases, undefined);
});

test("A saved method transfers across bends, clue order and reversed symmetric edges", () => {
  const { p, s, m } = bulb();
  const [a, b] = found(p, s);
  assert.deepEqual(a.remove, [[2, 170]]);
  assert.deepEqual(b.remove, [[48, 170]]);
  assert.deepEqual(b.focus, [48, 57, 58]);
  assert.match(b.reason, /1 \+ 2 = 3/);
  assert.match(b.reason, /4 \+ 5 = 9/);
  assert.equal(excludes(a, b), false);
  assert.equal(excludes(a, b, true), true);
  assert.equal(excludes(a, { ...a, citation: undefined }), false);
  const next = applyMove(p, s, a);
  assert.equal(next.masks[2], 341);
  assert.equal(found(p, next).length, 1);
  const q = blank(9);
  q.methods = [JSON.parse(JSON.stringify(m))];
  q.elements = [
    { kind: "dot", cells: [39, 30], value: 1 },
    { kind: "arrow", cells: [29, 30, 39], color: "#aabbcc" },
  ];
  assert.deepEqual(found(validate(q))[0].remove, [[29, 170]]);
  q.elements[0].value = 2;
  assert.equal(found(q).length, 0);
  q.elements[0].value = 1;
  q.elements[0].cells = [29, 30];
  assert.equal(found(q).length, 0);
  assert.deepEqual(new Engine(p).search(10, 10), new Engine({ ...p, methods: undefined }).search(10, 10));
  assert.ok(trace(p, s, a, { chains: false, budget: 6 }).examined <= 6);
});

test("Methods retain a candidate precondition while placements and other deductions narrow it", () => {
  const p = blank(4);
  p.elements = [{ kind: "less", cells: [0, 1] }];
  const s = startLogic(p);
  s.masks[1] = 7;
  const q = { clues: [0], houses: [], facts: [1], claim: { kind: "digits", cell: 0, keep: 3 } };
  p.methods = [captureMethod(p, s, q, info)];
  const { proofs } = prepareMethods(validate(p), startLogic(p));
  assert.equal(proofs.length, 1);
  assert.equal(methodMove(proofs[0], startLogic(p)), undefined);
  assert.deepEqual(methodMove(proofs[0], s).remove, [[0, 12]]);
  s.masks[1] = 3;
  s.masks[0] = 7;
  const recheck = testDeduction(p, s, { ...q, conditions: [[1, 7]] });
  assert.equal(recheck.local.cases.length, 3);
  assert.equal(testDeduction(p, s, q).local.cases.length, 1);
  assert.throws(() => testDeduction(p, s, { ...q, conditions: [[1, 2]] }));
  assert.deepEqual(methodMove(proofs[0], s).remove, [[0, 4]]);
  s.masks[0] = 12;
  assert.equal(methodMove(proofs[0], s), undefined);
  s.masks[0] = 15;
  s.masks[1] = 11;
  assert.equal(methodMove(proofs[0], s), undefined);
  assert.equal(prepareMethods(p, { ...s, visible: [0, 1] }).proofs.length, 0);
});

test("Matching syntax alone is insufficient if the region split changes", () => {
  const p = blank(9);
  p.elements = [
    { kind: "regionSum", cells: [1, 2, 3] },
    { kind: "regionSum", cells: [36, 37, 38] },
  ];
  const s = startLogic(p);
  const q = { clues: [0], houses: [], facts: [], claim: { kind: "digits", cell: 3, keep: 510 } };
  p.methods = [captureMethod(p, s, q, info)];
  const {
    proofs,
    reports: [report],
  } = prepareMethods(validate(p), s);
  assert.equal(report.matches, 2);
  assert.equal(report.proved, 1);
  assert.equal(report.refuted, 1);
  assert.equal(report.problem.request.claim.cell, 38);
  assert.equal(proofs.length, 1);
  assert.deepEqual(
    found(p, s).map((m) => m.remove),
    [[[3, 1]]],
  );
});

test("Conditional deductions require the same shared roles and an enabled common house", () => {
  const p = blank(4);
  p.elements = [
    { kind: "sum", cells: [0, 1], value: 4 },
    { kind: "sum", cells: [5, 10], value: 4 },
  ];
  const s = startLogic(p);
  const q = { clues: [0], houses: [0], facts: [], claim: { kind: "digits", cell: 0, keep: 5 } };
  p.methods = [captureMethod(p, s, q, info)];
  assert.deepEqual(
    found(validate(p)).map((m) => m.remove),
    [[[0, 10]], [[1, 10]]],
  );
  p.houses = { rows: false, columns: false, regions: false };
  assert.equal(found(p).length, 0);
});

test("Connected patterns can grow across shared cells and preserve direction", () => {
  const p = blank(4);
  p.elements = [
    { kind: "less", cells: [0, 1] },
    { kind: "less", cells: [1, 2] },
    { kind: "less", cells: [5, 6] },
    { kind: "less", cells: [7, 6] },
  ];
  const s = startLogic(p);
  p.methods = [
    captureMethod(
      p,
      s,
      { clues: [0, 1], houses: [], facts: [], claim: { kind: "digits", cell: 0, keep: 3 } },
      info,
    ),
  ];
  assert.deepEqual(
    found(validate(p)).map((m) => m.remove),
    [[[0, 12]]],
  );
});

test("Forged imports, invalid patterns, fog and an exhausted proof budget cannot inject actions", () => {
  const { p, s, m } = bulb();
  const [a] = found(p, s);
  const hint = makeHint(9, a, m.note);
  assert.equal(matchHints(9, [hint], s, found(p, s))[0].status, "ready");
  assert.equal(
    matchHints(9, [hint], s, found({ ...p, methods: [{ ...m, id: "different" }] }))[0].status,
    "review",
  );
  const partial = structuredClone(s);
  partial.masks[2] &= ~2;
  assert.equal(matchHints(9, [hint], partial, found(p, partial))[0].status, "ready");
  assert.equal(prepareMethods(p, s, 0).reports[0].limited, true);
  assert.equal(prepareMethods(p, s, 0).proofs.length, 0);
  const bad = { ...m, keep: 170, ready: true, remove: [[2, 341]], proved: true, givens: p.givens };
  assert.deepEqual(readMethod(bad), { ...m, keep: 170 });
  const hostile = validate({ ...p, methods: [bad] });
  assert.equal(found(hostile).length, 0);
  assert.equal(prepareMethods(hostile, s).reports[0].refuted, 2);
  assert.equal(matchHints(9, [hint], s, found(hostile))[0].status, "waiting");
  for (const changes of [
    { target: 4 },
    { keep: 0 },
    { keep: 511 },
    { n: 17 },
    { format: "script" },
    { facts: [[0, 341]] },
    {
      facts: [
        [0, 1],
        [0, 2],
      ],
    },
    { houses: [[0, 0]] },
    { clues: [{ key: "ok", slots: [0, 2] }] },
    {
      clues: [
        { key: "ok", slots: [0, 1] },
        { key: "ok", slots: [2, 3] },
      ],
    },
    { clues: [{ key: "x".repeat(8193), slots: [0, 1] }] },
  ])
    assert.throws(() => validate({ ...p, methods: [{ ...m, ...changes }] }));
  assert.throws(() => validate({ ...p, methods: [m, m] }));
  assert.throws(() => captureMethod(p, s, { ...request, clues: [0, 2] }, info));
  assert.throws(() =>
    captureMethod(p, s, { ...request, claim: { kind: "relation", cell: 0, other: 1, same: false } }, info),
  );
});
