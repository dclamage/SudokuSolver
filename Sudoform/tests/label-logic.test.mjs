import test from "node:test";
import assert from "node:assert/strict";
import { blank, range, validate } from "../dist/model.js";
import { startLogic, applyMove, movesFor, trace } from "../dist/logic.js";
import { combineHouseMoves } from "../dist/color-logic.js";
import { makeHint, matchHints } from "../dist/logical-hints.js";
import { labelMoves, inspectLabel, labelList } from "../dist/label-logic.js";
import { learnLabel, initialLabels, different } from "../dist/label-state.js";
import { reaches, excludes } from "../dist/bypass.js";
import { settingExamples } from "../dist/setting-examples.js";
import { Engine } from "../dist/engine.js";
import { bit } from "../dist/rules.js";
const example = () => settingExamples.find((e) => e.tool === "identity").make();
const choices = (p, s) => combineHouseMoves(movesFor(p, s, false));

function verify(moves, solutions) {
  for (const m of moves)
    for (const solution of solutions) {
      if (m.label)
        for (const target of m.label.targets)
          assert.equal(solution[m.label.source] === solution[target], m.label.same, JSON.stringify(m));
      for (const [i, mask] of m.remove) assert.equal(mask & bit(solution[i]), 0);
    }
}

test("A label can propagate, merge and rule out positions while every digit remains possible", () => {
  const p = example(),
    start = startLogic(p),
    input = structuredClone(start);
  assert.deepEqual(new Engine(p).trueCandidates(1).masks, Array(36).fill(63));
  // All clues are invariant under relabeling. Fix the first row to
  // visit one representative from each orbit of 6! complete solutions.
  const fixed = structuredClone(p);
  fixed.givens.splice(0, 6, 1, 2, 3, 4, 5, 6);
  const solutions = new Engine(fixed).search(100, 100);
  assert.equal(solutions.count, 80);
  assert.equal(solutions.capped, false);
  const available = choices(p, start);
  assert.equal(available.length, 2);
  const [place, claim] = available;
  assert.equal(place.house, "Row 6");
  assert.equal(place.justifications[1].house, "Region 5");
  assert.deepEqual(place.label.targets, [32]);
  assert.deepEqual(claim.label.targets, [2, 8]);
  assert.equal(claim.title, "Label claiming");
  assert.equal(reaches(start, claim), false);
  assert.equal(excludes(claim, place), false);
  verify(available, solutions.samples);
  const afterClaim = applyMove(p, start, claim);
  assert.equal(reaches(afterClaim, claim), true);
  assert.equal(reaches(afterClaim, place), false);
  assert.ok(inspectLabel(p, start, 12).possible.includes(8));
  assert.ok(!inspectLabel(p, afterClaim, 12).possible.includes(8));
  const next = applyMove(p, start, place);
  const [merge] = choices(p, next);
  assert.equal(merge.title, "Merge labels");
  assert.equal(merge.label.name, "B");
  assert.deepEqual(merge.label.targets, [31]);
  assert.equal(reaches(start, merge), false);
  verify(choices(p, next), solutions.samples);
  const joint = applyMove(p, next, merge);
  assert.equal(reaches(joint, merge), true);
  assert.equal(inspectLabel(p, joint, 17).name, "A/B");
  assert.deepEqual(inspectLabel(p, joint, 17).copies, [0, 9, 17, 28, 31]);
  assert.deepEqual(labelList(p, joint), [
    [0, "A/B"],
    [12, "C"],
  ]);
  verify(choices(p, joint), solutions.samples);
  const final = applyMove(p, joint, choices(p, joint)[0]);
  assert.deepEqual(final.masks, start.masks);
  assert.deepEqual(final.values, start.values);
  assert.deepEqual(inspectLabel(p, final, 0).copies, [0, 9, 17, 20, 28, 31]);
  assert.equal(choices(p, final).length, 0);
  assert.equal(trace(p, start, undefined, { chains: false }).steps.length, 3);
  assert.deepEqual(start, input);
});

test("Alternate houses count as label bypasses. Learning facts does not require changing masks", () => {
  const p = example(),
    s = startLogic(p);
  const [one, claim] = choices(p, s);
  const alt = trace(p, s, one, { chains: false });
  assert.equal(alt.bypass, true);
  assert.equal(alt.steps.length, 1);
  assert.equal(alt.steps[0].house, "Region 5");
  assert.equal(trace(p, s, one, { chains: false, wholeTechnique: true }).bypass, false);
  const next = applyMove(p, s, one);
  assert.equal(reaches(next, claim), true);
  const [merge] = choices(p, next);
  const h = makeHint(6, merge, "Can two letters agree?");
  const status = (s) => matchHints(6, [h], s, choices(p, s))[0].status;
  assert.equal(status(s), "waiting");
  assert.equal(status(next), "ready");
  assert.equal(status(applyMove(p, next, merge)), "known");
  assert.throws(() => validate({ ...p, hints: [{ ...h, label: { ...h.label, targets: [-1] } }] }));
});

test("Peer propagation survives word boundaries and order-independent unions", () => {
  for (const count of [36, 81, 256]) {
    const base = initialLabels(range(count), [
      [0, 1],
      [31, 32],
    ]);
    const same = (a, b) => ({ name: "A", source: a, targets: [b], same: true });
    const other = { name: "A", source: 0, targets: [count - 1], same: false };
    const a = learnLabel(learnLabel(base, other), same(0, 31));
    const b = learnLabel(learnLabel(base, same(31, 0)), other);
    assert.equal(a.key, b.key);
    assert.ok(different(a, 0, 1) && different(a, 0, 32) && different(a, 0, count - 1));
    assert.ok(!different(base, 0, count - 1));
    assert.throws(() => learnLabel(a, same(0, 32)));
    assert.throws(() => learnLabel(a, same(count - 1, 31)));
    assert.throws(() => learnLabel(a, { ...other, targets: [31] }));
  }
});

test("No required placements in disabled houses, optional branches, One Up or fog", () => {
  const p = example();
  p.houses = { rows: false, columns: false, regions: false };
  assert.equal(labelMoves(p, startLogic(p)).length, 0);
  p.houses.rows = true;
  assert.ok(labelMoves(p, startLogic(p)).every((m) => m.house?.startsWith("Row")));
  delete p.houses;
  p.oneUp = { walls: [] };
  assert.equal(startLogic(p).labels, undefined);
  delete p.oneUp;
  p.elements.push({ kind: "light", cells: [0] });
  assert.equal(startLogic(p).labels, undefined);
  const optional = blank(4);
  optional.elements = [
    {
      kind: "group",
      cells: [0, 6],
      group: {
        join: "any",
        children: [
          { kind: "clone", label: "A", cells: [0, 6] },
          { kind: "odd", cells: [0] },
        ],
      },
    },
  ];
  assert.equal(startLogic(optional).labels, undefined);
});

test("Every proposed step preserves the solution set of 300 regular and jigsaw puzzles", () => {
  const latin = blank(4);
  latin.houses = { rows: true, columns: true, regions: false };
  const all = new Engine(latin).search(600, 600).samples;
  assert.equal(all.length, 576);
  const jigsaw = [0, 0, 0, 1, 0, 1, 1, 1, 2, 2, 2, 3, 2, 3, 3, 3];
  function supports(regions) {
    const cells = range(4).map((j) => range(16).filter((i) => regions[i] === j));
    return all.filter((row) => cells.every((g) => new Set(g.map((i) => row[i])).size === 4));
  }
  const regular = supports(blank(4).regions),
    irregular = supports(jigsaw);
  assert.equal(regular.length, 288);
  let seed = 2108;
  const pick = (n) => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 6) % n;
  const techniques = new Set();
  for (let trial = 0; trial < 300; trial++) {
    const p = blank(4);
    const grid = trial % 2 ? irregular : regular;
    if (trial % 2) p.regions = jigsaw;
    const sample = grid[pick(grid.length)];
    const domains = sample.map((v) => bit(v) | pick(16));
    p.givenMarks = { center: domains, corner: range(16).fill(0) };
    for (let digit = 1; digit <= 1 + (trial % 3); digit++) {
      const cells = range(16).filter((c) => sample[c] === digit);
      const a = cells.splice(pick(4), 1)[0],
        b = cells.splice(pick(3), 1)[0];
      p.elements.push({ kind: "clone", cells: [a, b], label: "ABC"[digit - 1] });
    }
    const solutions = grid.filter(
      (row) =>
        row.every((v, i) => bit(v) & domains[i]) &&
        p.elements.every(({ cells: [a, b] }) => row[a] === row[b]),
    );
    assert.ok(solutions.length);
    let state = startLogic(validate(p));
    for (let step = 0; step < 32; step++) {
      const proposals = labelMoves(p, state);
      for (const m of proposals) {
        assert.equal(reaches(state, m), false);
        techniques.add(m.title);
      }
      verify(proposals, solutions);
      if (!proposals.length) break;
      assert.ok(step < 31);
      const move = proposals[pick(proposals.length)];
      state = applyMove(p, state, move);
      assert.ok(reaches(state, move));
    }
  }
  for (const name of ["Place a label", "Shared candidates"]) assert.ok(techniques.has(name), name);
});

test("Pointing and claiming remove possible label positions without removing a single digit", () => {
  for (const pointing of [true, false]) {
    const p = blank(6);
    p.elements = [{ kind: "clone", label: "X", cells: [0, 9] }];
    const domains = new Array(36).fill(0);
    domains[0] = domains[9] = 3;
    const lower = [19, 20],
      right = [16, 17];
    for (const cell of pointing ? lower : right) domains[cell] = 60;
    p.givenMarks = { center: domains, corner: new Array(36).fill(0) };
    const state = startLogic(validate(p));
    const moves = labelMoves(p, state);
    const step = moves.find((m) => m.title === (pointing ? "Label pointing" : "Label claiming"));
    assert.deepEqual(step.label.targets, pointing ? right : lower);
    assert.equal(reaches(state, step), false);
    const next = applyMove(p, state, step);
    assert.equal(reaches(next, step), true);
    assert.deepEqual(next.masks, state.masks);
    assert.ok(new Engine(p).search(0).capped);
    for (const i of step.label.targets) {
      const trial = structuredClone(p);
      trial.elements[0].cells.push(i);
      assert.equal(new Engine(validate(trial)).search(0).capped, false);
      assert.ok(!inspectLabel(p, next, 0).possible.includes(i));
    }
  }
});
