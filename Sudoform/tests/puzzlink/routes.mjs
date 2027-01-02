import assert from "node:assert/strict";
import { open, playerURL } from "./player.mjs";
import { Engine } from "../../dist/engine.js";
import { readPuzzLink, writePuzzLink } from "../../dist/puzzlink.js";
import { routeEdges, edgeOffset } from "../../dist/route.js";

let trips = 0,
  checked = 0;
function compare(p) {
  const source = playerURL(p);
  const { puzzle: q } = readPuzzLink(source);
  assert.equal(writePuzzLink(q), source);
  const cells = Array.from(p.board.cell);
  const r = q.route;
  if (p.pid === "simpleloop")
    assert.deepEqual(
      r.cells,
      cells.map((c) => (c.ques === 7 ? 2 : 0)),
    );
  else {
    assert.equal(!!r.numbered, p.pid === "numlin");
    assert.equal(r.cover, p.pid === "numlin" || p.getConfig("dontpassallcell") ? "some" : "all");
    assert.deepEqual(
      r.marks,
      cells.map((c) => Math.max(0, c.qnum)),
    );
  }
  trips++;
  return q;
}
for (const n of [4, 5, 6, 9, 16]) {
  for (const id of ["simpleloop", "numlin", "arukone"]) {
    const p = open(`https://puzz.link/p?${id}/${n}/${n}/`);
    const cells = Array.from(p.board.cell);
    if (id === "simpleloop") {
      compare(p);
      for (const c of cells) {
        c.ques = 7;
        compare(p);
        c.ques = 0;
      }
    } else {
      for (const v of id === "arukone" ? [1, 15, 16, 26, 27, 33, 52] : [1, 15, 16, 255, 256, 999]) {
        cells[0].qnum = cells.at(-1).qnum = v;
        compare(p);
        if (id === "arukone") {
          p.setConfig("dontpassallcell", true);
          compare(p);
          p.setConfig("dontpassallcell", false);
        }
      }
    }
  }
}
console.log(trips, "reference links round-tripped");
if (!process.argv.includes("--sets")) process.exit(0);
// Enumerate every non-repeating path and cycle of the 4x4 cell graph.
// A mask encodes the 24 undirected edges, independent of orientation.
const edges = routeEdges(4, readPuzzLink("https://puzz.link/p?simpleloop/4/4//").puzzle.route);
const neighbors = Array.from({ length: 16 }, () => []);
edges.forEach(([i, j], k) => {
  neighbors[i].push([j, 1 << k]);
  neighbors[j].push([i, 1 << k]);
});
const paths = new Map(),
  cycles = new Map();
function add(map, key, mask) {
  if (!map.has(key)) map.set(key, new Set());
  map.get(key).add(mask);
}
for (let start = 0; start < 16; start++) {
  function visit(i, seen, mask) {
    if (i > start) add(paths, start * 16 + i, mask);
    for (const [j, edge] of neighbors[i]) {
      if (j === start && !(mask & edge)) add(cycles, seen, mask | edge);
      if (!(seen & (1 << j))) visit(j, seen | (1 << j), mask | edge);
    }
  }
  visit(start, 1 << start, 0);
}
function answers(p, masks) {
  const q = compare(p);
  const ref = open(playerURL(p));
  const b = ref.board;
  const borders = edges.map(([i, j]) => b.getb((i % 4) + (j % 4) + 1, (i >> 2) + (j >> 2) + 1));
  const solve = new Engine(q).search(10000, 10000);
  assert.ok(!solve.capped);
  const offset = edgeOffset(q);
  const actual = new Set(
    solve.samples.map((answer) =>
      edges.reduce((mask, _, k) => (answer[k + offset] === 1 ? mask | (1 << k) : mask), 0),
    ),
  );
  assert.equal(actual.size, solve.count);
  const expected = new Set();
  for (const mask of masks) {
    for (const [k, border] of borders.entries()) border.line = (mask >> k) & 1;
    b.rebuildInfo();
    ref.checker.resetCache();
    if (ref.check(false).complete) expected.add(mask);
    checked++;
  }
  assert.deepEqual(actual, expected, playerURL(p));
}
const simple = open("https://puzz.link/p?simpleloop/4/4/");
for (const [seen, masks] of cycles) {
  for (const c of Array.from(simple.board.cell)) c.ques = seen & (1 << c.id) ? 0 : 7;
  answers(simple, masks);
}
for (const id of ["numlin", "arukone", "arukone/e"]) {
  const p = open(`https://puzz.link/p?${id}/4/4/`);
  const cells = Array.from(p.board.cell);
  for (const [key, masks] of paths) {
    const a = cells[key >> 4],
      z = cells[key & 15];
    a.qnum = z.qnum = id === "numlin" ? 999 : 52;
    answers(p, masks);
    a.qnum = z.qnum = -1;
  }
  // Include all three matchings, with colliding bit positions and
  // crossing or overlapping path combinations for the player to reject.
  const corners = [
    [0, 3, 12, 15],
    [0, 12, 3, 15],
    [0, 15, 3, 12],
  ];
  const sets = new Set();
  for (const [a, z, i, j] of corners)
    for (const x of paths.get(a * 16 + z)) for (const y of paths.get(i * 16 + j)) sets.add(x | y);
  for (const [a, z, i, j] of corners) {
    cells[a].qnum = cells[z].qnum = 1;
    cells[i].qnum = cells[j].qnum = 33;
    answers(p, sets);
  }
}
console.log(checked, "edge sets checked across", trips, "links");
