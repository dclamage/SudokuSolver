import assert from "node:assert/strict";
import test from "node:test";
import { Engine } from "../dist/engine.js";
import { fieldDescription, standalone } from "../dist/fields.js";
import { validate } from "../dist/model.js";
import { readPuzzLink, writePuzzLink } from "../dist/puzzlink.js";
import { setTapa, surveyTapa } from "../dist/tapa-analysis.js";
import {
  allTapaValues,
  tapaBase,
  loneQuestion,
  nextTapaOrder,
  parseTapa,
  printedTapa,
  tapaDigits,
  tapaMatches,
  tapaRing,
  tapaRule,
} from "../dist/tapa.js";
import { layoutArt, scene } from "../dist/scene.js";
import { review } from "../dist/review.js";
import { removals, without } from "../dist/removals.js";

const url = (data) => "https://puzz.link/p?tapa/" + data;
const open = (data) => readPuzzLink(url(data)).puzzle;
const reload = (p) => validate(JSON.parse(JSON.stringify(p)));

test("a player wildcard, exact zero and positive runs have different answer sets", () => {
  const p = open("4/4/k.p");
  assert.equal(p.field.emptyWildcard, true);
  assert.equal(p.field.clues[5], loneQuestion);
  assert.equal(writePuzzLink(reload(p)), url("4/4/k.p"));
  const q = structuredClone(p);
  delete q.field.emptyWildcard;
  assert.match(fieldDescription(q.field, 4), /positive/);
  assert.match(fieldDescription(p.field, 4), /zero or one/);
  assert.throws(() => writePuzzLink(q), /lone/);
  for (const puzzle of [p, q, p, q])
    assert.equal(new Engine(puzzle).search(2000).count, puzzle === p ? 1241 : 1213);
  const noClue = setTapa(p, 5, 0);
  assert.equal(writePuzzLink(noClue), url("4/4/v"));
  assert.equal(writePuzzLink(setTapa(noClue, 5, tapaBase)), url("4/4/k0p"));
  assert.equal(new Engine(setTapa(noClue, 5, tapaBase)).search(100).count, 28);
  assert.equal(writePuzzLink(setTapa(q, 5, parseTapa("1?"))), url("4/4/ka6p"));
  q.field.emptyWildcard = "true";
  assert.throws(() => validate(q), /wildcard/);
});

test("negation, case tables and removal reviews agree even for a completely light neighborhood", () => {
  for (const empty of [true, false, true]) {
    const allow = tapaRule(4, 5, loneQuestion, 0, false, empty);
    const reject = tapaRule(4, 5, loneQuestion, 0, true, empty);
    const ring = tapaRing(4, 5);
    for (let bits = 0; bits < 256; bits++) {
      const state = new Uint16Array(16).fill(2);
      let runs = 0;
      for (let i = 0; i < 8; i++) {
        if (!(bits & (1 << i))) continue;
        state[ring[i]] = 1;
        if (!(bits & (1 << ((i + 7) % 8)))) runs++;
      }
      const ok = !bits ? empty : runs === 1 || bits === 255;
      assert.equal(allow.filter(state.slice()), ok);
      assert.equal(reject.filter(state.slice()), !ok);
      state[5] = 1;
      assert.equal(reject.filter(state), true);
    }
    assert.equal(tapaMatches(4, parseTapa("??"), empty), false);
  }
  const p = open("4/4/k.p");
  p.field.clues.fill(2);
  p.field.clues[5] = loneQuestion;
  p.field.clues[15] = 1;
  assert.equal(new Engine(p).search(2).count, 1);
  assert.equal(review(p, -1, [5]).rows[0].verdict, "same");
  p.field.emptyWildcard = false;
  assert.equal(new Engine(p).search(2).count, 0);
});

test("shared samples respect the wildcard setting in replacement, placement, intentions and candidates", () => {
  const p = open("4/4/k3p");
  p.field.clues.fill(2);
  p.field.clues[15] = 1;
  p.field.clues[5] = 7;
  p.intentions = [{ cells: [15], layer: "layout", mask: 1, mode: "every", count: 1 }];
  for (const empty of [true, false]) {
    p.field.emptyWildcard = empty;
    const req = { cap: 8, prove: true, protect: true, wildcards: true };
    const after = surveyTapa(p, { ...req, cell: 5 }).options.find((r) => r.value === loneQuestion);
    const stamp = surveyTapa(setTapa(p, 5, 0), { ...req, value: loneQuestion }).options[0];
    for (const row of [after, stamp]) {
      assert.equal(row.total.count, Number(empty));
      assert.equal(row.joint.count, Number(empty));
    }
    assert.equal(new Engine(setTapa(p, 5, loneQuestion)).trueCandidates(1).masks[5], empty ? 2 : 0);
  }
});

test("all printed arrangements survive editing, serialization and writing the last cell", () => {
  let total = 0;
  for (const v of allTapaValues) {
    let text = tapaDigits(v);
    const seen = new Set();
    do {
      assert.ok(!seen.has(text));
      seen.add(text);
      total++;
      const p = setTapa(open("4/4/v"), 15, v, text);
      const copy = readPuzzLink(writePuzzLink(reload(p))).puzzle;
      assert.deepEqual(copy.field, p.field);
      assert.equal(printedTapa(copy.field, 15), text);
      const s = scene(4, []);
      layoutArt(s, 4, copy.field);
      assert.equal(s.overlays.map((a) => a.text).join(""), text);
      text = nextTapaOrder(text);
    } while (text !== tapaDigits(v));
  }
  assert.equal(total, 90);
  const p = open("5/5/3n5hchhajn2");
  assert.equal(printedTapa(p.field, 12), "311");
  assert.equal(writePuzzLink(p), p.puzzLinkSource);
  const q = without(
    p,
    removals(p).find((r) => r.kind === "field" && r.index === 12),
  );
  assert.equal(validate(q).field.printOrder[12], "");
  assert.equal(printedTapa(setTapa(q, 12, parseTapa("311")).field, 12), "113");
  assert.throws(() => setTapa(p, 12, parseTapa("311"), "221"), /match/);
  p.field.printOrder[12] = "<script>";
  assert.throws(() => validate(p), /printed/);
});

test("Tapa rejects bad groups, clipped data and unrepresented fixed shading", () => {
  for (const data of [
    "4/4/a",
    "4/4/ffu",
    "4/4/azu",
    "4/4/du",
    "4/4/G",
    "4/4/v.",
    "4/4/w",
    "4/4/u",
    "3/4/k.p",
    "4/4/a!u",
  ]) {
    assert.throws(() => open(data), data);
  }
  const p = standalone("tapa", 4);
  p.field.clues[0] = 1;
  assert.throws(() => writePuzzLink(p), /fixed/);
});
