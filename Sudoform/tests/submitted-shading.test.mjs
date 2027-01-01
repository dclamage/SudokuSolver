import assert from "node:assert/strict";
import test from "node:test";
import { standalone, newField } from "../dist/fields.js";
import { blank } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { submittedShading } from "../dist/submitted-shading.js";
import { linkedClue } from "../dist/link-presets.js";
import { padUrl, scl } from "../dist/scene.js";

test("submit a complete dark set without requiring light marks or changing the draft", () => {
  for (const kind of ["tapa", "lits"]) {
    const p = standalone(kind, 4);
    if (kind === "lits") p.field.areas = p.field.areas.map((_, i) => +(i >= 8));
    else {
      p.field.clues[0] = 15;
      p.field.clues[6] = 19;
    }
    const answer = new Engine(p).firstAnswer();
    assert.equal(answer.length, 16);
    const cells = answer.flatMap((v, i) => (v === 1 ? [i] : []));
    assert.equal(submittedShading(p), undefined);
    for (const i of cells.slice(1)) p.field.clues[i] = 1;
    assert(new Engine(p).firstAnswer().length);
    assert.equal(submittedShading(p), undefined);
    p.field.clues[cells[0]] = 1;
    const copy = structuredClone(p);
    assert.deepEqual(submittedShading(p)?.solution, answer);
    assert.deepEqual(p, copy);
  }
});
test("explicit shading respects other clues and only applies to finished digit layers", () => {
  const p = standalone("tapa", 4);
  p.field.clues[0] = 1;
  assert(submittedShading(p)?.shadingComplete);
  p.elements.push(linkedClue("Pair", "", [[0, 1]], "A1==A2", "", [], [], ["field"]));
  assert(!submittedShading(p));
  assert(new Engine(p).firstAnswer().length);
  const q = blank(4);
  q.field = newField(4, "tapa", true);
  q.field.clues[0] = 1;
  assert(!submittedShading(q));
  q.givens = new Engine(blank(4)).firstAnswer();
  assert(submittedShading(q));
  const yin = standalone("yin", 4);
  yin.field.clues[0] = 1;
  assert(!submittedShading(yin));
});

test("SudokuPad exports 10–16 layout grids with their public clues and no digit houses or answer", () => {
  for (const n of [10, 11, 12, 13, 14, 15, 16]) {
    for (const genre of ["stars", "tapa", "lits", "yin"]) {
      const p = standalone(genre, n);
      p.field.clues[n * n - 1] = genre === "tapa" ? 15 : 1;
      const data = scl(p, Array(n * n).fill(1));
      assert.equal(data.cells.length, n);
      assert(data.cells.every((row) => row.length === n));
      assert.deepEqual(data.regions, []);
      assert(data.metadata.norowcol);
      assert.equal(data.metadata.solution, undefined);
      assert.deepEqual(data.cells.at(-1).at(-1), {});
      assert.equal(padUrl(p), padUrl(p, Array(n * n).fill(1)));
    }
    assert.throws(() => scl(blank(n)), /Digit grids/);
  }
});
