import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { blank, validate, ruleGroup } from "../dist/model.js";
import { compile, bit } from "../dist/rules.js";
import { movesFor, startLogic } from "../dist/logic.js";
import { emptyChaos } from "../dist/chaos.js";
import { makeDefinition, parsePack, emptyPack, stampAt, instantiate } from "../dist/library.js";
import { impact } from "../dist/impact.js";
import { linkedClue, linkExample } from "../dist/link-presets.js";
import { declarations, parameterGroups } from "../dist/link-parameters.js";

const p = blank(4);
const all = new Engine(p).search(300, 300).samples;
const clue = (i, checks = "A==red", unknowns = "shared red = 1..4") =>
  linkedClue("Mystery", "", [[i]], checks, unknowns);
const puzzle = (...elements) => validate({ ...p, elements });
const count = (...elements) => new Engine(puzzle(...elements)).search(300, 0).count;

test("sharing is opt-in, uses intersected ranges and counts each grid only once", () => {
  assert.equal(all.length, 288);
  assert.equal(count(clue(0), clue(1, "A==red", "red=1..4")), 288);
  assert.equal(count(clue(0), clue(1)), 0);
  assert.equal(count(clue(0, "A<=red"), clue(1, "A<=red")), 288);
  assert.equal(
    count(clue(0), clue(6, "A==red", "shared red=3..6")),
    all.filter((a) => a[0] === a[6] && a[0] >= 3).length,
  );
  assert.equal(count(clue(0), clue(6, "A<=red", "shared red=5..6")), 0);
  assert.equal(count(clue(0, "A==shared", "shared=1..4")), 288);
  const spec = "shared red=1..4; offset=0..1";
  const local = (i) => clue(i, "A+offset==red", spec);
  assert.equal(count(local(0), local(6)), all.filter((a) => Math.abs(a[0] - a[6]) <= 1).length);
  const board = new Uint16Array(16).fill(15);
  board[0] = bit(2);
  const filter = compile(puzzle(local(0), local(6))).find((r) => r.source).filter;
  assert(filter(board));
  assert.equal(board[6], 7);
  board.fill(15);
  board[0] = bit(4);
  assert(filter(board));
  assert.equal(board[6], 12);
});

test("correlations survive projection onto shared names, including cycles and reversed order", () => {
  const a = clue(0, "x==y", "shared x=1..2; shared y=1..2");
  const b = clue(1, "y==z", "shared z=1..2; shared y=1..2");
  const c = clue(2, "x!=z", "shared x=1..2; shared z=1..2");
  assert.equal(count(a, b), 288);
  assert.equal(count(a, b, c), 0);
  a.linked.checks = "A%2 == (x+y)%2";
  b.linked.checks = "A%2 == (y+z)%2";
  assert.equal(count(a, b, c), all.filter((v) => v[0] % 2 !== v[1] % 2).length);
  assert.equal(count(clue(0, "red==9"), clue(6)), 0);
});

test("hidden regions and digits share values on fixed and discovered partitions", () => {
  const e = linkedClue(
    "Crossings",
    "",
    [[1, 2, 6, 5]],
    "count(A,d==1)==red",
    "shared red=0..3",
    [],
    [],
    ["border"],
  );
  for (const q of [p, { ...p, chaos: emptyChaos() }]) {
    const base = new Engine(q).search(20000, 20000);
    assert(!base.capped);
    const expected = base.samples.filter((a) => {
      const labels = q.chaos ? a.slice(16) : q.regions;
      return (
        a[1] ===
        [
          [1, 2],
          [2, 6],
          [6, 5],
        ].filter(([x, y]) => labels[x] !== labels[y]).length
      );
    });
    const r = new Engine(validate({ ...q, elements: [e, clue(1)] })).search(20000, 2);
    assert.equal(r.count, expected.length);
    assert(r.count > 0 && r.count < base.count);
  }
});

test("fog omits hidden declarations and still joins the visible ones", () => {
  const q = puzzle(clue(0), clue(6), clue(12, "A==red", "shared red=2..2"));
  q.givens = q.givens.slice();
  q.givens[0] = 1;
  const state = startLogic(q);
  state.visible = [0];
  assert.deepEqual(movesFor(q, state, false), movesFor({ ...q, elements: [q.elements[0]] }, state, false));
  state.visible.push(6);
  const moves = movesFor(q, state, false);
  assert.match(JSON.stringify(moves), /Shared red/);
  assert.deepEqual(moves, movesFor({ ...q, elements: q.elements.slice(0, 2) }, state, false));
});

test("disjoint names stay independent and oversized connected joins fail explicitly", () => {
  const list = Array.from({ length: 6 }, (_, i) => clue(i, "A>0", "shared x" + (i >> 1) + "=0..255"));
  assert.equal(parameterGroups(list).length, 3);
  assert.equal(count(...list), 288);
  const a = clue(0, "A>0", "shared x=1..64; shared y=1..64");
  const b = clue(1, "A>0", "shared y=1..64; shared z=1..64");
  const c = clue(2, "A>0", "shared z=1..64; shared x=1..64");
  assert.throws(() => puzzle(a, b, c), /4,096 combinations of shared/);
  assert.throws(() => puzzle(ruleGroup("any", [a, b])), /4,096 combinations of shared/);
  assert.throws(() => declarations("shared red"), /shared red =/);
});

test("portable mystery cages keep their shared sum in placement previews and solver counts", () => {
  const { rule } = linkExample("mystery", p);
  const q = puzzle(rule);
  const pack = { ...emptyPack(), rules: [makeDefinition(q, rule, "Rose", "example")] };
  const copy = instantiate(parsePack(JSON.stringify(pack)).rules[0]);
  const next = stampAt(copy, 4, 4);
  const expected = all.filter((a) => a[0] + a[1] === a[4] + a[5]).length;
  assert.equal(expected, 96);
  assert.equal(count(rule, next), expected);
  const r = impact(q, copy, 2, false, 4, 300);
  assert.equal(r.base, 288);
  assert.deepEqual(
    r.placements.map(({ count }) => count),
    [expected],
  );
  assert.equal(impact(q, copy, 2, false, 4, 3, { trialCap: 10 }).placements[0].count, 10);
  assert.equal(new Engine(puzzle(rule, stampAt(copy, 4, 1))).search(1).count, 0);
});

test("a digit needs a placement in every row and column for some common sum", () => {
  const q = blank(9);
  const { rule } = linkExample("mystery", q);
  q.elements = Array.from({ length: 12 }, (_, i) => stampAt(rule, 9, Math.floor(i / 3) * 9 + 3 * (i % 3)));
  // Each possible sum leaves at least one digit without a distinct
  // partner. Four rows cannot put that digit in just three free columns.
  const b = new Uint16Array(81).fill(511);
  assert.equal(
    compile(validate(q))
      .find((r) => r.source)
      .filter(b),
    false,
  );
  assert.equal(new Engine(q).search(1).visits, 0);
  q.houses = { rows: true, columns: false, regions: false };
  // Replace the three pairs with 19, 37 and 46 in every row.
  q.givens = Array.from({ length: 81 }, (_, i) => [1, 9, 2, 3, 7, 5, 4, 6, 8][i % 9]);
  assert.equal(new Engine(validate(q)).search(2).count, 1);
});

test("compact key supports keep repeated digits outside houses and agree with full enumeration", () => {
  const a = linkedClue("Pair", "", [[0, 6]], "sum(A)==red", "shared red=1..8");
  const b = linkedClue("Pair", "", [[1, 2]], "sum(A)==red", "shared red=1..8");
  const valid = all.filter((x) => x[0] + x[6] === x[1] + x[2]);
  assert(valid.some((x) => x[0] === x[6]));
  assert.equal(count(a, b), valid.length);
});
