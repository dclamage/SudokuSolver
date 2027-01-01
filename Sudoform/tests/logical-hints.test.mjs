import test from "node:test";
import assert from "node:assert/strict";
import { makeHint, matchHints, suggestHint } from "../dist/logical-hints.js";
import { settingExamples } from "../dist/setting-examples.js";
import { blank, validate } from "../dist/model.js";
import { applyMove, movesFor, startLogic } from "../dist/logic.js";
import { combineHouseMoves } from "../dist/color-logic.js";
import { scl } from "../dist/scene.js";
import { Engine } from "../dist/engine.js";

const example = () => settingExamples.find((e) => e.tool === "coloring").make();
const choices = (p, s) => combineHouseMoves(movesFor(p, s, false));
const match = (p, s, moves = choices(p, s)) => matchHints(p.n, p.hints, s, moves);

test("Hints follow live facts in either order, retaining a chosen house even after the list is grouped", () => {
  const p = example(),
    start = startLogic(p),
    links = choices(p, start);
  const after = links.reduce((s, m) => applyMove(p, s, m), start);
  const [balance] = choices(p, after);
  const column = { ...balance, ...balance.justifications[10] };
  assert.equal(column.house, "Column 2");
  p.hints = [
    makeHint(9, column, " Count the odds. ", " Down the second column. "),
    makeHint(9, links[1], "Five letters first"),
    makeHint(9, links[0], "Four letters next"),
  ];
  assert.deepEqual(
    match(p, start).map((m) => m.status),
    ["waiting", "ready", "ready"],
  );
  const first = suggestHint(match(p, start), links);
  assert.equal(first.hint.nudge, "Five letters first");
  assert.deepEqual(first.move, links[1]);
  for (const order of [links, links.slice().reverse()]) {
    const one = applyMove(p, start, order[0]);
    const next = suggestHint(match(p, one), choices(p, one));
    assert.deepEqual(next.move, order[1]);
    const both = applyMove(p, one, next.move);
    const current = choices(p, both);
    const all = match(p, both, current);
    assert.deepEqual(
      all.map((m) => m.status),
      ["ready", "known", "known"],
    );
    const choice = suggestHint(all, current);
    assert.equal(choice.hint.direction, "Down the second column.");
    assert.equal(choice.move.house, "Column 2");
    assert.equal(current[0].house, "Row 1");
    assert.equal(choice.move.remove.length, 45);
    const finished = applyMove(p, both, choice.move);
    assert.ok(match(p, finished).every((m) => m.status === "known"));
  }
});

test("A player who independently cleared part of a move sees only the remaining work", () => {
  const p = blank(4),
    s = startLogic(p);
  p.elements = [{ kind: "even", cells: [0, 1] }];
  const initial = choices(p, s).find((m) => m.remove.length === 2);
  assert.ok(initial);
  p.hints = [makeHint(4, initial, "Look at the highlighted cells.")];
  const one = applyMove(p, s, { ...initial, remove: [initial.remove[0]] });
  const remaining = { ...initial, remove: [initial.remove[1]] };
  const [live] = match(p, one, [remaining]);
  assert.equal(live.status, "ready");
  assert.equal(live.move, remaining);
  assert.equal(match(p, one, [initial])[0].status, "review");
  assert.equal(match(p, one, [{ ...remaining, reason: "A different reason." }])[0].status, "review");
  assert.equal(match(p, one, [])[0].status, "waiting");
  assert.equal(match(p, applyMove(p, one, remaining), [])[0].status, "known");
});

test("No saved action can supply its own proof after a clue edit or in fog", () => {
  const p = example(),
    s = startLogic(p),
    list = choices(p, s);
  const record = makeHint(9, list[0], "Secret text");
  p.hints = [record];
  const forged = structuredClone(p);
  forged.hints[0].sides[1].pop();
  assert.equal(match(forged, s, list)[0].status, "review");
  assert.equal(match(forged, applyMove(p, s, list[0]), [])[0].status, "waiting");
  const edited = structuredClone(p);
  edited.elements = edited.elements.filter((e) => e.kind !== "dot" || e.cells[0] !== 2);
  const options = choices(edited, s);
  assert.equal(suggestHint(match(edited, s, options), options).hint, undefined);
  assert.equal(match(p, { ...s, visible: [0] }, list)[0].status, "review");
  assert.equal(matchHints(4, p.hints, s, list)[0].status, "review");
  assert.equal(suggestHint(match(p, s, []), []).move, undefined);
});

test("Placements require a fresh match. User text stays out of solver results and SudokuPad", () => {
  const p = blank(4);
  p.givens.splice(0, 3, 1, 2, 3);
  const s = startLogic(p),
    list = choices(p, s),
    single = list.find((m) => m.place);
  const before = scl(p),
    answers = new Engine(p).search(300, 300).samples;
  const tag = "<img src=x>";
  p.hints = [makeHint(4, single, tag, "Starting row")];
  const copy = validate(JSON.parse(JSON.stringify(p)));
  assert.equal(match(copy, s, list)[0].move, single);
  assert.equal(match(copy, applyMove(p, s, single))[0].status, "known");
  assert.equal(match(copy, s, [{ ...single, place: [3, 1] }])[0].status, "review");
  assert.deepEqual(new Engine(copy).search(300, 300).samples, answers);
  assert.deepEqual(scl(copy), before);
  assert.equal(copy.hints[0].nudge, tag);
});

test("Bounded project data rejects malformed or ambiguous move records", () => {
  const p = example(),
    h = makeHint(p.n, choices(p, startLogic(p))[0], "Hint");
  for (const change of [
    { version: 2 },
    { focus: [-1] },
    { sides: [[0], [0]] },
    { sides: [[], [2]] },
    { place: [0, 1] },
    { nudge: " " },
    { nudge: "x".repeat(361) },
    { direction: null },
    { remove: [[1, 0]] },
    { basis: 2 },
  ]) {
    assert.throws(() => validate({ ...p, hints: [{ ...h, ...change }] }), /logical hints/);
  }
  for (const hints of [null, true, [null], Array(129).fill(h)]) {
    assert.throws(() => validate({ ...p, hints }), /logical hints/);
  }
});

test("Worker checks the current logical position before returning steps and never seeds them from a witness", async (t) => {
  const old = globalThis.self;
  let reply;
  globalThis.self = { postMessage: (msg) => (reply = msg) };
  t.after(() => {
    if (old === undefined) delete globalThis.self;
    else globalThis.self = old;
  });
  await import("../dist/worker.js");
  const p = example();
  const s = startLogic(p);
  const request = (puzzle, position) => {
    reply = undefined;
    self.onmessage({
      data: { id: 1, puzzle, job: { op: "moves", guided: true, position, options: { chains: false } } },
    });
    return reply;
  };
  const valid = request(p, s);
  assert.deepEqual(valid.result, movesFor(p, s, false));
  assert.ok(valid.result.every((m) => m.sides && !m.remove.length));
  assert.match(request(p, { ...s, visible: [0, 1] }).error, /fog/);
  const conflict = { ...s, masks: s.masks.slice() };
  conflict.masks[0] = conflict.masks[1] = 1;
  assert.match(request(p, conflict).error, /contradiction/);
  const engine = new Engine(p),
    domains = engine.root.slice(),
    initial = Array.from(engine.root);
  domains[0] = domains[1] = 1;
  assert.equal(engine.boundedSearch(0, 0, 12000, domains).capped, false);
  assert.deepEqual(Array.from(engine.root), initial);
  assert.equal(engine.boundedSearch(0, 0, 12000).capped, true);
});

test("The guided example also follows a player who uses 28 before the house", () => {
  const p = settingExamples.find((e) => e.tool === "hints").make();
  assert.equal(p.hints.length, 4);
  const s = startLogic(p);
  for (const order of [
    [0, 1, 2, 3],
    [1, 0, 3, 2],
  ]) {
    let state = s;
    for (const index of order) {
      const m = match(p, state)[index];
      assert.equal(m.status, "ready");
      if (order[0] === 0) assert.equal(suggestHint(match(p, state), []).hint, p.hints[index]);
      state = applyMove(p, state, m.move);
    }
    assert.ok(state.masks.every((mask) => !(mask & 0x5555) || !(mask & 0xaaaa)));
    assert.ok(match(p, state).every((m) => m.status === "known"));
  }
});
