import assert from "node:assert/strict";
import test from "node:test";
import { layoutMoves, LayoutRehearsal } from "../dist/layout-rehearsal.js";
import { hybridCreekExample, crossCreekExample } from "../dist/type-library.js";
import { setTip } from "../dist/count-logic.js";
import { readPuzzLink } from "../dist/puzzlink.js";
import { blank, validate } from "../dist/model.js";
import { Engine } from "../dist/engine.js";

test("Rehearsal skips only locally justified nudges and can undo each skipped move", () => {
  for (const [p, length] of [
    [hybridCreekExample(), 25],
    [crossCreekExample(), 9],
    [readPuzzLink("https://puzz.link/p?nonogram/6/6/12g1111h11112j12g11g21j11g3h").puzzle, 20],
    [readPuzzLink("https://puzz.link/p?yinyang/5/5/016612300").puzzle, 10],
  ]) {
    const before = structuredClone(p);
    const solution = new Engine(p).search(2).solution;
    const review = new LayoutRehearsal(p),
      q = review.draft;
    const snapshot = () => [q.givens.slice(), q.field.clues.slice()];
    const states = [];
    for (let i = 0; i < length; i++) {
      const [move] = layoutMoves(q);
      states.push(snapshot());
      if (i < length - 1) setTip(q.field, move, "Try step " + (i + 1));
      review.advance(move);
      assert.throws(() => review.advance(move), /no longer applies/);
      validate(q);
    }
    assert.equal(layoutMoves(q).length, 0);
    assert.deepEqual(q.field.digits ? q.givens.concat(q.field.clues) : q.field.clues, solution);
    review.back(true);
    assert.equal(review.depth, 0);
    assert.ok(review.follow(3));
    assert.equal(review.depth, 3);
    assert.equal(review.follow(99), false);
    assert.equal(review.depth, length - 1);
    assert.deepEqual(snapshot(), states.at(-1));
    while (review.depth) {
      review.back();
      assert.deepEqual(snapshot(), states[review.depth]);
    }
    assert.deepEqual(p, before);
  }
});

test("Changing branches discards the old placements while retaining saved text", () => {
  const review = new LayoutRehearsal(hybridCreekExample());
  const q = review.draft;
  const [first, second] = layoutMoves(q);
  setTip(q.field, second, "Try this approach.");
  review.advance(first);
  const marks = structuredClone(q);
  review.back();
  review.follow();
  assert.equal(review.depth, 1);
  assert.notDeepEqual(q, marks);
  assert.equal(q.field.tips.length, 1);
  assert.throws(() => new LayoutRehearsal(blank(4)));
});
