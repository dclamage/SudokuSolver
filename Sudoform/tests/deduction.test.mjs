import assert from "node:assert/strict";
import test from "node:test";
import { localProof, testDeduction, proofHouseNames, conclusion } from "../dist/deduction.js";
import { startLogic } from "../dist/logic.js";
import { blank, validate, range } from "../dist/model.js";
import { settingExamples } from "../dist/setting-examples.js";
import { bit } from "../dist/rules.js";

const example = () => validate(settingExamples.find((e) => e.tool === "deduction").make());
const claim = { kind: "digits", cell: 2, keep: 341 };
const request = { claim, clues: [0], facts: [], houses: [] };

test("A claim can hold in every answer and still have a local counterexample", () => {
  const p = example(),
    s = startLogic(p);
  const r = testDeduction(p, s, request);
  assert.equal(r.local.status, "refuted");
  assert.equal(r.public.status, "proved");
  const [a, b, c] = r.local.example;
  assert.equal(a + b, c);
  assert.equal(c % 2, 0);
  assert.ok(r.local.example.slice(3).every((d) => d === 0));
  assert.equal(r.public.example[2] % 2, 1);
  assert.equal(testDeduction(p, s, { ...request, houses: [0] }).local.status, "refuted");
  const smaller = testDeduction(p, s, { ...request, clues: [0, 1, 2, 3], houses: [0, 2], reduce: true });
  assert.equal(smaller.local.status, "proved");
  assert.equal(smaller.reduced, true);
  assert.deepEqual(smaller.used, { clues: [0, 1], houses: [], facts: [] });
  assert.deepEqual(smaller.scope, [0, 1, 2]);
  assert.equal(
    testDeduction(p, s, { ...request, clues: [0, 1], claim: { ...claim, keep: 170 } }).public.status,
    "refuted",
  );
  assert.match(conclusion(9, claim), /odd/);
  assert.match(conclusion(4, { ...claim, keep: 10 }), /even/);
});

test("A selected house and selected facts are independent premises. Private intentions never count", () => {
  const p = blank(4);
  p.givens[1] = 2;
  p.intentions = [{ layer: "digits", cells: [0], mode: "every", mask: 1, count: 0 }];
  const s = startLogic(validate(p));
  const q = { ...request, clues: [], claim: { kind: "digits", cell: 0, keep: 13 } };
  for (const houses of [[], [0]])
    for (const facts of [[], [1]]) {
      const r = testDeduction(p, s, { ...q, houses, facts });
      assert.equal(r.local.status, houses.length && facts.length ? "proved" : "refuted");
      assert.equal(r.public.status, "proved");
    }
  assert.equal(testDeduction(p, s, { ...q, claim: { ...q.claim, keep: 1 } }).public.status, "refuted");
  assert.equal(testDeduction(p, s, { ...q, facts: [0] }).local.status, "proved");
  p.houses = { rows: false, columns: true, regions: false };
  assert.deepEqual(proofHouseNames(p), ["Column 1", "Column 2", "Column 3", "Column 4"]);
  const r = testDeduction(p, startLogic(p), { ...q, houses: [0], facts: [1] });
  assert.equal(r.public.status, "refuted");
  assert.equal(r.local.status, "refuted");
});

test("The local verifier agrees with independent enumeration of all 256 assignments to four cells", () => {
  const p = blank(4);
  p.elements = [
    { kind: "arrow", cells: [2, 1, 0] },
    { kind: "dot", cells: [0, 1], value: 1 },
    { kind: "less", cells: [2, 3] },
  ];
  const s = startLogic(validate(p));
  s.masks[1] = 6;
  const universe = range(256).map((v) => range(4).map((i) => ((v >> (2 * i)) & 3) + 1));
  for (let bits = 0; bits < 32; bits++) {
    const q = {
      clues: [0, 1, 2].filter((i) => bits & (1 << i)),
      houses: bits & 8 ? [0] : [],
      facts: bits & 16 ? [1] : [],
    };
    const rows = universe.filter(
      ([a, b, c, d]) =>
        (!(bits & 1) || a + b === c) &&
        (!(bits & 2) || Math.abs(a - b) === 1) &&
        (!(bits & 4) || c < d) &&
        (!(bits & 8) || new Set([a, b, c, d]).size === 4) &&
        (!(bits & 16) || [2, 3].includes(b)),
    );
    const check = (claim, holds) => {
      const report = localProof(p, s, { ...q, claim });
      const expected = !rows.length ? "inconsistent" : rows.every(holds) ? "proved" : "refuted";
      assert.equal(report.status, expected, JSON.stringify({ bits, claim }));
      if (report.example) {
        assert.ok(rows.some((row) => row.every((d, i) => !report.example[i] || d === report.example[i])));
        assert.equal(holds(report.example), expected === "proved");
      }
    };
    for (let keep = 1; keep < 15; keep++)
      check({ kind: "digits", cell: 2, keep }, (row) => !!(bit(row[2]) & keep));
    for (const groups of [undefined, [5, 10], [1, 6, 8]])
      for (const same of [true, false]) {
        const cls = (d) => groups?.find((m) => m & bit(d)) ?? d;
        check(
          { kind: "relation", cell: 1, other: 2, groups, same },
          (row) => (cls(row[1]) === cls(row[2])) === same,
        );
      }
  }
});

test("Exhaustion, inconsistency, unsupported citations and fog cannot certify a deduction", () => {
  const p = example();
  const r = testDeduction(p, startLogic(p), { ...request, budget: 0, reduce: true });
  assert.equal(r.public.status, "unknown");
  assert.equal(r.local.status, "unknown");
  assert.equal(r.reduced, false);
  const s = startLogic(p);
  assert.throws(() => testDeduction(p, s, { ...request, claim: { ...claim, keep: 511 } }));
  assert.throws(() => testDeduction(p, s, { ...request, clues: [1, 1] }));
  assert.throws(() => testDeduction(p, s, { ...request, houses: [27] }));
  assert.throws(() => testDeduction(p, { ...s, visible: [2] }, request));
  p.elements.push({ kind: "negativeRatio", cells: [] });
  assert.throws(() => testDeduction(p, s, { ...request, clues: [4] }));
  p.elements[4] = { kind: "even", cells: [2] };
  const no = testDeduction(p, s, { ...request, clues: [0, 1, 4], reduce: true });
  assert.equal(no.public.status, "inconsistent");
  assert.equal(no.local.status, "inconsistent");
  assert.equal(no.reduced, false);
  assert.equal(no.local.example, undefined);
});
