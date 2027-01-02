import test from "node:test";
import assert from "node:assert/strict";
import { board } from "../dist/board.js";
import { Engine } from "../dist/engine.js";
import { exteriorCell, spot } from "../dist/exterior.js";
import { newField } from "../dist/fields.js";
import { blank, validate } from "../dist/model.js";
import { edgeOffset, emptyRoute, afterExterior } from "../dist/route.js";

const view = { selected: [], hidden: new Set() };
const shade = (digits) => {
  const p = blank(4);
  if (!digits) p.houses = { rows: false, columns: false, regions: false };
  p.field = newField(4, "yin", digits);
  return validate(p);
};
const path = () => ({ ...blank(4), route: emptyRoute(4, "loop", true) });
const outside = () => ({
  ...blank(4),
  exterior: { cells: [exteriorCell(4, spot(4, -1, 1), "room")], paths: [] },
});

test("show a forced shade or line only after every option for that slot is settled", () => {
  for (const digits of [true, false]) {
    const p = shade(digits);
    const mask = Array(afterExterior(p)).fill(0);
    const pos = digits ? 16 : 0;
    mask[pos] = 1;
    mask[pos + 1] = 2;
    const pending = mask.slice();
    const render = () => board(p, { ...view, mask, pending });
    assert.doesNotMatch(render(), /#c6eae3|#f5eddb/);
    pending[pos] = 0;
    assert.match(render(), /#c6eae3/);
    assert.doesNotMatch(render(), /#f5eddb/);
    pending[pos + 1] = 0;
    assert.match(render(), /#f5eddb/);
    assert.equal(render(), board(p, { ...view, mask }));
  }
  const p = path();
  const mask = Array(afterExterior(p)).fill(0);
  const edge = edgeOffset(p);
  mask[edge] = 1;
  mask[edge + 1] = 3;
  const pending = mask.slice();
  pending[edge + 1] = 2;
  const render = () => board(p, { ...view, mask, pending });
  assert.doesNotMatch(render(), /#63c3ae|#cac5e8/);
  pending[edge] = 0;
  assert.match(render(), /#63c3ae/);
  assert.doesNotMatch(render(), /#cac5e8/);
  pending[edge + 1] = 0;
  assert.match(render(), /#cac5e8/);
});

test("an unfinished outside count of one is never green", () => {
  const p = outside(), mask = Array(17).fill(0);
  mask[16] = 3;
  const frequency = Array(17 * 16).fill(1);
  const pending = Array(17).fill(0), counting = pending.slice();
  pending[16] = 1;
  counting[16] = 2;
  const svg = board(p, { ...view, mask, frequency, pending, counting });
  assert.match(svg, /#9293a5/);
  assert.doesNotMatch(svg, /#086739/);
  assert.match(board(p, { ...view, mask, frequency }), /#086739/);
});

test("partial layout and digit results agree with fresh searches, including each projected group", async (t) => {
  const replies = [];
  const previous = globalThis.self;
  globalThis.self = { postMessage: (data) => replies.push(structuredClone(data)) };
  t.after(() => {
    if (previous === undefined) delete globalThis.self;
    else globalThis.self = previous;
  });
  await import("../dist/worker.js");
  let now = 0;
  t.mock.method(performance, "now", () => (now += 100));
  for (const puzzle of [shade(false), shade(true), path(), outside()]) {
    for (const groups of puzzle.field?.digits ? [undefined, ["digits"], ["layout"]] : [undefined]) {
      const cap = 3;
      const expected = new Engine(puzzle, undefined, groups).trueCandidates(cap);
      const job = { op: "candidates", cap, groups, check: true, preview: true, priority: 3 };
      replies.length = 0;
      self.onmessage({ data: { id: 1, puzzle, job } });
      assert.equal(replies.at(-1).error, undefined);
      assert.equal(replies[0].bounds.length, expected.masks.length);
      assert(replies.length > 2);
      for (const { result, progress } of replies.slice(1, -1)) {
        assert(progress);
        assert.equal(result.check, undefined);
        result.masks.forEach((mask, i) => {
          const confirmed = mask & ~result.pending[i];
          assert.equal(confirmed & ~expected.masks[i], 0);
          assert.equal(expected.masks[i] & ~mask, 0);
          for (let d = 0; d < 4; d++) {
            const k = i * 16 + d;
            if (!(confirmed & (1 << d))) continue;
            if (result.counting[i] & (1 << d)) assert(result.frequency[k] <= expected.frequency[k]);
            else assert.equal(result.frequency[k], expected.frequency[k]);
          }
        });
      }
      const final = replies.at(-1).result;
      assert.deepEqual(final.masks, expected.masks);
      assert.deepEqual(final.frequency, expected.frequency);
      assert.equal(final.check, undefined);
      replies.length = 0;
      self.onmessage({ data: { id: 2, puzzle, job: { ...job, preview: false } } });
      assert.equal(replies.length, 1);
      assert.deepEqual(replies[0].result, expected);
    }
  }
});
