import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { bit } from "../dist/rules.js";
import { blank, range, validate } from "../dist/model.js";
import { colorGroups } from "../dist/color-facts.js";
import { groupChoices, groupKey, readGroups } from "../dist/group-options.js";
import { colorMoves, combineHouseMoves, deriveColors, replayColors } from "../dist/color-logic.js";
import { startLogic, movesFor, applyMove, trace } from "../dist/logic.js";
import { makeHint, matchHints } from "../dist/logical-hints.js";
import { reaches, excludes } from "../dist/bypass.js";
import { settingExamples } from "../dist/setting-examples.js";

const example = () => settingExamples.find((e) => e.tool === "bands").make();
const bands = "123/456/789";
const modulo = "369/147/258";
const moves = (p, s) => combineHouseMoves(movesFor(p, s, false));

test("Two overlapping triples give a useful hint before any elimination", () => {
  const p = validate(JSON.parse(JSON.stringify(example())));
  const s = startLogic(p);
  const first = moves(p, s);
  assert.deepEqual(
    first.map((m) => m.title),
    ["Same group"],
  );
  const [link] = first;
  assert.deepEqual(link.sides, [[0, 3], []]);
  assert.equal(link.grouping, bands);
  assert.deepEqual(
    matchHints(9, p.hints, s, first).map((h) => h.status),
    ["ready", "waiting"],
  );
  const learned = applyMove(p, s, link);
  assert.equal(reaches(s, link), false);
  assert.equal(reaches(learned, link), true);
  assert.deepEqual(learned.masks, s.masks);
  assert.equal(learned.parity, undefined);
  const second = moves(p, learned);
  assert.deepEqual(
    matchHints(9, p.hints, learned, second).map((h) => h.status),
    ["known", "ready"],
  );
  const next = applyMove(p, learned, second[0]);
  assert.equal(next.masks[0], bit(4));
  assert.equal(next.masks[3], bit(4) | bit(5) | bit(6));
  assert.equal(reaches({ ...next, groupLinks: undefined }, link), true);
  assert.equal(reaches({ ...next, groupLinks: undefined }, { ...link, grouping: modulo }), false);
  assert.equal(reaches(s, link), false);
  assert.equal(trace(p, s, link, { chains: false, budget: 4 }).bypass, false);
  assert.ok(trace(p, s, undefined, { chains: false }).steps.some((m) => m.grouping === bands));
  assert.deepEqual(colorMoves(p, { ...s, visible: range(81) }, bands), []);
  assert.equal(p.hints.length, 2);
  p.elements[0].cells.pop();
  assert.ok(matchHints(9, p.hints, s, moves(p, s)).every((m) => m.status !== "ready"));
});

test("Overlapping lines can link the same cells independently in different partitions", () => {
  const p = blank(9);
  p.elements = [
    { kind: "entropy", cells: [0, 1, 2, 12] },
    { kind: "modular", cells: [0, 1, 2, 12] },
  ];
  const s = startLogic(p);
  const links = colorMoves(p, s).filter((m) => m.sides);
  assert.deepEqual(
    links.map((m) => m.grouping),
    [bands, modulo],
  );
  assert.equal(excludes(links[0], links[1]), false);
  const hints = links.map((m) => makeHint(9, m, "Compare the ends."));
  for (const [a, b] of [links, links.slice().reverse()]) {
    const step = applyMove(p, s, a);
    assert.equal(reaches(step, b), false);
    const [remaining] = colorMoves(p, step);
    assert.equal(remaining.grouping, b.grouping);
    assert.deepEqual(
      matchHints(9, hints, step, [remaining])
        .map((m) => m.status)
        .sort(),
      ["known", "ready"],
    );
    const both = applyMove(p, step, b);
    assert.ok(links.every((m) => reaches(both, m)));
    assert.equal(colorMoves(p, both).length, 0);
    assert.equal(Object.keys(step.groupLinks).length, 1);
  }
  assert.equal(new Engine(p).search(1, 0).count, 1);
});

test("House quotas count a learned pair together only in active complete houses", () => {
  const p = example();
  delete p.hints;
  p.givenMarks.center.fill(0);
  p.givenMarks.center[6] = p.givenMarks.center[7] = 7;
  const s = startLogic(p);
  const [link] = colorMoves(p, s);
  const after = applyMove(p, s, link);
  const [count] = colorMoves(p, after);
  assert.equal(count.title, "Count linked groups");
  assert.equal(count.house, "Row 1");
  assert.deepEqual(count.remove, [
    [0, 7],
    [3, 7],
  ]);
  const engine = new Engine(p);
  assert.equal(engine.search(1).count, 1);
  for (const i of [0, 3]) {
    const d = engine.root.slice();
    d[i] &= 7;
    assert.equal(engine.search(1, 0, d).count, 0);
  }
  p.houses = { columns: true, rows: false, regions: true };
  assert.equal(colorMoves(p, after).length, 0);
});

test("User-defined pair tables prove the same fact and restore a custom grouping from a hint", () => {
  const p = blank(6);
  const { key, groups } = readGroups(6, "13 / 24 / 56");
  const table = range(6).map((i) => 63 ^ groups.find((g) => g.mask & bit(i + 1)).mask);
  p.elements = [
    [0, 1],
    [0, 6],
    [1, 6],
    [1, 7],
    [6, 7],
  ].map((cells) => ({ kind: "custom", cells, table }));
  validate(p);
  const s = startLogic(p);
  assert.equal(
    moves(p, s).some((m) => m.grouping === key),
    false,
  );
  const move = movesFor(p, s, false, key).find((m) => m.grouping === key && m.sides);
  assert.deepEqual(move.sides, [[0, 7], []]);
  assert.equal(new Engine(p).search(1).count, 1);
  p.hints = [makeHint(6, move, "What groups are left?")];
  const copy = validate(JSON.parse(JSON.stringify(p)));
  assert.equal(matchHints(6, copy.hints, s, moves(copy, s))[0].status, "ready");
  for (const grouping of ["", "3/4", "13/42/56", "13/24/56/", "__proto__", 1, {}, null])
    assert.throws(() => validate({ ...p, hints: [{ ...p.hints[0], grouping }] }));
  const sides = [[0], [7]];
  assert.throws(() => validate({ ...p, hints: [{ ...p.hints[0], sides }] }));
  p.elements.pop();
  assert.equal(
    colorMoves(p, s).some((m) => m.grouping === key && m.sides),
    false,
  );
});

test("Digit groupings have stable names and no extra entropy period above three bands", () => {
  for (let n = 4; n <= 16; n++) {
    for (const c of groupChoices(n)) {
      assert.equal(readGroups(n, c.key).key, c.key);
      assert.equal(readGroups(n, c.key.split("/").reverse().join("/")).key, c.key);
    }
    const p = blank(n);
    p.elements = [{ kind: "entropy", cells: [0, 1, 2, 3] }];
    if (n < 7) {
      assert.throws(() => colorMoves(p, startLogic(p)), /same and opposite/);
      continue;
    }
    const moves = colorMoves(p, startLogic(p));
    if (n > 9) assert.ok(moves.every((m) => !m.sides));
    if (n >= 7 && n <= 9) assert.ok(moves.some((m) => m.title === "Same group"));
  }
  assert.throws(() => readGroups(9, "123/4566/89"));
});

test("Every parallel suggestion and every walkthrough prefix preserves the full 4×4 answer set", () => {
  let seed = 234570;
  const pick = (n) => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) >>> 5) % n;
  const all = new Engine(blank(4)).search(300, 300).samples;
  assert.equal(all.length, 288);
  let checked = 0,
    relations = 0;
  for (const text of ["1/234", "12/34", "13/24", "1/24/3", "12/3/4", "1/2/3/4"]) {
    const choice = readGroups(4, text),
      { groups, key } = choice;
    const classify = (d) => groups.findIndex((g) => g.mask & bit(d));
    for (let t = 0; t < 40; t++) {
      const p = blank(4),
        reference = all[pick(288)];
      for (let c = 0; c < 2; c++) {
        const i = pick(16);
        if (pick(2)) p.givens[i] = reference[i];
      }
      for (let c = 0; c < 7; c++) {
        const a = pick(16),
          b = a % 4 === 3 ? a - 1 : a + 1;
        const eq = classify(reference[a]) === classify(reference[b]);
        const table = range(4).map((i) => groups[classify(i + 1)].mask ^ (eq ? 0 : 15));
        p.elements.push({ kind: "custom", table, cells: [a, b] });
      }
      if (t % 2)
        p.elements.push({ kind: "clone", label: "X", cells: range(16).filter((i) => reference[i] === 1) });
      // Independently filter the 288 classic answers using the printed tables.
      const answers = all.filter(
        (s) =>
          p.givens.every((v, i) => !v || s[i] === v) &&
          p.elements.every((e) =>
            e.table
              ? e.table[s[e.cells[0]] - 1] & bit(s[e.cells[1]])
              : e.cells.every((i) => s[i] === s[e.cells[0]]),
          ),
      );
      assert.ok(answers.length);
      let position = startLogic(p);
      const proof = deriveColors(p, position, groups);
      for (let j = 1; j <= proof.steps.length; j++) {
        const masks = replayColors(proof, j);
        for (const a of answers) assert.ok(a.every((d, i) => masks[i] & bit(d)));
      }
      for (let j = 0; j < 14; j++) {
        const offered = colorMoves(p, position, key);
        if (!offered.length) break;
        for (const m of offered) {
          assert.equal(reaches(position, m), false);
          const of = m.grouping ? classify : (d) => d % 2;
          if (m.sides) relations++;
          for (const row of answers) {
            for (const [i, mask] of m.remove) assert.equal(bit(row[i]) & mask, 0);
            if (m.sides) {
              const [first, other] = m.sides,
                group = of(row[first[0]]);
              assert.ok(first.every((i) => of(row[i]) === group));
              assert.ok(other.every((i) => of(row[i]) !== group));
            }
            checked++;
          }
        }
        position = applyMove(p, position, offered[pick(offered.length)]);
      }
    }
  }
  assert.ok(checked > 10000 && relations > 100);
});
