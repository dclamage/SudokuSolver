import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { open, root, playerURL } from "./player.mjs";
import { Engine } from "../../dist/engine.js";
import { blank } from "../../dist/model.js";
import { readPuzzLink, writePuzzLink } from "../../dist/puzzlink.js";
import { roomGenres } from "../../dist/puzzlink-rooms.js";
const url = (body) => "https://puzz.link/p?" + body;
let checks = 0,
  solved = 0;
function compare(p) {
  const input = playerURL(p);
  const { puzzle: q, rooms } = readPuzzLink(input);
  assert.equal(writePuzzLink(q), input);
  assert.equal(open(writePuzzLink(q)).getFileData(), p.getFileData());
  const cells = Array.from(p.board.cell),
    groups = p.board.roommgr.components;
  assert.equal(rooms, groups.length);
  const labels = cells.map((c) => groups.indexOf(c.room));
  if (p.pid === "starbattle") {
    assert.equal(q.field.count, p.board.starCount.count);
    assert.deepEqual(q.regions, labels);
  } else if (p.pid === "factors") {
    for (const [i, cage] of q.elements.entries()) {
      assert.deepEqual(
        cage.cells,
        cells.filter((c) => labels[c.id] === i).map((c) => c.id),
      );
      assert.equal(cage.value ?? -1, groups[i].top.qnum);
    }
  } else {
    assert.deepEqual(q.field.areas, labels);
    if (p.pid === "aqre")
      assert.deepEqual(
        q.field.counts,
        cells.map((c) => c.qnum),
      );
  }
  checks++;
  return q;
}
function fill(p, values, damage = false) {
  const cells = Array.from(p.board.cell);
  for (const c of cells) {
    if (p.pid === "factors") c.anum = values[c.id];
    else c.qans = +(values[c.id] === 1);
  }
  if (damage) {
    if (p.pid === "factors") cells[0].anum = -1;
    else for (const c of cells) c.qans = 0;
  }
  p.board.rebuildInfo();
  p.checker.resetCache();
  return p.check(false).complete;
}

function draft(id, n, pattern) {
  const p = open(url(id + "/" + n + "/" + n + "/" + (id === "starbattle" ? "1/" : "")));
  const room = (i) => {
    const x = i % n,
      y = Math.floor(i / n);
    if (pattern === "rows") return y;
    if (pattern === "columns") return x;
    if (pattern === "one") return 0;
    if (pattern === "single") return i;
    if (pattern === "steps") return x === 0 && y % 2 === 1 ? y - 1 : y;
    return (Math.floor(x / 2) + Math.floor(y / 3)) % 2;
  };
  for (const b of Array.from(p.board.border)) {
    const [a, c] = b.sidecell;
    b.ques = +(room(a.id) !== room(c.id));
  }
  p.board.rebuildInfo();
  if (id === "starbattle") p.board.starCount.count = n >= 8 ? 2 : 1;
  if (id === "aqre" || id === "factors") {
    for (const [j, r] of p.board.roommgr.components.entries())
      r.top.qnum = j % 4 === 1 ? -1 : id === "aqre" ? j % (r.clist.length + 1) : 1 + j * 17;
  }
  return open(playerURL(p));
}
for (const id of roomGenres) {
  const payload = readFileSync(join(root, "test/script/" + id + ".js"), "utf8").match(/url:\s*"([^"]+)"/)[1];
  const player = open(url(id + "/" + payload));
  const q = compare(player);
  const result = new Engine(q).search(2);
  assert.equal(result.count, 1);
  assert.equal(fill(player, result.solution), true);
  assert.equal(fill(player, result.solution, true), false);
  solved++;
  for (let n = 4; n <= 16; n++) {
    for (const pattern of [
      "rows",
      "columns",
      "steps",
      ...(id === "starbattle" ? [] : ["one", "single", "blocks"]),
    ])
      compare(draft(id, n, pattern));
  }
}
console.log(checks, "room round trips", solved, "solved and damaged controls");
if (process.argv.includes("--sets")) {
  let checked = 0;
  const latin = blank(4);
  latin.houses = { rows: true, columns: true, regions: false };
  const squares = new Engine(latin).search(577, 577).samples;
  assert.equal(squares.length, 576);
  for (const id of roomGenres) {
    for (const type of [
      "rows",
      "columns",
      "steps",
      ...(id === "starbattle" ? [] : ["one", "single", "blocks"]),
    ]) {
      const player = draft(id, 4, type);
      if (id === "aqre" && type !== "rows") {
        const blankRooms = readPuzzLink(playerURL(player)).puzzle;
        blankRooms.field.counts.fill(-1);
        const witness = new Engine(blankRooms).search(1).solution;
        for (const [i, room] of player.board.roommgr.components.entries())
          room.top.qnum = i % 3 === 2 ? -1 : Array.from(room.clist).filter((c) => witness[c.id] === 1).length;
      }
      if (id === "factors") {
        const cells = player.board.cell;
        for (const r of player.board.roommgr.components) {
          const product = Array.from(r.clist).reduce((p, c) => p * squares[17][c.id], 1);
          r.top.qnum = product > 10000 ? -1 : product;
        }
        if (type === "columns") cells[0].qnum = 5;
      }
      const q = compare(open(playerURL(player)));
      const actual = new Set();
      const result = new Engine(q).visitAnswers(65536, (answer) => actual.add(answer.join("")));
      if (id === "aqre" && type !== "rows") assert.ok(result.count > 0);
      assert.equal(actual.size, result.count);
      if (id === "factors") {
        for (const answer of squares) {
          assert.equal(fill(player, answer), actual.delete(answer.join("")), id + " " + type);
          checked++;
        }
      } else {
        const cells = Array.from(player.board.cell);
        for (let m = 0; m < 65536; m++) {
          let key = "";
          for (const c of cells) {
            c.qans = (m >> c.id) & 1;
            key += 2 - c.qans;
          }
          player.board.rebuildInfo();
          player.checker.resetCache();
          assert.equal(player.check(false).complete, actual.delete(key), id + " " + type + " " + m);
          checked++;
        }
      }
      assert.equal(actual.size, 0);
      console.log(id, type, result.count, "answers");
    }
  }
  console.log(checked, "complete layout or Latin square comparisons");
}
