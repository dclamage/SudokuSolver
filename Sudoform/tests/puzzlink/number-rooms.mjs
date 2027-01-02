import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { open, playerURL, root } from "./player.mjs";
import { readPuzzLink, writeGridLink } from "../../dist/puzzlink.js";
import { gridEngine, checkGrid } from "../../dist/custom-grid.js";

let trips = 0,
  checked = 0;
const genres = ["cojun", "ripple", "meander"];
function compare(p) {
  const source = playerURL(p);
  const { grid: q } = readPuzzLink(source);
  const g = checkGrid(q);
  assert.equal(writeGridLink(q), source);
  const groups = p.board.roommgr.components;
  for (const c of Array.from(p.board.cell)) {
    assert.equal(q.givens[g.active[c.id]] ?? -1, c.qnum);
    assert.equal(q.rooms.areas[c.id], groups.indexOf(c.room));
  }
  trips++;
  return q;
}
function fixture(id, w, h, pattern, mark) {
  const p = open(`https://puzz.link/p?${id}/${w}/${h}/`);
  const area = (i) => {
    const x = i % w,
      y = Math.floor(i / w);
    if (pattern === "rows") return y;
    if (pattern === "columns") return x;
    if (pattern === "step") return y % 2 === 1 && x === 0 ? y - 1 : y;
    return Math.floor(y / 2) * w + Math.floor(x / 2);
  };
  for (const b of Array.from(p.board.border)) b.ques = +(area(b.sidecell[0].id) !== area(b.sidecell[1].id));
  p.board.rebuildInfo();
  if (mark) for (const r of p.board.roommgr.components) r.clist[0].qnum = r.clist.length;
  return open(playerURL(p));
}

for (const id of genres) {
  const data = readFileSync(join(root, "test/script/" + id + ".js"), "utf8").match(/url:\s*"([^"]+)"/)[1];
  const p = open(`https://puzz.link/p?${id}/${data}`);
  const q = compare(p);
  const result = gridEngine(q).search(2);
  assert.equal(result.count, 1);
  for (const c of Array.from(p.board.cell)) if (c.qnum === -1) c.anum = result.solution[c.id];
  p.board.rebuildInfo();
  assert.ok(p.check(false).complete);
  Array.from(p.board.cell).find((c) => c.anum > 0).anum = -1;
  p.board.rebuildInfo();
  p.checker.resetCache();
  assert.ok(!p.check(false).complete);
  for (let w = 2; w <= 16; w++) {
    const h = 18 - w;
    for (const pattern of ["rows", "columns", "boxes", ...(w < 16 ? ["step"] : [])])
      compare(fixture(id, w, h, pattern, true));
  }
}
console.log(trips, "reference links, three valid and damaged answers");
if (!process.argv.includes("--sets")) process.exit(0);
// Enumerate all within-room permutations independently of inter-room
// rules, then compare each complete assignment with the player.
for (const id of genres) {
  for (const [w, h] of [
    [3, 2],
    [2, 3],
    [4, 3],
    [3, 4],
    [4, 4],
  ])
    for (const pattern of ["rows", "columns", "step", "boxes"]) {
      if (w === 4 && h === 4 && pattern !== "boxes") continue;
      const p = fixture(id, w, h, pattern, false),
        q = compare(p);
      const r = gridEngine(q).search(20000, 20000);
      assert.ok(!r.capped);
      const actual = new Set(r.samples.map((a) => a.join("")));
      assert.equal(actual.size, r.count);
      const groups = p.board.roommgr.components.map((group) => Array.from(group.clist));
      const cells = Array.from(p.board.cell);
      function enumerate(k, i = 0, used = 0) {
        if (k === groups.length) {
          const key = cells.map((c) => c.anum).join("");
          p.checker.resetCache();
          assert.equal(
            p.check(false).complete,
            actual.delete(key),
            id + " " + pattern + " " + w + "x" + h + " " + key,
          );
          checked++;
          return;
        }
        const group = groups[k];
        if (i === group.length) return enumerate(k + 1);
        for (let d = 1; d <= group.length; d++)
          if (!(used & (1 << d))) {
            group[i].anum = d;
            enumerate(k, i + 1, used | (1 << d));
          }
      }
      enumerate(0);
      assert.equal(actual.size, 0);
    }
}
console.log(checked, "permutation checks across", trips, "links");
