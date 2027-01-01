import assert from "node:assert/strict";
import test from "node:test";
import { Engine } from "../dist/engine.js";
import { validate, range } from "../dist/model.js";
import { typePuzzle } from "../dist/type-library.js";
import {
  countMarks,
  mineType,
  creek,
  playerCreek,
  crossCreek,
  readType,
  typeFormat,
  templateRules,
  editCount,
} from "../dist/puzzle-types.js";
import { countSteps } from "../dist/hybrid-logic.js";
import { compareRoom } from "../dist/room-survey.js";
import { readPuzzLink, writePuzzLink } from "../dist/puzzlink.js";
import { readCounts, writeCounts } from "../dist/puzzlink-codec.js";
import { mineRing } from "../dist/mines.js";

const player = (data) => "https://puzz.link/p?" + data;
const read = (data) => readPuzzLink(player(data)).puzzle;
const reload = (q) => validate(JSON.parse(JSON.stringify(q)));
const count = (q) => new Engine(reload(q)).search(65537, 0).count;
const sample = "mines/4/4/h10g32g4k20";

test("Independent color presence can require a different color than connectivity without changing old projects", () => {
  const old = typePuzzle(creek, 4);
  const current = read("creek/4/4/zk");
  const all = () => new Engine(current).search(65537, 65537).samples;
  assert.deepEqual(current.field.definition, playerCreek);
  assert.match(templateRules(playerCreek), /light cells, if any.*one cell must be dark/);
  assert.equal(writePuzzLink(current), player("creek/4/4/zk"));
  assert.throws(() => writePuzzLink(old), /Creek/);
  const layouts = all();
  assert.equal(layouts.length, 11506);
  assert.equal(count(old), layouts.length);
  for (const v of [1, 2]) {
    current.field.clues.fill(v);
    old.field.clues.fill(v);
    assert.equal(count(current), Number(v === 1));
    assert.equal(count(old), Number(v === 2));
  }
  current.field.clues.fill(0);
  for (const connected of [0, 1, 2, 3])
    for (const requiredColors of [0, 1, 2, 3]) {
      Object.assign(current.field.definition, { connected, requiredColors });
      for (const v of [1, 2]) {
        current.field.clues.fill(v);
        assert.equal(count(current), Number(!(requiredColors & (3 - v))));
      }
    }
});

test("A count fixes its own color only while present, even on a second tool", () => {
  const d = structuredClone(crossCreek);
  d.extra[0].fixed = 1;
  assert.throws(() => readType(d), /version/);
  d.format = typeFormat(d);
  const p = typePuzzle(d, 4),
    f = p.field;
  assert.equal(d.format, "pencilshire-type-3");
  assert.equal(count(p), 65536);
  editCount(f, 25, 2);
  assert.equal(count(p), 8192);
  assert.equal(countMarks(4, f)[0], 1);
  assert.equal(f.clues[0], 0);
  assert.deepEqual(countSteps(p)[0].light, [1, 4]);
  f.clues[0] = 2;
  assert.equal(count(p), 0);
  assert.deepEqual(
    compareRoom(p, 25, 2, true).map((r) => r.count),
    [2, 0, 0, 0],
  );
  editCount(f, 25, -1);
  assert.equal(count(p), 32768);
  assert.equal(countMarks(4, f)[0], 2);
  assert.match(templateRules(d), /Numbered cells must be dark/);
  for (const bad of [
    { ...creek, requiredColors: 0 },
    { ...d, requiredColors: 4 },
    { ...d, tool: { ...d.tool, fixed: 1 } },
    { ...mineType, tool: { ...mineType.tool, fixed: 0 } },
    { ...mineType, tool: { ...mineType.tool, fixed: 3 } },
    { ...mineType, tool: { ...mineType.tool, fixed: "1" } },
  ])
    assert.throws(() => readType(bad));
});

test("Fixed-center candidate tallies split definite and ambiguous boards correctly with both colors and intentions", () => {
  const p = typePuzzle(mineType, 4);
  const f = p.field;
  // Leave eight positions free, including the center. Exact sampling and
  // direct probes must agree for blank even when dark centers are forbidden.
  f.clues.fill(2, 8);
  f.counts[5] = 8;
  p.intentions = [{ cells: [5], mask: 1, layer: "layout", mode: "every", count: 0 }];
  for (const fixed of [1, 2])
    for (const tone of [1, 2]) {
      Object.assign(f.definition.tool, { fixed, tone });
      const before = reload(p);
      const allowed = range(256).map((m) => range(16).map((i) => ((m >> i) & 1 ? 1 : 2)));
      const ring = mineRing(4, 5);
      for (const cap of [1, 32, 256, 512]) {
        const options = compareRoom(p, 5, cap, true);
        for (const r of options) {
          const exact = allowed.filter(
            (v) => r.after === -1 || (v[5] === fixed && ring.filter((i) => v[i] === tone).length === r.after),
          );
          assert.equal(r.count, Math.min(cap, exact.length));
          assert.equal(r.capped, cap < exact.length);
          if (r.count)
            assert.equal(
              r.intended,
              exact.some((v) => v[5] === 1),
            );
        }
      }
      assert.deepEqual(p, before);
    }
});

test("Minesweeper as a custom type matches the specialized solver including zeroes, erasures and repairs", () => {
  const specialized = read(sample);
  const q = typePuzzle(mineType, 4);
  const f = q.field;
  f.counts = specialized.field.clues.map((x) => (x ? x - 4 : -1));
  assert.equal(writePuzzLink(q), player(sample));
  assert.equal(count(q), 1);
  assert.deepEqual(new Engine(q).search(2).solution, new Engine(specialized).search(2).solution);
  for (let at = 0; at < 16; at++) {
    const rows = compareRoom(q, at, 10000, true);
    for (const r of rows) {
      const clone = structuredClone(specialized);
      clone.field.clues[at] = r.after < 0 ? 0 : r.after + 4;
      assert.equal(r.count, count(clone));
    }
  }
  f.counts.fill(-1);
  f.counts[0] = 8;
  assert.equal(count(q), 0);
  assert.equal(writePuzzLink(q), player("mines/4/4/8u"));
  assert.equal(compareRoom(q, 0, 5000, true)[1].count, 4096);
  f.counts[0] = 0;
  assert.deepEqual(countSteps(q)[0].light, [1, 4, 5]);
  const hybrid = typePuzzle(mineType, 4, "sudoku");
  hybrid.field.counts[0] = 0;
  hybrid.field.allowed = { dark: [1, 3], light: [2, 4] };
  assert.equal(count(hybrid), 0);
  hybrid.field.counts[0] = 2;
  assert.equal(count(hybrid), 144);
  const rows = compareRoom(hybrid, 0, 1000, true, undefined, "digits");
  assert.deepEqual(
    rows.map((r) => r.count),
    [288, 0, 0, 144, 0],
  );
});

test("Player export examines actual rules and artwork and keeps broken edge counts available for repair", () => {
  const q = read("creek/4/4/ezh");
  assert.equal(count(q), 0);
  assert.equal(compareRoom(q, 0, 1, true)[1].count, 1);
  assert.equal(writePuzzLink(q), player("creek/4/4/ezh"));
  const d = q.field.definition;
  d.name = "Anything";
  d.id = "example.another";
  assert.equal(writePuzzLink(q), player("creek/4/4/ezh"));
  d.tool.ink = "#000000";
  assert.throws(() => writePuzzLink(q), /style/);
  d.tool.ink = creek.tool.ink;
  d.tool.tone = 2;
  assert.throws(() => writePuzzLink(q), /tool/);
  assert.throws(() => read("creek/d/4/4/zk"), /option/);
  assert.throws(() => read("creek/4/4/zk."), /Extra/);
  for (const length of [1, 2, 5, 25, 289])
    for (const w of [1, 2, 3, 7, 20, 21, 35]) {
      const v = range(length).map((i) => (i % w ? -1 : i % 5));
      assert.deepEqual(readCounts(writeCounts(v), length), v);
    }
});
