import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { open, root, playerURL } from "./player.mjs";
import { Engine } from "../../dist/engine.js";
import { blank } from "../../dist/model.js";
import { readPuzzLink, writePuzzLink } from "../../dist/puzzlink.js";

const url = (body) => "https://puzz.link/p?" + body;
let rounds = 0,
  checks = 0;
function compare(player) {
  const source = playerURL(player);
  const { puzzle: q } = readPuzzLink(source);
  assert.equal(writePuzzLink(q), source);
  assert.equal(open(writePuzzLink(q)).getFileData(), player.getFileData());
  const cells = Array.from(player.board.cell);
  assert.deepEqual(
    q.givens,
    cells.map((c) => Math.max(0, c.qnum)),
  );
  if (player.pid === "skyscrapers") {
    const expected = [];
    for (const e of Array.from(player.board.excell)) {
      if (e.qnum < 0) continue;
      const line = cells.filter((c) => c.bx === e.bx || c.by === e.by).map((c) => c.id);
      if (e.bx > 2 * q.n || e.by > 2 * q.n) line.reverse();
      expected.push({ kind: "sky", cells: line, value: e.qnum });
    }
    assert.deepEqual(q.elements, expected);
  } else {
    const expected = [];
    for (const b of Array.from(player.board.border)) {
      const cells = b.sidecell.map((c) => c.id);
      if (b.qnum > 0)
        expected.push({ kind: player.pid === "kropki" ? "dot" : "difference", cells, value: b.qnum });
      if (b.qdir) expected.push({ kind: "less", cells: b.qdir % 2 ? cells : cells.reverse() });
    }
    assert.deepEqual(
      q.elements.filter((e) => e.cells.length),
      expected,
    );
  }
  rounds++;
  return q;
}
function accepts(p, answer, damage = false) {
  const cells = Array.from(p.board.cell);
  for (const c of cells) {
    if (c.qnum > 0 && c.qnum !== answer[c.id]) return false;
    c.anum = c.qnum > 0 ? -1 : answer[c.id];
  }
  if (damage) cells.find((c) => c.qnum < 0).anum = -1;
  p.board.rebuildInfo();
  p.checker.resetCache();
  return p.check(false).complete;
}
const latin = blank(4);
latin.houses = { rows: true, columns: true, regions: false };
const squares = new Engine(latin).search(577, 577).samples;
assert.equal(squares.length, 576);
function sets(p) {
  const q = compare(p);
  const result = new Engine(q).search(577, 577);
  const answers = new Set(result.samples.map((v) => v.join("")));
  assert.equal(answers.size, result.count);
  for (const answer of squares) {
    assert.equal(accepts(p, answer), answers.delete(answer.join("")), playerURL(p) + " " + answer);
    checks++;
  }
  assert.equal(answers.size, 0);
  return result.count;
}
for (const id of ["kropki", "minarism", "skyscrapers"]) {
  const payload = readFileSync(join(root, "test/script/" + id + ".js"), "utf8").match(/url:\s*"([^"]+)"/)[1];
  const player = open(url(id + "/" + payload));
  const q = compare(player);
  const result = new Engine(q).search(2);
  assert.equal(result.count, 1);
  assert.equal(accepts(player, result.solution), true);
  assert.equal(accepts(player, result.solution, true), false);
  for (let n = 4; n <= 16; n++) {
    const p = open(url(id + "/" + n + "/" + n + "/"));
    compare(p);
    for (let mode = 0; mode < 4; mode++) {
      for (const [i, e] of Array.from(p.board.excell).entries()) {
        e.qnum = (i + mode) % 4 === 0 ? -1 : 1 + ((i + mode) % n);
      }
      for (const c of Array.from(p.board.cell))
        c.qnum = id === "skyscrapers" && mode > 0 && c.id % (n + 2) === 0 ? n - (c.id % n) : -1;
      for (const [i, b] of Array.from(p.board.border).entries()) {
        b.qnum = -1;
        b.qdir = 0;
        if (id === "kropki") b.qnum = [1, 2, -1][(i + mode) % 3];
        else if ((i + mode) % 4 === 0) b.qnum = 1 + ((i + mode) % (n - 1));
        else if ((i + mode) % 4 !== 1) b.qdir = (b.isHorz() ? 1 : 3) + ((i + mode) % 2);
      }
      compare(p);
    }
  }
  if (!process.argv.includes("--sets")) continue;
  const seen = new Set();
  let total = 0;
  function trySet(p) {
    const input = playerURL(p);
    if (seen.has(input)) return;
    seen.add(input);
    total += sets(open(input));
  }
  trySet(player);
  trySet(open(url(id + "/4/4/")));
  if (id === "skyscrapers") {
    for (let i = 0; i < 16; i++) {
      for (const cell of [false, true]) {
        const p = open(url(id + "/" + payload));
        const at = cell ? p.board.cell[i] : p.board.excell[i];
        for (const v of [-1, 1, 2, 3, 4]) {
          at.qnum = v;
          trySet(p);
        }
      }
    }
  } else {
    for (let i = 0; i < 24; i++) {
      const p = open(url(id + "/" + payload));
      const b = p.board.border[i];
      b.qdir = 0;
      for (const v of id === "kropki" ? [-1, 1, 2] : [-1, 1, 2, 3]) {
        b.qnum = v;
        trySet(p);
      }
      if (id === "minarism") {
        b.qnum = -1;
        b.qdir = b.isHorz() ? 1 : 3;
        trySet(p);
        b.qdir++;
        trySet(p);
      }
    }
  }
  console.log(id, seen.size, "distinct puzzles", total, "answers across edits");
}
console.log(
  rounds,
  "round trips including three solved and damaged controls",
  checks,
  "Latin square comparisons",
);
