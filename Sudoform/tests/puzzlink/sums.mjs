import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { open, playerURL, root } from "./player.mjs";
import { readPuzzLink, writeGridLink } from "../../dist/puzzlink.js";
import { checkGrid, gridEngine, framedGrid, coordKey, colOf, rowOf } from "../../dist/custom-grid.js";
import { sumKey } from "../../dist/cross-sums.js";

let trips = 0,
  checked = 0;
function compare(q) {
  const source = writeGridLink(q);
  const p = open(source),
    g = checkGrid(q);
  assert.equal(playerURL(p), source);
  const reread = readPuzzLink(playerURL(p)).grid;
  assert.deepEqual(reread.sums, q.sums);
  assert.deepEqual(
    reread.holes,
    q.holes.slice().sort((a, b) => a - b),
  );
  const cells = Array.from(p.board.cell),
    b = p.board;
  for (const c of cells) {
    const id = coordKey((c.by - 1) / 2, (c.bx - 1) / 2);
    assert.equal(g.holes.has(id), !!c.ques || c.qnum !== -1);
  }
  for (const scope of g.sums.values()) {
    const { col: x, row: y, key, axis } = scope;
    const c = x < 0 || y < 0 ? b.getex(2 * x + 1, 2 * y + 1) : b.getc(2 * x + 1, 2 * y + 1);
    const v = q.sums.totals[key];
    assert.equal(axis === "down" ? c.qnum2 : c.qnum, v === undefined ? -1 : v === -1 ? -2 : v);
  }
  trips++;
  return { p, cells: g.active.map((i) => b.getc(2 * colOf(i) + 1, 2 * rowOf(i) + 1)) };
}
function check(p) {
  p.checker.resetCache();
  return p.check(false).complete;
}
for (const genre of ["kakuro", "kakuru"]) {
  const data = readFileSync(join(root, "test/script/" + genre + ".js"), "utf8").match(/url:\s*"([^"]+)"/)[1];
  const { grid: q } = readPuzzLink("https://puzz.link/p?" + genre + "/" + data);
  const { p, cells } = compare(q),
    result = gridEngine(q).search(2);
  assert.equal(result.count, 1);
  cells.forEach((c, i) => (c.anum = result.solution[i]));
  assert.equal(check(p), true);
  cells[0].anum = -1;
  assert.equal(check(p), false);
  for (let w = 2; w <= 16; w++) {
    const h = 18 - w;
    for (const stride of [0, 2, 5, 11]) {
      const draft = framedGrid(genre, w, h);
      if (stride)
        for (let i = 0; i < w * h; i += stride) draft.holes.push(coordKey(Math.floor(i / w), i % w));
      const g = checkGrid(draft);
      let k = 0;
      for (const { key } of g.sums.values()) {
        const d = (k++ + w) % 7;
        if (d < 6) draft.sums.totals[key] = [genre === "kakuro" ? 0 : -1, 1, 9, 19, 20, 45][d];
      }
      compare(draft);
    }
  }
}
console.log(trips, "links, two valid and damaged controls");
if (!process.argv.includes("--sets")) process.exit(0);
function compareAll(q) {
  const { p, cells } = compare(q);
  const r = gridEngine(q).search(50000, 50000);
  assert.ok(!r.capped);
  const actual = new Set(r.samples.map((a) => a.join("")));
  assert.equal(actual.size, r.count);
  const url = playerURL(p);
  function assign(i, key) {
    if (i === cells.length) {
      assert.equal(check(p), actual.delete(key), url + " " + key);
      checked++;
      return;
    }
    for (let d = 1; d <= 9; d++) {
      cells[i].anum = d;
      assign(i + 1, key + d);
    }
  }
  assign(0, "");
  assert.equal(actual.size, 0);
  console.log(url, r.count, "answers");
}
for (const genre of ["kakuro", "kakuru"]) {
  compareAll(framedGrid(genre, 2, 2));
  const q = framedGrid(genre, 3, 2);
  if (genre === "kakuro") {
    q.sums.totals[sumKey(-1, 1, "down")] = 6;
    compareAll(q);
    q.holes = [1];
    q.sums.totals = { [sumKey(0, 1, "down")]: 3, [sumKey(0, 1, "across")]: 9 };
    compareAll(q);
    q.sums.totals[sumKey(1, -1, "across")] = 12;
    compareAll(q);
  } else {
    q.holes = [1];
    for (const v of [undefined, -1, 14, 15, 26, 35]) {
      q.sums.totals = v ? { [sumKey(0, 1, "around")]: v } : {};
      compareAll(q);
    }
  }
}
console.log(checked, "complete digit assignments", trips, "links");
