import assert from "node:assert/strict";
import test from "node:test";
import { deriveColors as derive, replayColors, combineHouseMoves, parityMoves } from "../dist/color-logic.js";
import { applyMove, startLogic, movesFor, trace } from "../dist/logic.js";
import { reaches, excludes } from "../dist/bypass.js";
import { colorGroups, colorFacts } from "../dist/color-facts.js";
import { blank, range, validate } from "../dist/model.js";
import { settingExamples } from "../dist/setting-examples.js";
import { Engine } from "../dist/engine.js";
import { bit } from "../dist/rules.js";

const deriveColors = (p, groups) => derive(p, startLogic(p), groups);
const example = () => settingExamples.find((e) => e.tool === "coloring").make();
const stepColors = (trace, count) =>
  replayColors(trace, count).map((mask) => (mask & 0x5555 ? (mask & 0xaaaa ? "?" : "O") : "E"));
test("The first two steps learn useful relationships before any mask changes", () => {
  const p = example(),
    before = structuredClone(p);
  const trace = deriveColors(validate(p));
  assert.deepEqual(
    trace.steps.map((s) => s.kind),
    ["relation", "relation", "quota"],
  );
  assert.deepEqual(trace.steps[0].sides, [
    [0, 2],
    [1, 3],
  ]);
  assert.deepEqual(trace.steps[1].sides, [
    [4, 6, 8],
    [5, 7],
  ]);
  assert.deepEqual(replayColors(trace, 2), Array(81).fill(511));
  assert.equal(stepColors(trace).filter((c) => c !== "?").length, 45);
  assert.equal(stepColors(trace).slice(0, 9).join(""), "????OEOEO");
  assert.equal(trace.steps[2].changes.length, 45);
  assert.deepEqual(p, before);
  p.elements.push({ kind: "little", cells: [4, 12, 20, 28, 36], value: 28 });
  const extended = deriveColors(validate(p));
  assert.deepEqual(extended.steps.slice(0, 3), trace.steps);
  assert.equal(extended.steps[3].kind, "sum");
  assert.match(extended.steps[3].reason, /E \+ G \+ I \+ C \+ E/);
  assert.equal(stepColors(extended).slice(0, 9).join(""), "EOEOOEOEO");
  assert.equal(stepColors(extended).filter((c) => c !== "?").length, 81);
  p.elements.at(-1).value = 29;
  assert.equal(stepColors(deriveColors(p)).slice(0, 9).join(""), "OEOEOEOEO");
  assert.throws(() => replayColors(extended, -1));
  assert.throws(() => replayColors({ ...trace, steps: [{ changes: [[0, 512]] }] }));
});

test("House balance respects disabled regions, off-grid intentions and cells without a 1–N rule", () => {
  const p = example();
  p.houses = { rows: false, columns: false, regions: false };
  p.intentions = [{ layer: "digits", cells: [0], mask: 1, mode: "every", count: 0 }];
  assert.equal(deriveColors(validate(p)).steps.length, 2);
  p.houses.columns = true;
  const proof = deriveColors(p);
  assert.equal(proof.steps.at(-1).kind, "quota");
  assert.match(proof.steps.at(-1).reason, /Column/);
  p.elements.push({ kind: "light", cells: [0] });
  assert.throws(() => deriveColors(p), /fog/);
});

test("Clone intersection uses public masks, then transfers parity through actual pair tables", () => {
  const p = blank(4);
  p.houses = { rows: false, columns: false, regions: false };
  p.givenMarks = { center: Array(16).fill(0), corner: Array(16).fill(0) };
  p.givenMarks.center[0] = 7;
  p.givenMarks.center[6] = 13;
  p.elements = [
    { kind: "clone", cells: [0, 6], label: "A" },
    { kind: "dot", cells: [6, 7], value: 1 },
    { kind: "dot", cells: [0, 1], value: 2 },
  ];
  const t = deriveColors(validate(p));
  assert.equal(t.steps[0].kind, "intersection");
  assert.deepEqual(t.steps[0].changes, [
    [0, 5],
    [6, 5],
  ]);
  assert.equal(stepColors(t).slice(0, 8).join(""), "OE????OE");
  assert.equal(t.steps.at(-1).kind, "pair");
  p.centerHints = true;
  assert.equal(
    stepColors(deriveColors(p)).every((c) => c === "?"),
    true,
  );
  p.elements.pop();
  p.elements.push({ kind: "custom", cells: [7, 8], table: [10, 5, 10, 5] });
  assert.equal(deriveColors(p).steps[0].sides[0].includes(8), true);
});

test("No reasoning from optional clone branches or partial house membership", () => {
  const p = blank(4);
  p.elements = [
    {
      kind: "group",
      cells: [0, 1],
      group: {
        join: "any",
        children: [
          { kind: "odd", cells: [0] },
          { kind: "dot", cells: [0, 1], value: 1 },
        ],
      },
    },
  ];
  assert.deepEqual(deriveColors(p).steps, []);
  p.houses = { rows: false, columns: false, regions: false };
  p.elements = [
    { kind: "sum", value: 6, cells: [0, 1, 2] },
    { kind: "clone", cells: [0, 2], label: "R" },
  ];
  assert.equal(stepColors(deriveColors(p)).slice(0, 3).join(""), "?E?");
});

test("Replay of every prefix preserves all solutions on a seeded set of 4×4 boards", () => {
  const answers = new Engine(blank(4)).search(300, 300).samples;
  assert.equal(answers.length, 288);
  let seed = 8275;
  const pick = (limit) => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) >>> 5) % limit;
  for (let trial = 0; trial < 170; trial++) {
    const p = blank(4),
      a = answers[pick(answers.length)];
    const digit = a[pick(16)];
    const clones = range(16).filter((i) => a[i] === digit);
    p.elements.push({ kind: "clone", label: "X", cells: clones });
    for (let i = 0; i < 2; i++) {
      const j = pick(16);
      p.givens[j] = a[j];
    }
    for (let i = 0; i < 4; i++) {
      const x = pick(4) * 4 + pick(3),
        y = x + 1;
      const cells = [x, y];
      if (a[x] + a[y] === 5 && i === 0) p.elements.push({ kind: "xv", cells, value: 5 });
      else if (Math.abs(a[x] - a[y]) === 1) p.elements.push({ kind: "dot", cells, value: 1 });
      else if (a[x] === 2 * a[y] || a[y] === 2 * a[x]) p.elements.push({ kind: "dot", cells, value: 2 });
      else p.elements.push({ kind: "difference", cells, value: Math.abs(a[x] - a[y]) });
    }
    const cells = [4, 9, 12];
    p.elements.push({ kind: "sum", cells, value: cells.reduce((s, i) => s + a[i], 0) });
    const engine = new Engine(validate(p));
    const sols = engine.search(300, 300);
    assert.ok(sols.count >= 1);
    // Each parallel suggestion must be sound on its own, including after
    // an arbitrary subset of the other relationships has been learned.
    let position = startLogic(p);
    for (let i = 0; i < 6; i++) {
      const list = parityMoves(p, position);
      if (!list.length) break;
      for (const move of list) {
        assert.equal(reaches(position, move), false);
        for (const row of sols.samples) {
          for (const [cell, mask] of move.remove) assert.equal(mask & bit(row[cell]), 0);
          if (move.sides) {
            const [left, right] = move.sides;
            const group = row[left[0]] % 2;
            assert.ok(left.every((j) => row[j] % 2 === group));
            assert.ok(right.every((j) => row[j] % 2 !== group));
          }
        }
      }
      position = applyMove(p, position, list[(trial + i) % list.length]);
    }
    for (const groups of [
      colorGroups(4, "parity"),
      colorGroups(4, "custom", "12/34"),
      colorGroups(4, "mod3"),
    ]) {
      const t = deriveColors(p, groups);
      for (const row of sols.samples) {
        const cls = (i) => groups.findIndex((g) => bit(row[i]) & g.mask);
        for (const step of t.steps) {
          for (const [i, mask] of step.changes) assert.ok(mask & bit(row[i]));
          if (step.sides) {
            const [l, r] = step.sides;
            assert.ok(l.every((i) => cls(i) === cls(l[0])));
            assert.ok(r.every((i) => cls(i) !== cls(l[0])));
          }
        }
      }
      const oracle = colorFacts(p, engine.trueCandidates(1), groups);
      const logical = colorFacts(p, { masks: replayColors(t) }, groups);
      assert.ok(logical.known <= oracle.known);
    }
  }
});

test("A bypass must prove an unlearned relation, even when no digit was removed", () => {
  const p = example(),
    start = startLogic(p);
  const initial = movesFor(p, start, false);
  assert.equal(initial.length, 2);
  const [first, second] = initial;
  assert.ok(initial.every((m) => !!m.sides && !m.remove.length));
  assert.equal(reaches(start, first), false);
  assert.equal(excludes(first, second), false);
  assert.equal(excludes(first, second, true), true);
  const one = applyMove(p, start, first);
  assert.deepEqual(one.masks, start.masks);
  assert.equal(reaches(one, first), true);
  assert.equal(reaches(one, second), false);
  assert.deepEqual(movesFor(p, one, false), [second]);
  const both = applyMove(p, one, second);
  const reversed = applyMove(p, applyMove(p, start, second), first);
  assert.deepEqual(both.parity, [first.sides, second.sides]);
  assert.deepEqual(reversed.parity, [second.sides, first.sides]);
  assert.deepEqual(movesFor(p, both, false), movesFor(p, reversed, false));
  const choices = movesFor(p, both, false),
    shown = combineHouseMoves(choices);
  assert.equal(choices.length, 27);
  assert.equal(shown.length, 1);
  assert.equal(shown[0].justifications.length, 27);
  assert.equal(shown[0].remove.length, 45);
  assert.equal(choices[0].justifications, undefined);
  const ruled = applyMove(p, both, shown[0]);
  assert.deepEqual(ruled.parity, both.parity);
  assert.deepEqual(ruled.masks, replayColors(deriveColors(p)));
  const byRow = trace(p, start, first, { chains: false });
  assert.equal(byRow.bypass, false);
  assert.ok(byRow.examined >= 2);
  const byHouse = trace(p, start, shown[0], { chains: false });
  assert.equal(byHouse.bypass, true);
  assert.equal(byHouse.steps.length, 3);
  assert.notEqual(byHouse.steps.at(-1).house, shown[0].house);
  assert.equal(trace(p, start, shown[0], { wholeTechnique: true, chains: false }).bypass, false);
  assert.equal(trace(p, start, undefined, { chains: false }).steps.length, 3);
});

test("An alternate derivation can establish both sides without recording the relationship", () => {
  const p = blank(4);
  p.elements = [
    { kind: "dot", value: 1, cells: [0, 1] },
    { kind: "odd", cells: [0] },
    { kind: "even", cells: [1] },
  ];
  const start = startLogic(p),
    move = parityMoves(p, start).find((m) => m.sides);
  const r = trace(p, start, move, { chains: false, wholeTechnique: true });
  assert.equal(r.bypass, true);
  assert.ok(r.steps.length > 0);
  assert.equal(r.end.parity, undefined);
  assert.equal(reaches(r.end, move), true);
  const wrong = { ...r.end, masks: r.end.masks.slice() };
  wrong.masks[0] = 10;
  assert.equal(reaches(wrong, move), false);
});

test("Logical color proposals are independent, including steps based on incomplete clone intersections", () => {
  const p = example();
  p.elements.push({ kind: "little", value: 28, cells: [4, 12, 20, 28, 36] });
  const s = startLogic(p),
    before = structuredClone(s);
  assert.ok(parityMoves(p, s).every((m) => m.sides));
  assert.deepEqual(s, before);
  const both = parityMoves(p, s).reduce((state, m) => applyMove(p, state, m), s);
  const balance = parityMoves(p, both).find((m) => m.house);
  const pos = applyMove(p, both, balance);
  const last = parityMoves(p, pos).find((m) => m.title.includes("parity"));
  assert.equal(last.remove.length, 36);
  assert.deepEqual(applyMove(p, pos, last).masks, replayColors(deriveColors(p)));
  assert.deepEqual(parityMoves(p, { ...pos, visible: range(81) }), []);
});
