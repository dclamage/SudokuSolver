import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { open, playerURL, root } from "./player.mjs";
import { Engine } from "../../dist/engine.js";
import { FillSearch } from "../../dist/fill-search.js";
import { readPuzzLink, writePuzzLink } from "../../dist/puzzlink.js";

const url = (body) => "https://puzz.link/p?" + body;
const kind = ["yinyang", "cts", "nonogram", "fillomino"];
let trips = 0,
  checked = 0;
function compare(player) {
  const source = playerURL(player);
  const { puzzle: q } = readPuzzLink(source);
  assert.equal(writePuzzLink(q), source);
  const ref = open(source);
  const cells = Array.from(ref.board.cell);
  const n = q.n;
  if (q.fill) {
    assert.deepEqual(
      q.givens,
      cells.map((c) => Math.max(0, c.qnum)),
    );
    const walls = Array.from(ref.board.border)
      .filter((b) => b.ques)
      .map((b) => b.sidecell.map((c) => c.id).join());
    assert.deepEqual(q.fill.borders.map((edge) => edge.join()).sort(), walls.sort());
  } else if (q.field.kind === "yin") {
    assert.deepEqual(
      q.field.clues,
      cells.map((c) => (c.qnum < 0 ? 0 : 3 - c.qnum)),
    );
  } else {
    const outer = Array.from(ref.board.excell).filter((c) => c.qnum !== -1);
    const runs = q.field.runs.map(
      (_, i) =>
        outer
          .filter((c) => (i < n ? c.bx < 0 && c.by === 2 * i + 1 : c.by < 0 && c.bx === 2 * (i - n) + 1))
          .sort((a, b) => a.bx + a.by - b.bx - b.by)
          .map((c) => (c.qnum === -2 ? "?" : !c.qnum ? "*" : String(c.qnum)))
          .join(" ") || (ref.pid === "nonogram" ? "0" : ""),
    );
    assert.deepEqual(q.field.runs, runs);
  }
  trips++;
  return q;
}
function checker(p) {
  const cells = Array.from(p.board.cell);
  const borders = Array.from(p.board.border);
  return (answer, damage = false) => {
    for (const c of cells) {
      if (p.pid === "cts" || p.pid === "nonogram") {
        c.qans = +(answer[c.id] === 1);
        continue;
      }
      const v = p.pid === "yinyang" ? 3 - answer[c.id] : answer[c.id];
      if (c.qnum > 0 && c.qnum !== v) return false;
      if (c.qnum === -1) c.anum = v;
    }
    if (damage) {
      if (p.pid === "cts" || p.pid === "nonogram") for (const c of cells) c.qans = 0;
      else if (p.pid === "fillomino")
        cells.find((c) => c.qnum < 0).anum = 1 + (answer[cells.find((c) => c.qnum < 0).id] % cells.length);
      else cells.find((c) => c.qnum < 0).anum = -1;
    }
    if (p.pid === "fillomino")
      for (const b of borders) {
        const [a, c] = b.sidecell;
        b.qans = +(!b.ques && a.getNum() !== c.getNum());
      }
    p.board.rebuildInfo();
    p.checker.resetCache();
    return p.check(false).complete;
  };
}
for (const id of kind) {
  const payload = readFileSync(join(root, "test/script/" + id + ".js"), "utf8").match(/url:\s*"([^"]+)"/)[1];
  const player = open(url(id + "/" + payload));
  const q = compare(player);
  const answer = (q.fill ? new FillSearch(q) : new Engine(q)).search(2);
  assert.equal(answer.count, 1);
  const valid = checker(player);
  assert.equal(valid(answer.solution), true, id);
  assert.equal(valid(answer.solution, true), false, id);
  for (let n = 4; n <= 16; n++) {
    const p = open(url(id + "/" + n + "/" + n + "/"));
    compare(p);
    for (let k = 0; k < 3; k++) {
      for (const c of Array.from(p.board.cell)) {
        if (id === "fillomino") c.qnum = c.id % 3 === k ? c.id + 1 : -1;
        if (id === "yinyang") c.qnum = [-1, 1, 2][(c.id + k) % 3];
      }
      if (id === "fillomino") for (const b of Array.from(p.board.border)) b.ques = +((b.id + k) % 5 === 0);
      if (id === "nonogram") {
        for (const e of Array.from(p.board.excell)) {
          const offset = (Math.abs(Math.min(e.bx, e.by)) - 1) / 2;
          const index = (Math.max(e.bx, e.by) - 1) / 2;
          e.qnum = [offset === 0 ? n : -1, 1, -1][(index + k) % 3];
        }
      }
      if (id === "cts")
        for (const e of Array.from(p.board.excell)) {
          const offset = (Math.abs(Math.min(e.bx, e.by)) - 1) / 2;
          const index = (Math.max(e.bx, e.by) - 1) / 2;
          e.qnum = offset > 1 ? -1 : [-2, 0, 1, n, -1][(index + k + offset) % 5];
          if (offset && (e.qnum === n || index + k === 3 || (index + k) % 5 === 3)) e.qnum = -1;
        }
      compare(p);
    }
  }
}
console.log(trips, "round trips with four accepted answers and four damaged controls");
if (process.argv.includes("--sets")) {
  for (const id of ["nonogram", "yinyang", "cts"]) {
    const inputs =
      id === "nonogram"
        ? [
            [],
            [1],
            ...[
              [4, 4, 4, 4],
              [2, 2, 0, 0],
              [1, 0, 0, 1],
              [1, 1, 1, 1],
              [2, 2, 2, 2],
            ].map((lines) => [...lines, ...lines].flatMap((n) => [n || -1, -1])),
            new Array(16).fill(1),
          ]
        : id === "cts"
          ? [
              [],
              [1],
              [-2],
              [0],
              [-2, 0],
              [0, -2],
              [1, 2],
              [2, 1],
              [0, 0],
              [1, -1, -1, -1, 0, -1, -1, -1, 1, -2],
            ]
          : [[], [1], [2], [1, 2], [2, 1, 1, 2]];
    for (const input of inputs) {
      const p = open(url(id + "/4/4/"));
      const positions = id === "yinyang" ? p.board.cell : p.board.excell;
      input.forEach((v, i) => (positions[i].qnum = v));
      const ref = open(playerURL(p));
      const q = compare(ref);
      const valid = checker(ref);
      const answers = new Set(new Engine(q).search(65536, 65536).samples.map((a) => a.join("")));
      console.log(id, input.join(), answers.size);
      const answer = new Array(16);
      for (let m = 0; m < 65536; m++) {
        for (let i = 0; i < 16; i++) answer[i] = 2 - ((m >> i) & 1);
        assert.equal(valid(answer), answers.delete(answer.join("")), id + " " + m);
        checked++;
      }
      assert.equal(answers.size, 0);
    }
  }
  console.log(checked, "binary layout comparisons");
  const player = open(url("fillomino/4/4/"));
  const all = new FillSearch(compare(player)).search(260000, 260000);
  assert.equal(all.count, 259728);
  for (const walls of [[0], [3, 12, 17, 23]]) {
    for (const b of Array.from(player.board.border)) b.ques = +walls.includes(b.id);
    const ref = open(playerURL(player));
    const q = compare(ref);
    const valid = checker(ref);
    const answers = new Set(new FillSearch(q).search(260000, 260000).samples.map((a) => a.join()));
    console.log("fillomino", walls.join(), answers.size);
    for (const a of all.samples) {
      assert.equal(valid(a), answers.delete(a.join()), "border assignment " + a);
      checked++;
    }
    assert.equal(answers.size, 0);
  }
  console.log(checked, "total comparisons");
}
