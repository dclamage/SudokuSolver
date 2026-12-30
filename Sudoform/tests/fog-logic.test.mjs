import test from "node:test";
import assert from "node:assert/strict";
import { blank, validate, ruleGroup } from "../dist/model.js";
import { startLogic, movesFor, applyMove, trace, revealedBy } from "../dist/logic.js";
import { reaches, excludes } from "../dist/bypass.js";
import { Engine } from "../dist/engine.js";

const solved = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
function fixture() {
  const p = blank(4);
  p.givens = solved.slice();
  p.givens[3] = 0;
  p.givens[7] = 0;
  p.elements = [
    { kind: "light", cells: [0, 1, 2, 3] },
    { kind: "reveal", cells: [3, 4, 5, 6, 7] },
    { kind: "reveal", cells: [7, 8, 9, 10, 11, 12, 13, 14, 15] },
  ];
  return validate(p);
}
test("fog steps expose a second single and then give the rest of the puzzle", () => {
  const p = fixture(),
    s = startLogic(p);
  assert.deepEqual(s.values, [1, 2, 3, 0, ...Array(12).fill(0)]);
  const path = trace(p, s);
  assert.equal(path.solved, true);
  assert.deepEqual(
    path.steps.map((m) => m.place),
    [
      [3, 4],
      [7, 2],
    ],
  );
  assert.deepEqual(revealedBy(p, s, path.steps[0]), [4, 5, 6, 7]);
  assert.deepEqual(path.end.values, solved);
  assert.equal(path.end.visible.length, 16);
  assert.equal(s.visible.length, 4);
  const entries = Array(16).fill(0);
  entries[3] = 3;
  assert.equal(startLogic(p, entries, solved).visible.length, 4);
  entries[3] = 4;
  assert.equal(startLogic(p, entries, solved).visible.length, 8);
  assert.equal(startLogic(p, [], [], false).visible, undefined);
});
test("hidden givens and center lists cannot leak into moves, house arithmetic or chains", () => {
  const p = blank(4);
  p.elements = [
    { kind: "light", cells: [0, 1] },
    { kind: "thermo", cells: [0, 1, 2] },
    ruleGroup("all", [
      { kind: "killer", cells: [4, 5], value: 7 },
      { kind: "odd", cells: [0] },
    ]),
  ];
  p.givens[12] = 4;
  p.givenMarks = { center: Array(16).fill(0), corner: Array(16).fill(0) };
  p.givenMarks.center[5] = 8;
  const s = startLogic(validate(p));
  assert.deepEqual(s.masks, Array(16).fill(15));
  assert.deepEqual(movesFor(p, s), []);
  assert.ok(movesFor(p, startLogic(p, [], [], false)).length > 0);
  assert.equal(trace(p, s).solved, false);
  p.elements[0].cells.push(2);
  assert.ok(movesFor(p, startLogic(p)).some((m) => m.title === "Thermometer"));
});
test("seeing a given never fires a second trigger, and ordinary fog reveals neighbors", () => {
  const p = fixture();
  p.elements.push({ kind: "reveal", cells: [4, 12] });
  const s = startLogic(p);
  const step = movesFor(p, s)[0];
  const next = applyMove(p, s, step);
  assert.equal(next.values[4], 3);
  assert.equal(next.values[12], 0);
  assert.ok(!next.visible.includes(12));
  p.elements.length = 1;
  const normal = applyMove(p, startLogic(p), step);
  assert.deepEqual(normal.visible, [0, 1, 2, 3, 6, 7]);
});
test("a negative rule only acts across exposed edges and preserves a hidden dot exemption", () => {
  const p = blank(4);
  p.elements = [
    { kind: "light", cells: [0, 1] },
    { kind: "negativeDifference", cells: [] },
    { kind: "dot", cells: [0, 4], value: 1 },
  ];
  p.givens[0] = 1;
  const moves = movesFor(validate(p), startLogic(p));
  assert.deepEqual(
    moves.flatMap((m) => m.remove),
    [[1, 2]],
  );
  p.elements[0].cells.push(4);
  const after = movesFor(p, startLogic(p));
  assert.ok(after.some((m) => m.remove.some(([i, mask]) => i === 4 && mask === 12)));
  assert.ok(!after.some((m) => m.remove.some(([i, mask]) => i === 4 && mask & 2)));
});
test("bypass searches alternative orders after a route stalls and replays only legal steps", () => {
  const p = blank(4);
  p.givens = [1, 2, 3, 0, 0, 0, 1, 0, 2, 1, 0, 0, 0, 0, 2, 0];
  p.elements = [{ kind: "thermo", cells: [0, 1, 2] }];
  const s = startLogic(p);
  const target = movesFor(p, s, false).find((m) => m.title === "Hidden single" && m.place[0] === 15);
  const r = trace(p, s, target, { wholeTechnique: true, chains: false, budget: 24 });
  assert.ok(r.bypass);
  assert.ok(r.examined > r.steps.length);
  let pos = s;
  const solutions = new Engine(p).search(300, 300).samples;
  assert.ok(solutions.length);
  for (const step of r.steps) {
    assert.notEqual(step.title, target.title);
    assert.ok(!step.chain);
    assert.ok(movesFor(p, pos, false).some((m) => JSON.stringify(m) === JSON.stringify(step)));
    pos = applyMove(p, pos, step);
    for (const solution of solutions) assert.ok(solution.every((d, i) => pos.masks[i] & (1 << (d - 1))));
  }
  assert.deepEqual(r.end, pos);
  assert.ok(reaches(pos, target));
  const short = trace(p, s, target, { wholeTechnique: true, chains: false, budget: 1 });
  assert.equal(short.bypass, false);
  assert.ok(short.limited);
  assert.equal(short.examined, 1);
});
test("working on one part of a deduction does not count as a complete bypass", () => {
  const m = {
    title: "Pair",
    focus: [3, 2],
    remove: [
      [1, 8],
      [0, 4],
    ],
    reason: "",
  };
  const s = startLogic(blank(4));
  const step = { ...m, focus: [2, 3], remove: [[1, 8]] };
  assert.ok(excludes(m, step));
  assert.ok(!excludes(m, { ...step, title: "Other" }));
  assert.equal(reaches(applyMove(blank(4), s, step), m), false);
});
