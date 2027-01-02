import assert from "node:assert/strict";
import test from "node:test";
import { readPuzzLink, writePuzzLink } from "../dist/puzzlink.js";
import { runSteps, linePatterns } from "../dist/run-logic.js";
import { runCells, pictureRuns } from "../dist/streams.js";
import { setTip, tipFor } from "../dist/count-logic.js";
import { standalone } from "../dist/fields.js";
import { Engine } from "../dist/engine.js";
import { validate, range } from "../dist/model.js";

const picture = "https://puzz.link/p?nonogram/6/6/12g1111h11112j12g11g21j11g3h";
const streams = "https://puzz.link/p?cts/5/5/03g21g.2g1h4h3h01g12g.h1h";
function apply(f, move) {
  for (const i of move.dark) {
    assert.equal(f.clues[i], 0);
    f.clues[i] = 1;
  }
  for (const i of move.light) {
    assert.equal(f.clues[i], 0);
    f.clues[i] = 2;
  }
}
function supported(moves, answers) {
  for (const m of moves) {
    assert.ok(m.dark.length + m.light.length > 0);
    for (const a of answers) {
      for (const i of m.dark) assert.equal(a[i], 1, m.reason);
      for (const i of m.light) assert.equal(a[i], 2, m.reason);
    }
  }
}
test("Line logic solves both player examples without reading a solution or an intention", () => {
  for (const url of [picture, streams]) {
    const q = readPuzzLink(url).puzzle,
      f = q.field;
    const answers = new Engine(q).search(2, 2).samples;
    assert.equal(answers.length, 1);
    let across = 0;
    while (f.clues.includes(0)) {
      const before = structuredClone(f);
      const moves = runSteps(q.n, f);
      assert.deepEqual(f, before);
      assert.ok(moves.length);
      supported(moves, answers);
      const m = moves[0],
        proof = m.proof;
      if (proof?.across !== undefined) {
        across++;
        assert.equal(proof.count, proof.patterns.length);
        assert.equal(proof.rejected.filter((v) => !v).length, 1);
        const survivor = proof.patterns[proof.rejected.indexOf(false)];
        assert.equal(survivor, 17);
        setTip(f, m, "What would that do to the three?");
        assert.equal(tipFor(f, runSteps(q.n, validate(q).field)[0]), "What would that do to the three?");
        const next = structuredClone(f);
        next.runs[1] = "*";
        assert.ok(!runSteps(q.n, next).some((move) => tipFor(next, move)));
      }
      apply(f, m);
    }
    assert.deepEqual(f.clues, answers[0]);
    assert.equal(across, url === picture ? 1 : 0);
  }
});
test("Only fresh line evidence can trigger a saved nudge, and text is excluded from player links", () => {
  const q = readPuzzLink(picture).puzzle,
    f = q.field;
  const first = runSteps(q.n, f)[0];
  const line = first.proof.line,
    at = runCells(q.n, line)[0];
  setTip(f, first, "Check the ends.");
  assert.equal(writePuzzLink(q), picture);
  assert.equal(tipFor(validate(structuredClone(q)).field, first), "Check the ends.");
  const matches = () => runSteps(q.n, f).some((m) => tipFor(f, m));
  const other = range(q.n * q.n).find((i) => !runCells(q.n, line).includes(i));
  f.clues[other] = 2;
  assert.ok(matches());
  f.clues[at] = 2;
  assert.ok(!matches());
  f.clues[at] = 0;
  f.runs[line] = "?";
  assert.ok(!matches());
  const copy = structuredClone(q);
  copy.field.tips.push(copy.field.tips[0]);
  assert.throws(() => validate(copy), /short hint/);
  for (const bad of [{ anchors: [-1] }, { basis: "" }, { text: "t".repeat(401) }, { premises: "9" }]) {
    const other = structuredClone(q);
    Object.assign(other.field.tips[0], bad);
    assert.throws(() => validate(other), /hint/);
  }
  setTip(f, first, "");
  assert.equal(f.tips.length, 0);
});
test("Dark and light square deductions depend on the corresponding rule", () => {
  const q = standalone("nonogram", 4),
    f = q.field;
  for (const tone of [1, 2]) {
    f.clues[0] = f.clues[1] = f.clues[5] = tone;
    f.noSquare = 3 - tone;
    assert.equal(runSteps(4, f).length, 0);
    f.noSquare = tone;
    const [step] = runSteps(4, f);
    assert.deepEqual(tone === 1 ? step.light : step.dark, [4]);
    assert.ok(step.reason.includes("2×2"));
  }
});
test("Parallel comparisons preserve every answer on ambiguous pictures and never reason from samples", () => {
  const q = standalone("nonogram", 4),
    f = q.field;
  let paired = 0,
    ambiguous = 0;
  for (let m = 0; m < 65536; m += 101) {
    pictureRuns(
      4,
      f,
      range(16).map((i) => ((m >> i) & 1 ? 1 : 2)),
    );
    const all = new Engine(q).search(128, 128);
    assert.ok(!all.capped);
    if (all.count > 1) ambiguous++;
    for (let i = 0; i < 16; i++) {
      const moves = runSteps(4, f);
      if (!moves.length) break;
      supported(moves, all.samples);
      if (moves[0].proof?.across !== undefined) paired++;
      apply(f, moves[0]);
    }
  }
  assert.ok(ambiguous > 100);
  assert.ok(paired > 0);
  assert.equal(linePatterns("*", Array(16).fill(0)).count, 65536);
  assert.equal(linePatterns("* ? *", Array(16).fill(0)).count, 65535);
});
