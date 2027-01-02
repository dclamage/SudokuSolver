import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { standalone, newField } from "../dist/fields.js";
import { applyClueEdit, exampleClues, clueProjector } from "../dist/example-clues.js";
import { exampleSurvey, guideExamples } from "../dist/example-survey.js";
import { blank, validate } from "../dist/model.js";
import { intendedAnswer } from "../dist/intentions.js";
import { readPuzzLink } from "../dist/puzzlink.js";

function verify(p, answer, limit) {
  const before = structuredClone(p);
  const { n, field } = p;
  const plan = exampleClues(n, field, answer);
  const initial = exampleSurvey(p, answer, limit);
  const final = exampleSurvey(p, answer, limit, true);
  let moves = 0;
  for (let i = 0; i < n * n; i++) {
    const edit = plan.edit(field.clues, i);
    if (!edit) {
      assert.equal(final[i], null);
      continue;
    }
    moves++;
    const q = structuredClone(p);
    applyClueEdit(q.field.clues, i, edit);
    const e = new Engine(validate(q));
    const result = e.boundedSearch(limit, 0, 2500);
    let expected;
    if (result) expected = { count: result.count, capped: result.capped };
    else {
      // Some Kurotto branches are expensive in ordinary search order.
      // Require enough distinct answers of the edited puzzle itself.
      const { samples } = e.sampleSpace(1, limit + 1, 2500, answer);
      assert.ok(new Set(samples.map((s) => s.join(","))).size > limit);
      expected = { count: limit, capped: true };
    }
    assert.deepEqual(final[i], expected);
    if (initial[i].count !== undefined) assert.deepEqual(initial[i], expected);
    const guided = e.boundedSearch(limit, limit + 1, 2000, e.root, answer);
    assert.ok(guided);
    assert.deepEqual({ count: guided.count, capped: guided.capped }, expected);
    assert.equal(
      new Set(guided.samples.map((s) => s.join(","))).size,
      expected.count + Number(expected.capped),
    );
    if (field.digits) q.givens = answer.slice(0, n * n);
    q.field.clues = q.field.clues.map((v, j) => v || answer[j + (field.digits ? n * n : 0)]);
    assert.deepEqual(new Engine(validate(q)).search(1).solution, answer);
  }
  assert.ok(moves);
  assert.deepEqual(p, before);
}

test("moving an island number can introduce new solutions while retaining the example", () => {
  const p = standalone("nurikabe", 4);
  p.field.clues[0] = p.field.clues[14] = 7;
  p.field.clues[2] = 5;
  const s = new Engine(p).search(2);
  assert.equal(s.count, 1);
  verify(p, s.solution, 3);
  const plan = exampleClues(4, p.field, s.solution);
  const moves = exampleSurvey(p, s.solution, 1, true);
  assert.deepEqual(moves[3], { count: 1, capped: true });
  assert.deepEqual(moves[4], { count: 1, capped: false });
  assert.equal(plan.edit(p.field.clues, 2), undefined);
  for (const [from, to] of [
    [2, 3],
    [3, 2],
    [14, 10],
    [10, 11],
    [11, 15],
  ]) {
    const edit = plan.edit(p.field.clues, to);
    assert.equal(edit.remove, from);
    applyClueEdit(p.field.clues, to, edit);
    assert.equal(p.field.clues[from], 0);
    assert.equal(p.field.clues.filter(Boolean).length, 3);
  }
});

for (const kind of ["mines", "cave", "kuromasu", "kurotto", "nurikabe"]) {
  test(
    kind + " clue offers preserve joint answers and count all public choices with and without intentions",
    () => {
      for (const digits of [false, true]) {
        const p = digits ? blank(4) : standalone(kind, 4);
        p.field = newField(4, kind, digits);
        if (kind === "nurikabe") {
          p.field.clues[0] = p.field.clues[14] = 7;
          p.field.clues[2] = 5;
        }
        if (kind === "kurotto") p.field.clues[5] = 4;
        if (kind === "mines") p.field.clues[6] = 4;
        if (kind === "cave" || kind === "kuromasu") p.field.clues[5] = 7;
        p.intentions = [{ cells: [0], mask: 2, layer: "layout", mode: "every", count: 1 }];
        const s = intendedAnswer(validate(p));
        assert.equal(s[digits ? 16 : 0], 2);
        verify(p, s, 4);
        delete p.intentions;
        verify(p, s, 1);
      }
    },
  );
}

test("every edit to the player examples agrees with an independent search including deletion", () => {
  for (const text of [
    "kurodoko/5/5/i7g5l2l2g4i",
    "cave/6/6/g3q2h3jbj3i3i2g",
    "kurotto/5/5/30m4h6h4m02",
    "mines/4/4/h10g32g4k20",
    "nurikabe/4/4/1h1k2k2",
  ]) {
    const p = readPuzzLink("https://puzz.link/p?" + text).puzzle;
    const s = new Engine(p).search(2);
    assert.equal(s.count, 1);
    verify(p, s.solution, 8);
  }
});

test("group totals deduplicate a wrap, reset per answer and fit a 255-cell component", () => {
  const p = standalone("kurotto", 16);
  const s = Array(256).fill(1);
  const { project } = clueProjector(16, p.field);
  s[136] = 2;
  assert.equal(project(s)[136], 260);
  s.fill(2);
  assert.equal(project(s)[136], 5);
  s[0] = s[2] = 1;
  assert.equal(project(s)[1], 7);
  p.field.clues[1] = 4;
  const plan = exampleClues(16, p.field, s);
  assert.equal(plan.edit(p.field.clues, 1), undefined);
  assert.equal(plan.edit(p.field.clues, 0), undefined);
  assert.deepEqual(plan.edit(p.field.clues, 255), { after: 5 });
  assert.throws(() => exampleClues(16, p.field, s.slice(0, 255)), /complete/);
  assert.throws(() => exampleSurvey(p, s, 0), /cap/);
  assert.throws(() => exampleClues(16, newField(16, "lits"), s), /numbered/);
});

test("sparse 9×9 boards offer distinct complete examples with editable positions and preserve public counts", () => {
  for (const k of ["mines", "kuromasu", "cave", "kurotto"]) {
    const p = standalone(k, 9);
    p.field.clues[0] = 2;
    const result = new Engine(p).search(3, 10);
    const before = structuredClone(result);
    const examples = guideExamples(p, result.samples);
    assert.equal(new Set(examples.map((a) => a.join(""))).size, examples.length);
    assert.ok(examples.length > 1 && examples.length <= 10);
    assert.deepEqual(guideExamples(p, result.samples), examples);
    assert.deepEqual(before, result);
    assert.ok(examples[0].slice(1).includes(2));
    assert.ok(examples[0].includes(1));
    for (const answer of examples) {
      const q = structuredClone(p);
      q.field.clues = answer;
      assert.equal(new Engine(q).search(1).count, 1);
    }
    p.intentions = [{ cells: [1, 2, 3], layer: "layout", mask: 2, mode: "every", count: 3 }];
    const intended = guideExamples(p);
    assert.ok(intended.length > 0);
    for (const answer of intended) assert.deepEqual(answer.slice(0, 4), [2, 2, 2, 2]);
    p.field.clues[1] = 1;
    assert.deepEqual(guideExamples(p), []);
  }
});

test("nearby samples and single flips classify sparse 9×9 edits as direct capped searches do", () => {
  for (const k of ["mines", "kuromasu", "cave", "kurotto"]) {
    const p = standalone(k, 9);
    p.field.clues[0] = 2;
    const examples = guideExamples(p, new Engine(p).search(3, 10).samples);
    verify(p, examples[0], 8);
    const plan = exampleClues(9, p.field, examples[0]);
    for (let i = 1; i < 81; i += 5) {
      const edit = plan.edit(p.field.clues, i);
      if (edit) applyClueEdit(p.field.clues, i, edit);
    }
    verify(p, examples[0], 2);
  }
});
test("a preferred sample changes order without constraining the public space", () => {
  const p = standalone("cave", 4);
  p.field.clues[5] = 7;
  const e = new Engine(p);
  const a = e.sampleSpace(2, 4096);
  assert.ok(a.complete);
  for (const preferred of [a.samples.at(-1), Array(16).fill(1)]) {
    const b = e.sampleSpace(2, 4096, Infinity, preferred);
    assert.ok(b.complete);
    const set = (space) => space.samples.map((s) => s.join("")).sort();
    assert.deepEqual(set(a), set(b));
    const count = e.boundedSearch(4096, 4096, 100000, e.root, preferred);
    assert.deepEqual(set(a), set(count));
  }
  assert.equal(e.search(4096).count, a.samples.length);
});

test("Piece examples paint public ship parts, water and circles and score every tap", () => {
  for (const kind of ["ships", "park"]) {
    const q = standalone(kind, 4);
    q.field.pieces = ["I2", "I1", "I1"];
    const result = new Engine(q).search(8, 8);
    const answer = result.samples[3];
    const plan = exampleClues(4, q.field, answer);
    for (let i = 0; i < 16; i++) {
      const v = plan.edit(q.field.clues, i).after;
      if (answer[i] === 2) assert.equal(v, 2);
      else if (kind === "park") assert.equal(v, 1);
      else assert.ok(v >= 3 && v <= 7);
    }
    const ship = answer.indexOf(1);
    q.field.clues[ship] = 1;
    const update = plan.edit(q.field.clues, ship);
    if (kind === "ships") assert.ok(update.after > 2);
    else assert.equal(update.after, 0);
    q.field.clues[answer.indexOf(2)] = 2;
    verify(q, answer, 4);
    verify(q, answer, 800);
  }
});
test("Hybrid inventory guides derive only from the layout after the digit layer", () => {
  for (const kind of ["ships", "park"]) {
    const q = blank(4);
    q.field = newField(4, kind, true);
    q.field.pieces = ["I3"];
    const answer = new Engine(validate(q)).search(1).solution;
    const plan = exampleClues(4, q.field, answer);
    const copy = structuredClone(q);
    for (let i = 0; i < 16; i++) applyClueEdit(copy.field.clues, i, plan.edit(copy.field.clues, i));
    assert.equal(copy.field.clues.filter((v) => v !== 2).length, 3);
    if (kind === "ships") assert.equal(copy.field.clues.filter((v) => v === 8).length, 1);
    copy.givens = answer.slice(0, 16);
    assert.deepEqual(new Engine(validate(copy)).search(2).solution, answer);
  }
});

test("A middle clue keeps both orientations even when the example shows a horizontal ship", () => {
  const p = standalone("ships", 5);
  p.field.pieces = ["I3", "I1", "I1"];
  const samples = new Engine(p).search(2000, 2000).samples;
  assert.equal(samples.length, 1878);
  for (const spacing of [1, 5]) {
    const answer = samples.find((a) => [12 - spacing, 12, 12 + spacing].every((i) => a[i] === 1));
    const edits = exampleSurvey(p, answer, 150, true);
    assert.deepEqual(edits[12], { count: 74, capped: false });
    verify(p, answer, 150);
  }
});
