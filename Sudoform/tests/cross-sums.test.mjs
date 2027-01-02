import test from "node:test";
import assert from "node:assert/strict";
import { checkGrid, gridEngine, framedGrid, publicGrid } from "../dist/custom-grid.js";
import { sumKey, scopeAtCell, changeBlocks, setCrossTotal } from "../dist/cross-sums.js";
import { compareCrossSums } from "../dist/cross-sum-survey.js";
import { gridBox, gridSVG } from "../dist/grid-svg.js";
import { analyzeGrid } from "../dist/grid-analysis.js";
import { bit } from "../dist/rules.js";
import { readPuzzLink, writeGridLink } from "../dist/puzzlink.js";

const read = (t) => readPuzzLink("https://puzz.link/p?" + t).grid;
const examples = ["kakuro/5/5/48la0.na0lh3l0Bn.0cl.c4a3", "kakuru/5/5/3.a+4+mD.S.bm+g+A.3"];
const across = sumKey(0, -1, "across");
const around = sumKey(0, 1, "around");

function verifyOptions(p, key, cap, prove) {
  const before = structuredClone(p);
  const result = compareCrossSums(p, key, cap, prove);
  assert.deepEqual(p, before);
  assert.equal(result.reason, undefined);
  assert.equal(result.options[0].total, undefined);
  assert.ok(result.options.length > 1);
  for (const o of result.options) {
    const q = structuredClone(p);
    setCrossTotal(q, key, o.total);
    const g = checkGrid(q);
    const { count, capped } = gridEngine(q, g).search(cap, 0);
    assert.deepEqual(o.answers, { count, capped }, JSON.stringify(o));
    if (Object.keys(p.intentions).length)
      assert.equal(o.intended, !!gridEngine(q, g, true).search(1, 0).count);
    else assert.equal(o.intended, undefined);
  }
  return result.options;
}
test("Sum repairs work even when the current puzzle is impossible and keep goals private", () => {
  for (const [i, t] of examples.entries()) {
    const p = read(t),
      key = sumKey(0, 0, i ? "around" : "across"),
      v = p.sums.totals[key];
    const solved = gridEngine(p).search(2, 1);
    assert.equal(solved.count, 1);
    assert.equal(writeGridLink(p), p.puzzLinkSource);
    assert.deepEqual(readPuzzLink(writeGridLink(p)).grid, p);
    p.sums.private = "do not copy";
    p.intentions[1] = bit(solved.solution[0]);
    const clean = publicGrid(p);
    assert.deepEqual(clean.intentions, {});
    assert.equal(clean.puzzLinkSource, undefined);
    assert.equal(clean.sums.private, undefined);
    assert.equal(writeGridLink(clean), p.puzzLinkSource);
    setCrossTotal(p, key, 45);
    const result = analyzeGrid({ grid: p, cap: 3, sum: { key, prove: true } });
    assert.equal(result.count, 0);
    const options = verifyOptions(p, key, 3, true);
    assert.deepEqual(options, result.sums.options);
    assert.deepEqual(
      options.find((o) => o.total === v),
      { total: v, answers: { count: 1, capped: false }, intended: true },
    );
    p.intentions[1] = bit(9);
    assert.equal(verifyOptions(p, key, 3, false).find((o) => o.total === v).intended, false);
    const g = checkGrid(p);
    assert.match(gridSVG(p, g, { sumKey: key }), /data-sum-key="130"/);
    assert.doesNotMatch(gridSVG(p, g), /data-sum-key/);
    assert.equal(g.lead, i ? 0 : 1);
    assert.equal(+gridBox(g).split(" ")[0], -g.margin - g.lead);
  }
});
test("Only numbered Kakuru clues require distinct neighbors beyond the no-touch rule", () => {
  const p = framedGrid("kakuru", 3, 2);
  p.intentions[0] = bit(1);
  p.intentions[2] = bit(1);
  const rows = verifyOptions(p, around, 3, false);
  assert.equal(rows[0].intended, true);
  assert.ok(rows.slice(1).every((o) => o.intended === false));
  assert.equal(rows.length, 22);
  assert.deepEqual(p.holes, []);
  setCrossTotal(p, around, -1);
  assert.equal(gridEngine(p).search(30000, 0).count, 28224);
  assert.equal(writeGridLink(p), "https://puzz.link/p?kakuru/3/2/._m");
  setCrossTotal(p, around);
  assert.equal(gridEngine(p).search(30000, 0).count, 28224);
  assert.equal(writeGridLink(p), "https://puzz.link/p?kakuru/3/2/.+m");
  p.intentions[2] = bit(9);
  verifyOptions(p, around, 100, true);
});
test("Cross sum totals and true candidate counts agree with complete small answer sets", () => {
  for (const kind of ["kakuru", "kakuro"]) {
    const p = framedGrid(kind, 2, 2),
      g = checkGrid(p);
    assert.equal(gridEngine(p).search(5000, 0).count, kind === "kakuru" ? 3024 : 4104);
    const key = kind === "kakuro" ? across : sumKey(0, 0, "around");
    verifyOptions(p, key, 3, false);
    p.intentions[65] = bit(1);
    verifyOptions(p, key, 100, true);
    setCrossTotal(p, key, 7);
    const r = gridEngine(p).search(5000, 5000);
    const a = analyzeGrid({ grid: p, candidates: true, cap: 5000 });
    assert.equal(a.count, r.count);
    for (let i = 0; i < r.solution.length; i++)
      for (let d = 1; d <= 9; d++)
        assert.equal(a.frequency[16 * i + d - 1], r.samples.filter((s) => s[i] === d).length);
    assert.equal(scopeAtCell(g.sums, 0, kind === "kakuro" ? "across" : "around"), key);
  }
});
test("Kakuro run edits retain attached halves and remove orphan totals, including exterior zeroes", () => {
  const p = framedGrid("kakuro", 3, 2),
    down = sumKey(-1, 0, "down");
  p.sums.totals = { [down]: 0, [across]: 6 };
  changeBlocks(p, [1]);
  assert.deepEqual(checkGrid(p).sums.get(across).cells, [0]);
  assert.equal(gridEngine(p).search(1).solution[0], 6);
  setCrossTotal(p, around, 9);
  setCrossTotal(p, around + 1, 4);
  changeBlocks(p, [0, 1]);
  assert.deepEqual(p.sums.totals, { [around]: 9, [around + 1]: 4 });
  changeBlocks(p, [0]);
  assert.deepEqual(p.sums.totals, {});
  assert.equal(gridEngine(framedGrid("kakuro", 10, 2)).search(1).count, 0);
});
test("Reject damaged sum links, forged clue positions, incompatible house rules and lossy exports", () => {
  for (const t of [
    "kakuro/2/2/n123",
    "kakuro/2/2/n12345",
    "kakuru/2/2/m0",
    "kakuru/2/2/z",
    "kakuro/2/1/xx",
    "kakuro/2/2/mA",
    "kakuru/2/2/l",
    "kakuru/2/2/+m",
    "kakuru/2/2/w",
    "kakuro/2/2/n+++1",
  ])
    assert.throws(() => read(t), t);
  const p = framedGrid("kakuru", 3, 2);
  for (const k of [0, 1, -1, around + 1, 2 ** 32 + around, NaN]) assert.throws(() => setCrossTotal(p, k, 4));
  for (const v of [0, -2, 46, 1.5, "7"])
    assert.throws(() => checkGrid({ ...p, holes: [1], sums: { kind: "kakuru", totals: { [around]: v } } }));
  assert.throws(() => checkGrid({ ...p, rows: true }));
  p.givens[1] = 2;
  assert.match(compareCrossSums(p, around, 3).reason, /Clear/);
  assert.throws(() => writeGridLink(p), /extra/);
  p.givens = {};
  p.clues.push({ kind: "unique", cells: [0, 1] });
  assert.throws(() => writeGridLink(p), /extra/);
  assert.throws(() => setCrossTotal(p, around, 16));
});
