import test from "node:test";
import assert from "node:assert/strict";
import { blank, validate } from "../dist/model.js";
import { settingExamples } from "../dist/setting-examples.js";
import { applyMove, movesFor, startLogic, trace } from "../dist/logic.js";
import { combineHouseMoves } from "../dist/color-logic.js";
import { makeHint, matchHints, suggestHint } from "../dist/logical-hints.js";
import { rehearseHints, findRehearsedStep } from "../dist/hint-rehearsal.js";
import { reaches } from "../dist/bypass.js";
const example = (tool) => settingExamples.find((e) => e.tool === tool).make();
const moves = (p, s) => combineHouseMoves(movesFor(p, s, false));
const options = { chains: false };

test("Rehearsal replays the same moves, priorities and alternate house as the interactive guide", () => {
  for (const id of ["hints", "bands", "intersections"]) {
    const p = example(id);
    for (const reverse of [false, true]) {
      if (reverse) p.hints.reverse();
      const copy = structuredClone(p);
      const result = rehearseHints(p, { options });
      let s = startLogic(p);
      for (const [index, step] of result.steps.entries()) {
        const live = moves(p, s);
        const guide = suggestHint(matchHints(p.n, p.hints, s, live), live);
        assert.deepEqual(step.move, guide.move);
        assert.equal(p.hints[step.hint], guide.hint);
        assert.deepEqual(findRehearsedStep(live, step.move).move, step.move);
        assert.equal(findRehearsedStep(live, { ...step.move, reason: "No longer valid" }), undefined);
        assert.equal(result.outcomes[step.hint].step, index);
        if (step.move.title === "Count odd digits") assert.equal(step.move.house, "Column 2");
        s = applyMove(p, s, step.move);
        assert.ok(reaches(s, step.move));
      }
      assert.deepEqual(p, copy);
    }
  }
});

test("An uncovered step is inspectable, with optional fallback, continuation and coverage", () => {
  const p = example("bands");
  const gap = rehearseHints(p, { options });
  assert.equal(gap.steps.length, 2);
  assert.equal(gap.stop, "gap");
  assert.equal(gap.gap.title, "Naked single");
  const until = rehearseHints(p, { options, fallback: true, limit: 3 });
  assert.equal(until.stop, "limit");
  assert.equal(until.steps[2].hint, undefined);
  assert.deepEqual(until.steps[2].move, gap.gap);
  const after = applyMove(p, startLogic(p), gap.steps[0].move),
    before = structuredClone(after);
  const next = rehearseHints(p, { options, position: after });
  assert.deepEqual(
    next.outcomes.map((o) => o.status),
    ["known", "used"],
  );
  assert.deepEqual(after, before);
  assert.deepEqual(next.steps, gap.steps.slice(1));
  const extended = rehearseHints(p, { options, fallback: true });
  assert.equal(extended.stop, "stalled");
  assert.equal(extended.steps.length, 4);
  p.hints.push(makeHint(9, gap.gap, "What is left?"));
  p.hints.unshift(structuredClone(p.hints[0]));
  const covered = rehearseHints(p, { options });
  assert.equal(covered.outcomes[1].status, "covered");
  assert.equal(covered.outcomes[1].step, 0);
  assert.equal(covered.steps[2].hint, 3);
  assert.equal(covered.gap.title, "Entropic line");
});

test("Every saved hint can be probed from its own prefix without following another bypass", () => {
  const p = example("hints");
  const r = rehearseHints(p);
  const found = [];
  let s = startLogic(p);
  for (const { move } of r.steps) {
    const before = structuredClone(s);
    const alt = trace(p, s, move);
    assert.deepEqual(s, before);
    if (alt.bypass) {
      const end = alt.steps.reduce((pos, m) => applyMove(p, pos, m), s);
      assert.equal(reaches(end, move), true);
      assert.deepEqual(end, alt.end);
      if (move.house) assert.equal(alt.steps[0].house, "Row 1");
    }
    found.push(alt.bypass);
    s = applyMove(p, s, move);
  }
  assert.deepEqual(found, [false, true, true, true]);
});

test("Rehearsal declines inconsistent or fogged positions and rejects stale evidence", () => {
  const p = example("bands");
  const bad = startLogic(p);
  bad.masks[0] = bad.masks[1] = 1;
  assert.throws(() => rehearseHints(p, { position: bad }), /contradiction|correct/);
  assert.throws(() => rehearseHints(p, { position: { ...bad, visible: [] } }), /fog/);
  for (const limit of [0, 1.5, -1, 257]) assert.throws(() => rehearseHints(p, { limit }), /step limit/);
  p.hints[0].basis = "Unrelated explanation";
  const r = rehearseHints(p);
  assert.equal(r.outcomes[0].status, "review");
  assert.equal(r.steps.length, 0);
  assert.equal(r.stop, "gap");
  assert.equal(r.gap.title, "Same group");
  assert.notEqual(r.gap.reason, p.hints[0].basis);
  p.elements = [];
  const gone = rehearseHints(p);
  assert.equal(gone.stop, "stalled");
  assert.ok(gone.outcomes.every((o) => o.status === "waiting"));
});

test("Worker rehearsal validates the project, reports progress and stops on the last digit", async (t) => {
  const old = globalThis.self;
  const replies = [];
  globalThis.self = { postMessage: (m) => replies.push(m) };
  t.after(() => {
    if (old === undefined) delete globalThis.self;
    else globalThis.self = old;
  });
  await import("../dist/worker.js");
  const p = blank(4);
  p.givens = [1, 0, 0, 4, 0, 4, 0, 2, 0, 1, 4, 0, 4, 0, 2, 0];
  const send = (puzzle) =>
    self.onmessage({
      data: { id: 47, puzzle, job: { op: "rehearse", request: { fallback: true, options } } },
    });
  send(validate(p));
  assert.equal(replies.at(-1).error, undefined);
  assert.equal(replies.at(-1).result.stop, "solved");
  assert.equal(replies[0].progress, true);
  assert.equal(replies[0].result, 8);
  send({ ...p, hints: [{}] });
  assert.match(replies.at(-1).error, /logical hints/);
});
