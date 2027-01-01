import { suggest } from "../dist/suggest.js";
import { propose } from "../dist/proposals.js";
import { review } from "../dist/review.js";
import test from "node:test";
import assert from "node:assert/strict";
import { validate } from "../dist/model.js";
import { newFill } from "../dist/fill-editor.js";
import { fillCandidates } from "../dist/fill-candidates.js";
import { FillSearch } from "../dist/fill-search.js";
import { checkIntentions } from "../dist/intentions.js";
import { enterValue, initialNotes, clearMarks, hasNotes } from "../dist/marks.js";
import { board } from "../dist/board.js";
import { sizeKeys } from "../dist/size-entry.js";
import { Engine } from "../dist/engine.js";
const preferences = { clean: true, discard: true, individual: false };
const v = { selected: [], hidden: new Set() };

test("unrestricted Fillomino uses the area, never a wrapping 16-bit mask", () => {
  const p = validate(newFill(16));
  assert.equal(p.fill.max, 256);
  p.givens[0] = 256;
  const copy = validate(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(copy, p);
  assert.deepEqual(sizeKeys(p, [128]).slice(9, 11), [128, 256]);
  assert.match(board(p, v), />256<\/text>/);
  const c = fillCandidates(p, 1);
  assert.equal(board(p, { ...v, mask: c.masks, fillSizes: c.fillSizes }).match(/>256<\/text>/g).length, 256);
  assert.throws(() => new Engine(p), /size candidates/);
  assert.throws(() => validate(newFill(6, 37)), /maximum/);
  assert.throws(() => validate({ ...p, fill: { ...p.fill, max: 255 } }), /puzzle/);
  const q = newFill(6);
  const all = fillCandidates(q, 1);
  assert.match(board(q, { ...v, mask: all.masks, fillSizes: all.fillSizes }), />1–36<\/text>/);
});

test("large given and working center or corner notes coexist with low bits and survive Playtest and JSON", () => {
  const p = newFill(6);
  p.givens[0] = 36;
  const mark = (d, given = true, kind = "center", cells = [1, 2]) =>
    enterValue(p, cells, kind, d, preferences, undefined, given);
  assert(mark(33, false));
  assert(mark(1));
  assert(mark(33));
  assert(!hasNotes(p.notes, 1));
  assert(!mark(33, false));
  assert.equal(p.givenMarks.center[1], 1);
  assert.deepEqual(p.givenMarks.largeSizes.center[1], [33]);
  assert.equal(new FillSearch(validate(p)).search().count, 0);
  assert(mark(36, true, "corner"));
  assert.equal(new FillSearch(validate(p)).search().count, 0);
  assert(mark(36));
  assert.equal(new FillSearch(validate(p)).search().count, 1);
  assert(mark(36));
  const restored = validate(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(restored, p);
  const view = board(p, v);
  assert.match(view, />33<\/text>/);
  assert.equal(view.match(/>36<\/text>/g).length, 3);
  p.centerHints = true;
  assert.equal(new FillSearch(p).search().count, 1);
  const play = { entries: Array(36).fill(0), notes: initialNotes(p) };
  assert(enterValue(p, [1], "center", 33, preferences, play));
  assert.deepEqual(play.notes.largeSizes.center[1], []);
  assert.deepEqual(p.givenMarks.largeSizes.center[1], [33]);
  assert(mark(0));
  assert.deepEqual(p.givenMarks.largeSizes.center[1], []);
  assert.equal(p.givenMarks.center[1], 0);
  assert(hasNotes(p.givenMarks, 1));
  clearMarks(p.givenMarks, 1);
  assert(!hasNotes(p.givenMarks, 1));
  assert(mark(33, false, "corner", [3]));
  assert(mark(36, false, "digit", [3]));
  assert(!hasNotes(p.notes, 3));
});

test("size intentions above 16 can be forced, open, or impossible and have no digit aliases", () => {
  const p = newFill(6);
  p.givens[0] = 35;
  const goal = { layer: "digits", cells: [1], largeSizes: [35], mask: 0, mode: "every", count: 0 };
  p.intentions = [
    goal,
    { ...goal, cells: [0] },
    { ...goal, largeSizes: [33] },
    { ...goal, largeSizes: [36], mask: 1 },
  ];
  const r = checkIntentions(validate(p));
  assert.deepEqual(
    r.tests.map((t) => t.verdict),
    ["open", "forced", "impossible", "open"],
  );
  assert.equal(r.tests[0].counterexample[1], 1);
  assert.deepEqual(r.possible, []);
  for (const largeSizes of [[1], [37], [18, 18], [17.5], [], [NaN], null]) {
    assert.throws(() => validate({ ...p, intentions: [{ ...goal, largeSizes }] }), /intentions/);
  }
  const m = initialNotes(p);
  m.largeSizes = { center: p.givens.map(() => []), corner: p.givens.map(() => []) };
  for (const values of [[1], [37], [18, 18], [17.5], [NaN], null]) {
    m.largeSizes.center[0] = values;
    assert.throws(() => validate({ ...p, notes: m }), /pencilmarks/);
  }
});

test("clue discovery and removal use full sizes and prove the change to an intention", () => {
  const p = newFill(6);
  p.givens[0] = 35;
  p.intentions = [{ layer: "digits", cells: [1], largeSizes: [35], mask: 0, mode: "every", count: 0 }];
  for (const cap of [2, 100]) {
    const result = suggest(validate(p), {
      target: 0,
      types: ["given", "region"],
      avoid: false,
      area: [],
      cap,
    });
    assert.equal(result.answer[1], 35);
    assert.equal(result.witness[1], 1);
    const match = result.rows.find((o) => o.clue.family === "given" && o.clue.cells[0] === 1);
    assert.equal(match?.status, "forced");
    assert.equal(match.clue.value, 35);
    const next = propose(p, match.clue);
    assert.equal(checkIntentions(next).tests[0].verdict, "forced");
    const r = review(next, 0, [1]);
    assert.equal(r.rows[0].verdict, "needed");
    assert.equal(r.rows[0].witness[1], 1);
  }
  const opt = { clean: true, discard: true, individual: false };
  enterValue(p, [1], "center", 35, opt, undefined, true);
  const r = review(p, -1, [1]);
  assert.equal(r.rows[0].item.kind, "center");
  assert.equal(r.rows[0].verdict, "needed");
  assert.equal(r.rows[0].witness[1], 1);
  p.fill.joins.push([0, 1]);
  assert.deepEqual(
    review(p, -1, [1]).rows.map((row) => row.verdict),
    ["same", "same"],
  );
});
