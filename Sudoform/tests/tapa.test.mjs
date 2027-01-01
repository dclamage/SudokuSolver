import test from "node:test";
import assert from "node:assert/strict";
import { standalone } from "../dist/field-editor.js";
import { fieldName, newField } from "../dist/fields.js";
import { blank, validate } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import {
  parseTapa,
  tapaDigits,
  tapaWildcards,
  tapaBase,
  tapaClues,
  tapaRing,
  tapaRule,
  tapaValue,
  tapaValues,
} from "../dist/tapa.js";
import { setTapa, surveyTapa } from "../dist/tapa-analysis.js";
import { describeProposal, propose } from "../dist/proposals.js";
import { review } from "../dist/review.js";
import { suggest } from "../dist/suggest.js";
import { scl } from "../dist/scene.js";

const n = 4;
const empty = standalone("tapa", 4);
const start = setTapa(empty, 0, tapaBase + 11);
const req = { cell: 6, cap: 100, protect: false };
const at = (rows, digits) => rows.options.find((r) => r.value === tapaBase + digits);
const exact = (count) => ({ count, capped: false });
const unique = setTapa(start, 6, tapaBase + 15);

test("Tapa tables join a wrapped run and preserve gaps off the board", () => {
  assert.equal(tapaValues.length, 23);
  assert.equal(tapaClues[255], tapaBase + 8);
  assert.equal(tapaClues[0], tapaBase);
  assert.equal(tapaClues[0b10010011], tapaBase + 13);
  assert.equal(tapaClues[0b10101010], tapaBase + 1111);
  assert.deepEqual(tapaRing(n, 0), [-1, -1, 1, 5, 4, -1, -1, -1]);
  assert.deepEqual(tapaRing(n, 15), [11, -1, -1, -1, -1, -1, 14, 10]);
  assert.equal(fieldName(start.field, start.field.clues[0]), "Tapa 1·1");
  assert.throws(() => setTapa(start, 0, 4 + 21));
  assert.throws(() => setTapa(start, 0, 4 + 44));
  for (const invalid of [3, -1, 4 + 31, 4 + 9, 4 + 1122, "15", 0.1]) {
    const q = structuredClone(start);
    q.field.clues[0] = invalid;
    assert.throws(() => validate(q));
  }
});

test("all shaded cells must connect, no black 2×2, and at least one black cell", () => {
  const e = new Engine(empty);
  assert.equal(e.search(4000, 0).count, 3755);
  const state = (...cells) => Uint16Array.from({ length: 16 }, (_, i) => (cells.includes(i) ? 1 : 2));
  assert.equal(e.propagate(state()), false);
  assert.equal(e.propagate(state(5)), true);
  assert.equal(e.propagate(state(5, 10)), false);
  assert.equal(e.propagate(state(5, 6, 9, 10)), false);
  const zero = new Engine(setTapa(empty, 0, tapaBase));
  assert.equal(zero.propagate(state(5)), false);
  assert.equal(zero.propagate(state(6)), true);
  const eight = new Engine(setTapa(empty, 5, tapaBase + 8));
  assert.equal(eight.propagate(state(0, 1, 2, 4, 6, 8, 9, 10)), true);
  assert.equal(new Engine(setTapa(empty, 0, tapaBase + 8)).search().count, 0);
});

test("switching a Tapa number can change the only answer or repair a broken draft", () => {
  const before = surveyTapa(unique, req);
  assert.deepEqual(before.current.public, exact(1));
  assert.equal(before.current.answer.join(""), "2111122111212111");
  assert.deepEqual(at(before, 5).total, exact(1));
  assert.deepEqual(at(before, 7).total, exact(8));
  assert.deepEqual(before.options.find((r) => r.value === 0).total, exact(58));
  const changed = setTapa(unique, 6, tapaBase + 5);
  assert.equal(new Engine(changed).firstAnswer().join(""), "2111122112211111");
  const failed = surveyTapa(setTapa(unique, 6, tapaBase + 1111), req);
  assert.deepEqual(failed.current.public, exact(0));
  assert.equal(at(failed, 15).status, "unique");
  assert.equal(at(failed, 5).status, "unique");
  assert.equal(unique.field.clues[6], 19);
});

test("a protected placement still reports its public count, even at a low cap", () => {
  const intended = {
    ...start,
    intentions: [{ cells: [9], layer: "layout", mask: 1, mode: "every", count: 1 }],
  };
  validate(intended);
  const options = surveyTapa(intended, { ...req, cap: 1, protect: true });
  assert.deepEqual(at(options, 5).total, exact(1));
  assert.equal(at(options, 5).status, "conflict");
  assert.equal(at(options, 15).status, "unique");
  assert.equal(at(options, 7).total.capped, true);
  const map = surveyTapa(intended, { cap: 8, value: tapaBase + 15, protect: false });
  assert.equal(map.total, 15);
  assert.deepEqual(
    map.options.filter((o) => o.status === "unique").map((o) => o.cell),
    [6, 9],
  );
  assert.throws(() => surveyTapa(start, { ...req, value: 5 }));
  assert.throws(() => surveyTapa(start, { ...req, cap: 0 }));
});

test("Tapa shading ignores digit positions when computing circular runs in a hybrid", () => {
  const q = blank(4);
  q.givens = Array.from("1234341221434321", Number);
  q.field = newField(4, "tapa", true);
  q.field.clues = unique.field.clues.slice();
  validate(q);
  const v = new Engine(q).firstAnswer();
  assert.equal(v.length, 32);
  assert.equal(tapaValue(v, 6, tapaRing(4, 6), 16), 19);
  assert.equal(surveyTapa(q, req).current.public.count, 1);
  q.field.allowed = [1, 3];
  assert.equal(new Engine(q).search().count, 0);
  const noDigits = standalone("tapa", 4);
  noDigits.field.clues[0] = 15;
  noDigits.field.clues[6] = 19;
  const result = scl(noDigits);
  assert.deepEqual(
    result.overlays.map((v) => v.text),
    ["1", "1", "1", "5"],
  );
  assert.match(result.metadata.rules, /eight neighbors/);
  assert.equal(result.overlays.length, new Set(result.overlays.map((v) => v.center.join(","))).size);
});

test("Find clues supplies Tapa numbers and Review clues can disprove them on open boards", () => {
  const chosen = suggest(start, { target: -1, types: ["tapa"], avoid: false, area: [], cap: 1000 });
  assert.ok(chosen.rows.length);
  for (const { clue, count } of chosen.rows) {
    assert.equal(clue.family, "tapa");
    assert.match(describeProposal(start, clue), /^Tapa /);
    const q = propose(start, clue);
    assert.equal(new Engine(q).search(4000, 0).count, count);
  }
  assert.deepEqual(
    review(unique).rows.map((r) => r.verdict),
    ["needed", "needed"],
  );
  assert.equal(review(setTapa(empty, 0, 5)).rows[0].verdict, "needed");
  const rule = tapaRule(4, 0, tapaBase + 11, 0, true);
  const states = new Uint16Array(16).fill(3);
  states[1] = states[4] = 1;
  states[5] = 2;
  assert.ok(rule.filter(states));
  assert.equal(states[0], 1);
  states[0] = 2;
  assert.equal(rule.filter(states), false);
});

test("positive wildcards, mixed runs and their negations match all 256 rings", () => {
  assert.equal(tapaWildcards.length, 19);
  assert.equal(parseTapa("?1?"), parseTapa("1??"));
  assert.equal(parseTapa("1?"), parseTapa("?1"));
  for (const text of ["9", "?0", "6?", "???1?", "33?", "00", "0?", ""])
    assert.equal(parseTapa(text), undefined);
  const ring = tapaRing(n, 6);
  for (const v of tapaWildcards) {
    const pattern = tapaDigits(v);
    assert.equal(parseTapa(pattern), v);
    const allow = tapaRule(n, 6, v),
      reject = tapaRule(n, 6, v, 0, true);
    for (let m = 0; m < 256; m++) {
      const raw = m.toString(2).padStart(8, "0");
      const at = raw.indexOf("0");
      const lengths = (raw.slice(at) + raw.slice(0, at))
        .split("0")
        .filter(Boolean)
        .map((s) => String(s.length));
      let match = lengths.length === pattern.length;
      for (const ch of pattern) {
        if (ch === "?") continue;
        const pos = lengths.indexOf(ch);
        if (pos < 0) match = false;
        else lengths.splice(pos, 1);
      }
      const b = new Uint16Array(n * n).fill(2);
      ring.forEach((cell, i) => (b[cell] = m & (1 << i) ? 1 : 2));
      assert.equal(allow.filter(b.slice()), match);
      assert.equal(reject.filter(b.slice()), !match);
    }
  }
});

test("wildcard swaps retain overlapping answers and agree with fresh counts and intentions", () => {
  const p = { ...unique, intentions: [{ cells: [9], layer: "layout", mask: 1, mode: "every", count: 1 }] };
  const options = surveyTapa(p, { ...req, wildcards: true, protect: true, prove: true });
  const first = new Engine(p).firstAnswer();
  for (const row of options.options) {
    const q = setTapa(p, row.cell, row.value);
    const answers = new Engine(q).search(1000, 1000).samples;
    assert.deepEqual(row.total, exact(answers.length));
    assert.deepEqual(row.joint, exact(answers.filter((a) => a[9] === 1).length));
    if (row.value === parseTapa("1?")) assert.ok(answers.some((a) => String(a) === String(first)));
  }
  const scan = surveyTapa(start, { value: parseTapa("?5"), cap: 10, protect: false, prove: true });
  assert.equal(scan.options.find((o) => o.cell === 6).status, "unique");
  const q = validate(JSON.parse(JSON.stringify(setTapa(unique, 6, parseTapa("5?")))));
  assert.deepEqual(new Engine(q).firstAnswer(), first);
  assert.ok(review(q).rows.some((r) => r.verdict === "needed"));
  const pad = scl(q);
  assert.ok(pad.overlays.some((item) => item.text === "?"));
  assert.match(pad.metadata.rules, /Each \? represents one run of any positive length/);
});
