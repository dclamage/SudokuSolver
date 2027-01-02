import test from "node:test";
import assert from "node:assert/strict";
import { blank, validate, range } from "../dist/model.js";
import { movesFor, startLogic, applyMove, trace } from "../dist/logic.js";
import { inspectLabel, addedLabels, labelList, labelMoves } from "../dist/label-logic.js";
import { makeHint, matchHints } from "../dist/logical-hints.js";
import { bit } from "../dist/rules.js";
import { readGroups } from "../dist/group-options.js";
import { identityMoves } from "../dist/group-identities.js";
import { reaches } from "../dist/bypass.js";
import { settingExamples } from "../dist/setting-examples.js";
import { Engine } from "../dist/engine.js";

const example = () =>
  validate(JSON.parse(JSON.stringify(settingExamples.find((e) => e.tool === "intersections").make())));
const moves = (p, s) => movesFor(p, s, false);

test("An entropic and modular proof introduces a local identity in either order", () => {
  const p = example();
  const saved = structuredClone(p);
  const tc = new Engine(p).trueCandidates(1);
  assert.equal(tc.masks[0], 254);
  assert.equal(tc.masks[12], 254);
  assert.equal(p.hints.length, 4);
  const start = startLogic(p);
  assert.ok(!start.labels);
  const both = moves(p, start);
  assert.equal(both.length, 2);
  for (const [a, b] of [both, both.slice().reverse()]) {
    const one = applyMove(p, start, a);
    assert.deepEqual(identityMoves(p, one), []);
    const linked = applyMove(p, one, b);
    const [claim] = moves(p, linked);
    assert.equal(claim.title, "Combine groups");
    assert.ok(!reaches(linked, claim));
    assert.deepEqual(
      matchHints(p.n, p.hints, linked, [claim]).map((m) => m.status),
      ["known", "known", "ready", "waiting"],
    );
    const named = applyMove(p, linked, claim);
    assert.ok(reaches(named, claim));
    assert.deepEqual(named.masks, start.masks);
    assert.deepEqual(labelList(p, named), [[0, "A"]]);
    assert.deepEqual(inspectLabel(p, named, 12).copies, [0, 12]);
    assert.equal(inspectLabel(p, named, 0).mask, 254);
    assert.deepEqual(addedLabels(p, named).filter(Boolean), ["A", "A"]);
    assert.deepEqual(identityMoves(p, named), []);
    const offered = moves(p, named);
    const next = matchHints(p.n, p.hints, named, offered);
    assert.deepEqual(
      next.map((m) => m.status),
      ["known", "known", "known", "ready"],
    );
    assert.equal(next.at(-1).move.title, "Shared candidates");
    const after = applyMove(p, named, next.at(-1).move);
    assert.equal(after.masks[0], 254);
    assert.equal(after.masks[12], 254);
    assert.equal(addedLabels(p, after)[12], "A");
    assert.equal(one.labels, undefined);
    assert.equal(linked.labels, undefined);
    assert.equal(
      reaches({ ...linked, masks: linked.masks.map((m, i) => (i === 0 || i === 12 ? bit(4) : m)) }, claim),
      true,
    );
  }
  const path = trace(p, start, undefined, { chains: false });
  assert.deepEqual(
    path.steps.map((m) => m.title),
    ["Same group", "Same group", "Combine groups", "Shared candidates"],
  );
  assert.deepEqual(p, saved);
  p.elements.pop();
  assert.ok(
    matchHints(9, p.hints, start, moves(p, start)).every(
      (m) => m.hint.title !== "Combine groups" || m.status !== "ready",
    ),
  );
});

function link(p, s, key, from, to) {
  const c = readGroups(p.n, key);
  const extra =
    c.kind === "parity"
      ? { parity: [[[from, to], []]] }
      : { groupLinks: { ...s.groupLinks, [c.key]: [[[from, to], []]] } };
  return { ...s, ...extra };
}

test("All pairs of nontrivial partitions on four digits agree with direct pair enumeration", () => {
  const p = blank(4),
    s = startLogic(p);
  const keys = [];
  function visit(parts, d) {
    if (d === 5) {
      if (parts.length >= 2) keys.push(parts.join("/"));
      return;
    }
    for (let i = 0; i <= parts.length; i++) {
      const next = parts.slice();
      next[i] = (next[i] ?? "") + d;
      visit(next, d + 1);
    }
  }
  visit([], 1);
  assert.equal(keys.length, 14);
  const same = (key, i, j) => key.split("/").some((d) => d.includes(i) && d.includes(j));
  const all = new Engine(p).search(300, 300).samples;
  for (const [index, a] of keys.entries())
    for (const b of keys.slice(index + 1)) {
      const state = link(p, link(p, s, a, 0, 6), b, 0, 6);
      const matches = all.filter((row) => same(a, row[0], row[6]) && same(b, row[0], row[6]));
      assert.ok(matches.length > 0);
      const [move] = identityMoves(p, state);
      assert.equal(
        !!move,
        matches.every((row) => row[0] === row[6]),
        a + " " + b,
      );
      if (!move) continue;
      const named = applyMove(p, state, move);
      for (const m of labelMoves(p, named))
        for (const row of matches) {
          if (m.label)
            for (const j of m.label.targets) assert.equal(row[m.label.source] === row[j], m.label.same);
          for (const [cell, mask] of m.remove) assert.equal(bit(row[cell]) & mask, 0);
        }
    }
});

test("A three-way split is required on eight digits and every link survives serialization", () => {
  const p = blank(8);
  const keys = ["1234/5678", "1256/3478", "1357/2468"];
  for (const key of keys) {
    const { groups } = readGroups(8, key);
    const table = range(8).map((i) => groups.find((g) => g.mask & bit(i + 1)).mask);
    p.elements.push({ kind: "custom", cells: [0, 12], table });
  }
  validate(p);
  assert.equal(new Engine(p).search(1, 0).count, 1);
  let s = startLogic(p);
  for (const key of keys) {
    assert.equal(identityMoves(p, s).length, 0);
    const choice = readGroups(8, key);
    const m = movesFor(p, s, false, key).find(
      (m) => m.sides && m.grouping === (choice.kind === "parity" ? undefined : choice.key),
    );
    assert.ok(m);
    s = applyMove(p, s, m);
  }
  const [combine] = identityMoves(p, s);
  assert.deepEqual(combine.partitions, keys);
  const h = makeHint(8, combine, "What if all three agree?");
  const copy = validate(JSON.parse(JSON.stringify({ ...p, hints: [h] })));
  const start = startLogic(copy);
  assert.equal(moves(copy, start).filter((m) => m.sides).length, 3);
  assert.equal(matchHints(8, copy.hints, s, moves(copy, s))[0].status, "ready");
  for (const partitions of [[], [keys[0], keys[0]], ["1/2"], false, [null], null])
    assert.throws(() => validate({ ...copy, hints: [{ ...h, partitions }] }));
  const withoutParity = { ...s, parity: undefined };
  assert.deepEqual(identityMoves(p, withoutParity), []);
});

test("Reusing an existing label and allocating a new one both respect printed letters", () => {
  const p = blank(4);
  p.elements.push({ kind: "clone", cells: [0, 6], label: "A" });
  let s = startLogic(p);
  const same = (from, to) => link(p, link(p, s, "12/34", from, to), "13/24", from, to);
  const joined = same(6, 9);
  const [reuse] = identityMoves(p, joined);
  assert.equal(reuse.label.name, "A");
  const known = applyMove(p, joined, reuse);
  assert.deepEqual(inspectLabel(p, known, 9).copies, [0, 6, 9]);
  assert.equal(known.labels.aliases, undefined);
  const another = same(1, 7);
  const [newName] = identityMoves(p, another);
  assert.equal(newName.label.name, "B");
  s = applyMove(p, another, newName);
  assert.deepEqual(labelList(p, s), [
    [0, "A"],
    [1, "B"],
  ]);
  assert.deepEqual(addedLabels(p, s).filter(Boolean), ["B", "B"]);
  assert.throws(() => identityMoves(p, same(0, 1)), /cannot match/);
  assert.deepEqual(identityMoves(p, { ...another, visible: [1, 7] }), []);
});
