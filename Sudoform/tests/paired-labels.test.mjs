import assert from "node:assert/strict";
import test from "node:test";
import { blank } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { namedDigits } from "../dist/named-digits.js";
import { generateMachine } from "../dist/formula.js";

const machine = generateMachine({ start: "0", next: "s==0?1+d%2:s==d?0:-1", accept: "s==0" }, 4);
const groups = [
  { id: "offset", length: 1, role: "answer" },
  { id: "labels", length: 16, role: "answer" },
];
const local = (digits) => ({
  kind: "machine",
  label: "Parity",
  description: "Label odd digits 2 and even digits 1.",
  machine,
  cells: digits.flatMap((i) => [i, 17 + i]),
});
function puzzle(extra = []) {
  const p = blank(4);
  p.elements = [
    { kind: "values", cells: [16], numbers: [1] },
    { kind: "values", cells: Array.from({ length: 16 }, (_, i) => 17 + i), numbers: [1, 2] },
    ...Array.from({ length: 8 }, (_, j) => local([2 * j, 2 * j + 1])),
    ...extra,
  ];
  return namedDigits(p, groups);
}
test("label search priorities retain every answer, projected pattern and candidate", () => {
  const p = puzzle();
  const r = p.filters.find((r) => r.source?.kind === "machine");
  assert.deepEqual(r.cells, [0, 17, 1, 18]);
  assert.deepEqual(r.decisionCells, [0, 1]);
  const rows = new Engine(blank(4)).search(300, 300).samples.map((row) =>
    row.concat(
      1,
      row.map((d) => 1 + (d % 2)),
    ),
  );
  const engine = new Engine(p);
  const answers = engine.search(300, 300);
  assert.equal(answers.capped, false);
  assert.deepEqual(answers.samples.map(String).sort(), rows.map(String).sort());
  const projected = new Engine(p, undefined, ["labels"]);
  const labels = new Set(rows.map((row) => String(row.slice(17))));
  assert.equal(projected.search(300).count, labels.size);
  for (const [search, pick] of [
    [engine, (row) => row],
    [projected, (row) => row.slice(17)],
  ]) {
    const tc = search.trueCandidates(8);
    for (let i = 0; i < 33; i++) {
      for (let d = 1; d <= 4; d++) {
        const hits = new Set(rows.filter((row) => row[i] === d).map((row) => String(pick(row))));
        assert.equal(tc.frequency[i * 16 + d - 1], Math.min(8, hits.size));
      }
    }
  }
});
test("a whole-house scan or independent label rule keeps the normal search order", () => {
  for (const extra of [
    local([0, 1, 2, 3]),
    { kind: "sum", cells: [17, 18], value: 3 },
    {
      kind: "machine",
      label: "Parity",
      description: "Label odd digits 2 and even digits 1.",
      machine,
      cells: [0, 18, 1, 17],
    },
  ]) {
    const p = puzzle([extra]);
    assert(p.filters.every((r) => !r.decisionCells));
    assert.equal(new Engine(p).search(1).count, 1);
  }
});
