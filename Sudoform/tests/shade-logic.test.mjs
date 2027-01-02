import assert from "node:assert/strict";
import test from "node:test";
import { shadeSteps } from "../dist/shade-logic.js";
import { setTip, tipFor } from "../dist/count-logic.js";
import { validate, range } from "../dist/model.js";
import { readPuzzLink, writePuzzLink } from "../dist/puzzlink.js";
import { Engine } from "../dist/engine.js";

// Independent reachability and square checks on completed boards.
// Record both supported colors for every restriction of each valid answer.
function legal(width, colors, join, ban) {
  for (const tone of [1, 2]) {
    const cells = range(colors.length).filter((i) => colors[i] === tone);
    if (ban & tone)
      for (const i of cells)
        if (i % width < width - 1 && [i + 1, i + width, i + 1 + width].every((j) => colors[j] === tone))
          return false;
    if (!(join & tone) || !cells.length) continue;
    const reached = new Set([cells[0]]);
    for (const i of reached)
      for (const j of cells)
        if (
          Math.abs(Math.floor(i / width) - Math.floor(j / width)) + Math.abs((i % width) - (j % width)) ===
          1
        )
          reached.add(j);
    if (reached.size !== cells.length) return false;
  }
  return true;
}

test("Every local mark is forced on all extendable 2×3 and 3×2 states under all 16 rule combinations", () => {
  const found = new Set();
  for (const [width, height] of [
    [2, 3],
    [3, 2],
    [3, 3],
  ]) {
    const cells = range(width * height);
    for (const join of range(4))
      for (const ban of range(4)) {
        if (width === 3 && height === 3 && !(join === 3 && ban === 3)) continue;
        const states = new Map();
        for (const m of range(1 << cells.length)) {
          const answer = cells.map((i) => 1 + ((m >> i) & 1));
          if (!legal(width, answer, join, ban)) continue;
          for (const mask of range(1 << cells.length)) {
            const key = answer.map((v, i) => ((mask >> i) & 1 ? v : 0)).join("");
            let seen = states.get(key);
            if (!seen) states.set(key, (seen = new Uint8Array(cells.length)));
            cells.forEach((i) => (seen[i] |= answer[i]));
          }
        }
        for (const [key, support] of states) {
          const marks = Array.from(key, Number);
          for (const move of shadeSteps(width, marks, join, ban)) {
            found.add(move.derived.name);
            assert.ok(move.dark.length + move.light.length > 0);
            for (const i of move.dark) {
              assert.equal(marks[i], 0);
              assert.equal(support[i], 1, move.reason);
            }
            for (const i of move.light) {
              assert.equal(marks[i], 0);
              assert.equal(support[i], 2, move.reason);
            }
          }
          assert.equal(marks.join(""), key);
        }
      }
  }
  assert.equal(found.size, 5);
});

test("Yin-Yang hints walk the player example and store only evidence-matched private text", () => {
  const source = "https://puzz.link/p?yinyang/5/5/016612300";
  const q = readPuzzLink(source).puzzle;
  const answer = new Engine(q).search(2).solution;
  const f = q.field;
  let k = 0;
  while (f.clues.includes(0)) {
    const moves = shadeSteps(q.n, f.clues, f.connected, f.noSquare);
    assert.ok(moves.length);
    for (const m of moves) {
      for (const i of m.dark) assert.equal(answer[i], 1);
      for (const i of m.light) assert.equal(answer[i], 2);
    }
    const step = moves[0];
    setTip(f, step, "Look again.");
    assert.equal(tipFor(validate(q).field, step), "Look again.");
    if (!k) assert.equal(writePuzzLink(q), source);
    for (const i of step.dark) f.clues[i] = 1;
    for (const i of step.light) f.clues[i] = 2;
    assert.ok(!shadeSteps(q.n, f.clues, f.connected, f.noSquare).some((m) => tipFor(f, m)));
    k++;
  }
  assert.equal(k, 10);
  assert.deepEqual(f.clues, answer);
  f.tips[0].anchors = [0];
  assert.throws(() => validate(q));
});

test("Removing a distant barrier retracts a bridge and its saved nudge", () => {
  const marks = [1, 0, 0, 1, 2, 2, 2, 0, 0, 0, 0, 0];
  const move = shadeSteps(4, marks, 1, 0).find((m) => m.derived.name === "Required connection");
  assert.deepEqual(move.dark, [1, 2]);
  const tips = {};
  setTip(tips, move, "Try the only corridor.");
  marks[4] = 0;
  assert.ok(!shadeSteps(4, marks, 1, 0).some((m) => tipFor(tips, m)));
  assert.equal(shadeSteps(4, marks, 0, 0).length, 0);
});
