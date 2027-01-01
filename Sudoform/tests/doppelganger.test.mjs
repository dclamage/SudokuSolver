import test from "node:test";
import assert from "node:assert/strict";
import { newGrid, checkGrid, gridEngine, publicGrid, coordKey, includeZero } from "../dist/custom-grid.js";
import { gridSVG } from "../dist/grid-svg.js";
import { analyzeGrid } from "../dist/grid-analysis.js";
import { zeroOmissions } from "../dist/doppelganger.js";
import { bit, whisperTriangle } from "../dist/rules.js";

// Independent enumeration. Generate rows with one zero and distinct
// omissions, then derive all remaining omissions from the finished grid.
function completeFour() {
  const answers = [];
  const digits = [0, 1, 2, 3, 4],
    rows = [];
  const perms = (row, options) => {
    if (row.length === 4) {
      if (options[0]) rows.push(row);
      return;
    }
    for (const x of options)
      perms(
        [...row, x],
        options.filter((d) => d !== x),
      );
  };
  perms([], digits);
  const used = new Uint8Array(8),
    grid = [],
    lost = [];
  function visit(r, seen) {
    if (r === 4) {
      const missing = Array.from(used, (m) => digits.find((d) => !(m & (1 << d))));
      if (missing.includes(0) || new Set(missing.slice(0, 4)).size < 4 || new Set(missing.slice(4)).size < 4)
        return;
      for (let i = 0; i < 4; i++) {
        const j = grid[i].indexOf(0);
        if (new Set([lost[i], missing[j], missing[4 + 2 * (i >> 1) + (j >> 1)]]).size !== 3) return;
      }
      answers.push([...grid.flatMap((a, i) => [...a, lost[i]]), ...missing].map((d) => d + 1));
      return;
    }
    outer: for (const row of rows) {
      const omit = 10 - row[0] - row[1] - row[2] - row[3];
      if (seen & (1 << omit)) continue;
      for (let c = 0; c < 4; c++)
        if ((used[c] | used[4 + 2 * (r >> 1) + (c >> 1)]) & (1 << row[c])) continue outer;
      for (let c = 0; c < 4; c++) {
        used[c] |= 1 << row[c];
        used[4 + 2 * (r >> 1) + (c >> 1)] |= 1 << row[c];
      }
      grid[r] = row;
      lost[r] = omit;
      visit(r + 1, seen | (1 << omit));
      for (let c = 0; c < 4; c++) {
        used[c] ^= 1 << row[c];
        used[4 + 2 * (r >> 1) + (c >> 1)] ^= 1 << row[c];
      }
    }
  }
  visit(0, 0);
  return answers;
}

test("Doppelganger matches every order-four board, missing digit and frequency", () => {
  const p = newGrid("doppelganger", 4),
    g = checkGrid(p);
  const all = completeFour();
  assert.equal(all.length, 768);
  const en = gridEngine(p, g);
  const r = en.search(800, 800);
  assert(!r.capped);
  assert.deepEqual(r.samples.map(String).sort(), all.map(String).sort());
  assert.equal(
    new Set(r.samples.map((a) => a.filter((_, i) => i < 20 && i % 5 < 4).join())).size,
    all.length,
  );
  const tc = en.trueCandidates(250);
  assert.equal(tc.masks.length, 28);
  for (let i = 0; i < 28; i++)
    for (let d = 1; d <= 5; d++)
      assert.equal(tc.frequency[i * 16 + d - 1], all.filter((a) => a[i] === d).length);
  const { rows, columns, boxes } = g.omissions.missing;
  p.clues.push({ kind: "whispers", cells: [boxes[0], rows[1], columns[3]], value: 2 });
  const expected = all.filter((a) => Math.abs(a[24] - a[9]) >= 2 && Math.abs(a[9] - a[23]) >= 2);
  assert(expected.length && expected.length < all.length);
  assert.deepEqual(
    gridEngine(p, checkGrid(p)).search(800, 800).samples.map(String).sort(),
    expected.map(String).sort(),
  );
  p.intentions[rows[1]] = bit(expected[0][9]);
  const result = analyzeGrid({ grid: p, cap: 800, candidates: true });
  assert.equal(result.count, expected.length);
  assert.equal(result.privateAnswer[9], expected[0][9]);
  assert.equal(result.goals[0].id, rows[1]);
  const shared = JSON.parse(JSON.stringify(publicGrid(p)));
  assert.deepEqual(shared.intentions, {});
  assert.equal(gridEngine(shared, checkGrid(shared)).search(800, 0).count, expected.length);
});

test("missing positions stay separate from geometry, artwork and local givens", () => {
  const p = newGrid("doppelganger", 9);
  const g = checkGrid(p),
    { rows, columns, boxes } = g.omissions.missing;
  assert.equal(g.active.length, 108);
  assert.equal(g.houses.length, 30);
  assert.equal(g.name(rows[4]), "Row 5 missing");
  assert.equal(g.name(columns[0]), "Column 1 missing");
  assert.deepEqual(g.neighbors(coordKey(8, 8)).sort(), [coordKey(7, 8), coordKey(8, 7)].sort());
  assert.equal(g.neighbors(boxes[4]).length, 4);
  assert.match(gridSVG(p, g, { private: true }), /Box 9 missing/);
  for (const patch of [
    { format: "pencilshire-grid-2" },
    { holes: [0] },
    { symbols: 9 },
    { columns: false },
    { givens: { [rows[0]]: 1 } },
    { intentions: { [boxes[1]]: 1 } },
  ])
    assert.throws(() => checkGrid({ ...p, ...patch }));
  assert.throws(() => includeZero(p, false));
  assert.equal(p.firstDigit, 0);
  p.regions = false;
  const h = checkGrid(p);
  assert.equal(h.active.length, 99);
  assert(!h.index.has(boxes[4]));
  assert.equal(h.omissions.missing.rows[0], rows[0]);
  assert.equal(gridEngine(p, h).boundedSearch(2, 1, 12000)?.count, 2);
  assert.throws(() => newGrid("doppelganger", 16));
});

test("zero exclusions and deductions agree with exhaustive two- and three-way assignments", () => {
  for (const n of [2, 3]) {
    const rule = zeroOmissions(n === 3 ? [0, 1, 2, 3] : [0, 1, 2]);
    for (let pat = 0; pat < 7 ** n; pat++)
      for (const m of [1, 3, 6]) {
        const grid = Uint16Array.from([
          m,
          ...Array.from({ length: n }, (_, i) => 2 * (1 + (Math.floor(pat / 7 ** i) % 7))),
        ]);
        const expected = new Uint16Array(n + 1);
        const visit = (k, chosen) => {
          if (k === grid.length) {
            if (chosen[0] === 1 && new Set(chosen.slice(1)).size !== n) return;
            chosen.forEach((d, i) => (expected[i] |= d));
            return;
          }
          for (let d = 1; d < 16; d *= 2) if (grid[k] & d) visit(k + 1, [...chosen, d]);
        };
        visit(0, []);
        const ok = rule.filter(grid);
        assert.equal(ok, !!expected[0]);
        if (ok) assert.deepEqual(grid, expected);
      }
  }
});

test("the three gaps on a closed Whisper bound the sorted low, middle and high", () => {
  for (let n = 3; n <= 16; n++)
    for (let gap = 1; gap < n; gap++) {
      const b = new Uint16Array(3).fill((1 << n) - 1);
      const ok = whisperTriangle([0, 1, 2], n, gap).filter(b);
      let mask = 0;
      for (let a = 1; a <= n; a++)
        for (let m = a + gap; m <= n; m++)
          for (let z = m + gap; z <= n; z++) mask |= bit(a) | bit(m) | bit(z);
      assert.equal(ok, !!mask);
      if (ok) assert.deepEqual([...b], [mask, mask, mask]);
    }
  const p = newGrid("doppelganger", 6);
  p.clues.push({ kind: "whispers", cells: [0, 1, 64, 0], value: 2 });
  checkGrid(p);
  p.clues[0].cells = [0, 1, 64, 1];
  assert.throws(() => checkGrid(p));
});
