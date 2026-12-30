import test from "node:test";
import assert from "node:assert/strict";
import { blank, validate } from "../dist/model.js";
import { movesFor, startLogic, applyMove } from "../dist/logic.js";
import { Engine } from "../dist/engine.js";
import { board } from "../dist/board.js";

const classic = new Engine(blank(4)).search(288, 288).samples;
function verify(p, steps, valid, s = startLogic(p)) {
  const answers = classic.filter((a) => a.every((v, i) => s.masks[i] & (1 << (v - 1))) && valid(a));
  assert.ok(answers.length);
  for (const m of steps) {
    const next = applyMove(p, s, m);
    for (const a of answers) {
      assert.ok(
        a.every((v, i) => next.masks[i] & (1 << (v - 1))),
        m.reason,
      );
      if (m.chain) {
        const truth = m.chain.map((pt) => (pt.cells ?? [pt.cell]).some((i) => a[i] === pt.digit) === pt.on);
        assert.ok(!truth[0] && truth.at(-1));
        for (let i = 1; i < truth.length; i++) assert.ok(!truth[i - 1] || truth[i], m.reason);
      }
    }
  }
}
test("a grouped chain draws all its locations and every implication holds", () => {
  const p = blank(4);
  p.givens = [0, 0, 0, 0, 3, 0, 0, 0, 2, 0, 0, 3, 4, 3, 2, 0];
  p.elements = [{ kind: "killer", cells: [0, 1], value: 3 }];
  const s = startLogic(validate(p));
  const moves = movesFor(p, s);
  const chain = moves.find((m) => m.title === "Grouped inference chain").chain;
  assert.ok(chain.some((x) => x.cells?.length === 2));
  assert.match(board(p, { selected: [], hidden: new Set(), mask: s.masks, chain }), /class="chain-group"/);
  verify(p, moves, (a) => a[0] + a[1] === 3);
  p.givens = [0, 2, 0, 0, 0, 4, 0, 0, 2, 1, 4, 3, 0, 0, 2, 1];
  const more = movesFor(p, startLogic(p));
  assert.ok(more.some((m) => m.title === "Almost locked set chain"));
  verify(p, more, (a) => a[0] + a[1] === 3);
});
test("a Whispers line alternates across a house with too few high digits", () => {
  const p = blank(4);
  p.givens[2] = 3;
  p.elements = [{ kind: "whispers", cells: [0, 5, 1], value: 2 }];
  const moves = movesFor(validate(p), startLogic(p));
  const step = moves.find((m) => m.title === "Whispers alternation");
  assert.deepEqual(step.remove, [
    [0, 8],
    [5, 3],
    [1, 8],
  ]);
  assert.match(step.reason, /Row 1/);
  verify(p, moves, (a) => Math.abs(a[0] - a[5]) >= 2 && Math.abs(a[5] - a[1]) >= 2);
});
test("Renban ranges lock common digits and check possible locations for each set", () => {
  const p = blank(4);
  p.elements = [{ kind: "renban", cells: [0, 1, 2] }];
  p.givens[4] = 3;
  const valid = (a) => Math.max(...a.slice(0, 3)) - Math.min(...a.slice(0, 3)) === 2;
  const moves = movesFor(validate(p), startLogic(p));
  assert.ok(moves.some((m) => m.title === "Renban lock"));
  assert.deepEqual(moves.find((m) => m.title === "Renban ranges").remove, [[2, 11]]);
  verify(p, moves, valid);
  let count = 0;
  for (const answer of classic.filter(valid)) {
    const s = startLogic(blank(4));
    for (let i = 0; i < 16; i++) s.masks[i] = (1 << (answer[i] - 1)) | ((i * 37 + count * 7) & 15);
    const steps = movesFor(p, s);
    verify(p, steps, valid, s);
    count++;
  }
  assert.equal(count, 144);
});
