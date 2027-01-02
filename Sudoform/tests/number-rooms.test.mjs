import test from "node:test";
import assert from "node:assert/strict";
import { framedGrid, gridEngine, checkGrid, publicGrid } from "../dist/custom-grid.js";
import { analyzeGrid } from "../dist/grid-analysis.js";
import { roomStyles, numberRoomPlan, paintNumberRoom, ordering, separation } from "../dist/number-rooms.js";
import { readPuzzLink, writeGridLink } from "../dist/puzzlink.js";
import { bit } from "../dist/rules.js";

const read = (t) => readPuzzLink("https://puzz.link/p?" + t).grid;
const sample = ["cojun/4/4/pd0hsoh3p3h", "ripple/4/4/9n8rigk14h32k", "meander/4/4/94g0f0i2n2h4"];
function solutions(p, honor = false) {
  const result = gridEngine(p, checkGrid(p), honor).search(10000, 10000);
  assert.equal(result.capped, false);
  return result.samples;
}
test("Room links keep their order, rules and visible digits while stripping annotations", () => {
  for (const text of sample) {
    const q = read(text);
    assert.equal(solutions(q).length, 1);
    assert.equal(writeGridLink(q), "https://puzz.link/p?" + text);
    assert.deepEqual(readPuzzLink(writeGridLink(q)).grid, q);
    const source = q.puzzLinkSource;
    q.intentions[0] = bit(1);
    q.rooms.private = "ignore";
    const clean = publicGrid(q);
    assert.equal(clean.rooms.private, undefined);
    assert.equal(clean.puzzLinkSource, undefined);
    assert.deepEqual(clean.intentions, {});
    assert.equal(writeGridLink(clean), source);
    q.clues.push({ kind: "unique", cells: [0, 1] });
    assert.throws(() => writeGridLink(q), /additional/);
  }
});
test("Painting a stripe separates leftovers and supports extending the selected room", () => {
  const q = framedGrid("rooms", 5, 3),
    r = q.rooms;
  paintNumberRoom(r, 5, [2, 7, 12]);
  assert.deepEqual(r.areas, [0, 0, 1, 2, 2, 3, 3, 1, 4, 4, 5, 5, 1, 6, 6]);
  paintNumberRoom(r, 5, [1, 6], 7);
  assert.equal(r.areas[1], r.areas[12]);
  assert.equal(checkGrid(q).symbols, 5);
  q.givens[1] = 5;
  paintNumberRoom(r, 5, [1]);
  assert.equal(checkGrid(q).symbols, 5);
  assert.equal(solutions(q).length, 0);
  assert.throws(() => writeGridLink(q), /exceeds/);
  const before = structuredClone(r);
  assert.throws(() => paintNumberRoom(r, 5, [0, 4]), /through sides/);
  assert.throws(() => paintNumberRoom(r, 5, [14], 0), /through sides/);
  assert.deepEqual(r, before);
});
test("Candidate frequencies and cell transfers match independently enumerated public and private answers", () => {
  const seen = new Set();
  for (const apart of Object.keys(separation))
    for (const order of Object.keys(ordering)) {
      const p = framedGrid("rooms", 4, 2);
      p.rooms = { apart, order, areas: [0, 0, 0, 1, 2, 2, 1, 1] };
      p.intentions[0] = bit(1);
      const before = solutions(p);
      const keys = new Set(before.map(String));
      const g = checkGrid(p);
      for (const [i, roomCell] of g.active.entries()) {
        const a = analyzeGrid({ grid: p, roomCell, cap: 1000, candidates: true });
        assert.equal(a.count, keys.size);
        if (a.count)
          for (let d = 1; d <= g.symbols; d++)
            assert.equal(a.frequency[16 * i + d - 1], before.filter((row) => row[i] === d).length);
        const destinations = new Set();
        for (const m of a.moves) {
          const j = m.to === undefined ? undefined : g.index.get(m.to);
          const k = p.rooms.areas[j];
          assert.ok(!destinations.has(k));
          destinations.add(k);
          const q = structuredClone(p);
          paintNumberRoom(q.rooms, 4, [i], j);
          const after = solutions(q);
          assert.equal(m.answers.count, after.length);
          assert.equal(
            m.intended,
            after.some((s) => s[0] === 1),
          );
          const common = after.filter((s) => keys.has(String(s))).length;
          assert.equal(m.kept.count, common);
          assert.equal(m.gained.count, after.length - common);
          assert.equal(m.lost.count, before.length - common);
          if (common > 0 && m.lost.count && m.gained.count) seen.add("overlap");
          if (!before.length && after.length) seen.add("repair");
          if (m.gained.count && m.lost.count && !common) seen.add("disjoint");
        }
      }
    }
  assert.deepEqual([...seen].sort(), ["disjoint", "overlap", "repair"]);
});
test("Capped room previews never infer a complete overlap from matching totals", () => {
  const p = framedGrid("rooms", 4, 2);
  p.rooms = { apart: "none", order: "none", areas: [0, 0, 0, 1, 2, 2, 1, 1] };
  const result = analyzeGrid({ grid: p, roomCell: 1, cap: 1 });
  assert.equal(result.capped, true);
  for (const move of result.moves) {
    assert.deepEqual(move.answers, { count: 1, capped: true });
    if (move.kept.capped) assert.equal(move.lost, undefined);
    else assert.equal(move.lost.capped, true);
  }
});
test("All sixteen room digits work, and malformed layouts fail without changing saved data", () => {
  const p = framedGrid("rooms", 2, 8);
  p.rooms.areas.fill(0);
  const g = checkGrid(p);
  g.active.forEach((id, i) => (p.givens[id] = 16 - i));
  assert.equal(solutions(p).length, 1);
  assert.deepEqual(readPuzzLink(writeGridLink(p)).grid.givens, p.givens);
  for (const settings of [
    { order: "bad" },
    { apart: "bad" },
    { areas: [0, 1, 1, 0] },
    { areas: [0] },
    { areas: [0, 1, 2, -1] },
  ])
    assert.throws(() => numberRoomPlan({ ...p.rooms, ...settings }, 2, 2));
  assert.throws(() => numberRoomPlan({ ...p.rooms, areas: Array(18).fill(1) }, 3, 6), /16/);
  for (const data of [
    "cojun/q/4/4/pd0hsoh3p3h",
    "cojun/4/4/pd0hsoh3p3hx",
    "cojun/4/4/pd0hsoh.p3h",
    "cojun/4/4/pd0hsoh5p3h",
    "ripple/2/2/vv",
  ])
    assert.throws(() => read(data));
  p.rooms.apart = roomStyles.suguru.apart;
  assert.throws(() => writeGridLink(p), /Cojun/);
});
