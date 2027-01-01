// Offline feasibility checks for the pinned upstream examples in PUZZLINK.md.
// The player parses its own data. Never use these partial mappings as an importer.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve, join } from "node:path";
import { Engine } from "../../dist/engine.js";
import { blank, validate } from "../../dist/model.js";
import { standalone } from "../../dist/fields.js";
import { emptyRoute, routeEdges } from "../../dist/route.js";
import { newFill } from "../../dist/fillomino.js";
import { FillSearch } from "../../dist/fill-search.js";
import { framedGrid, checkGrid, gridEngine, coordKey, colOf, rowOf } from "../../dist/custom-grid.js";
import { parseTapa } from "../../dist/tapa.js";
import { mineBase } from "../../dist/mines.js";
import { circleBase } from "../../dist/kurotto.js";
import { identifyPiece } from "../../dist/pieces.js";

const revision = "0fdc47e4c63218adf832b5ad3057b4c6282faa0d";
if (!process.argv[2])
  throw Error("Supply a trusted local pzprjs checkout with a matching build. See PUZZLINK.md.");
const root = resolve(process.argv[2]);
const player = createRequire(import.meta.url)(join(root, "dist/js/pzpr.js"));
assert.equal(player.version, revision);
const list = readFileSync(join(root, "src-ui/list.html"), "utf8");
const ids = [...list.matchAll(/data-pid="([^"]+)"/g)].map((m) => m[1]);
const fields = {
  nurikabe: "nurikabe",
  tapa: "tapa",
  lits: "lits",
  yinyang: "yin",
  kurodoko: "kuromasu",
  cave: "cave",
  kurotto: "kurotto",
  mines: "mines",
  aqre: "aqre",
  starbattle: "stars",
  cts: "streams",
  battleship: "ships",
  statuepark: "park",
};
const loops = { slither: "slitherlink", mashu: "masyu", yajilin: "yajilin" };
const routes = { numlin: "some", arukone: "all", simpleloop: "open" };
const digits = ["sudoku", "fillomino", "kropki", "minarism", "skyscrapers", "factors"];
const composed = ["cojun", "kakuro", "kakuru"];
const tested = [
  ...Object.keys(fields),
  ...Object.keys(loops),
  ...Object.keys(routes),
  ...digits,
  ...composed,
];

// Inspect URL literals, without evaluating upstream test scripts.
function open(url) {
  const puzzle = new player.Puzzle();
  puzzle.open(url);
  return puzzle;
}
function sample(id) {
  const { pid, urlid } = player.variety(id);
  const src = readFileSync(join(root, "test/script", pid + ".js"), "utf8");
  const payload = src.match(/url:\s*"([^"]+)"/)?.[1];
  assert.ok(payload, id);
  const url = "https://puzz.link/p?" + urlid + "/" + payload;
  // Node emits the legacy player host. Exercise the puzz.link route on both reads.
  const p = open(url),
    copy = open("https://puzz.link/p?" + p.getURL().split("?")[1]);
  assert.equal(p.pid, pid, id);
  assert.equal(copy.pid, pid, id);
  assert.equal(copy.getURL(), p.getURL(), id);
  assert.equal(copy.getFileData(), p.getFileData(), id);
  return url;
}

function areas(board) {
  return Array.from(board.cell, (c) => board.roommgr.components.indexOf(c.room));
}
function fieldExample(kind, board) {
  const n = board.cols,
    q = standalone(kind, n),
    f = q.field;
  const outer = Array.from(board.excell).filter((c) => c.qnum !== -1);
  const margin = (c) => (c.bx < 0 ? (c.by - 1) / 2 : n + (c.bx - 1) / 2);
  if (kind === "aqre" || kind === "lits") f.areas = areas(board);
  if (kind === "aqre") f.counts = Array.from(board.cell, (c) => c.qnum);
  if (kind === "stars") {
    f.count = board.starCount.count;
    q.regions = areas(board);
  }
  if (kind === "streams")
    f.runs = f.runs.map((_, i) =>
      outer
        .filter((c) => margin(c) === i)
        .sort((a, b) => a.bx + a.by - b.bx - b.by)
        .map((c) => (c.qnum === 0 ? "*" : c.qnum === -2 ? "?" : c.qnum))
        .join(" "),
    );
  if (kind === "ships" || kind === "park") {
    f.pieces = board.bank.pieces.map(({ w, h, str }) => {
      const rows = Array.from({ length: h }, (_, i) => str.slice(i * w, i * w + w));
      return identifyPiece(rows.join("/").replaceAll("0", ".").replaceAll("1", "#"));
    });
    if (kind === "ships") for (const c of outer) f.totals[margin(c)] = c.qnum;
  }
  const base = { nurikabe: 3, cave: 3, kuromasu: 3, mines: mineBase, kurotto: circleBase }[kind];
  for (const { id, qnum: v, qnums } of Array.from(board.cell)) {
    if (kind === "tapa" && qnums.length) f.clues[id] = parseTapa(qnums.join(""));
    if (v < 0) continue;
    if (kind === "yin" || kind === "park") f.clues[id] = 3 - v;
    if (kind === "ships") f.clues[id] = [2, 5, 7, 4, 6, 8, 3][v];
    if (base !== undefined) f.clues[id] = v + base;
  }
  return q;
}

function squareExample(id, board) {
  if (fields[id]) return fieldExample(fields[id], board);
  const n = board.cols,
    q = id === "fillomino" ? newFill(n) : blank(n),
    cells = Array.from(board.cell);
  if (id === "sudoku" || id === "fillomino") {
    if (id === "sudoku") q.regions = areas(board);
    q.givens = cells.map((c) => Math.max(0, c.qnum));
    return q;
  }
  q.houses = { rows: !routes[id], columns: !routes[id], regions: false };
  q.regions.fill(0);
  if (routes[id]) {
    const r = emptyRoute(n, id === "simpleloop" ? "loop" : "flow");
    r.cover = routes[id];
    r.cells = cells.map((c) => (c.ques === 7 ? 2 : 0));
    r.marks = cells.map((c) => Math.max(0, c.qnum));
    q.route = r;
  } else if (id === "kropki" || id === "minarism") {
    if (id === "kropki")
      for (const kind of ["negativeRatio", "negativeDifference"]) q.elements.push({ kind, cells: [] });
    for (const e of Array.from(board.border)) {
      const pair = e.sidecell.map((c) => c.id);
      if (e.qnum > 0)
        q.elements.push({ kind: id === "kropki" ? "dot" : "difference", cells: pair, value: e.qnum });
      if (e.qdir) q.elements.push({ kind: "less", cells: e.qdir % 2 ? pair : pair.reverse() });
    }
  } else if (id === "factors") {
    for (const room of board.roommgr.components)
      q.elements.push({
        kind: "tomtom",
        cells: Array.from(room.clist, (c) => c.id),
        value: room.top.qnum,
        operation: "*",
      });
  } else if (id === "skyscrapers") {
    for (const e of Array.from(board.excell))
      if (e.qnum > 0) {
        const ray = cells.filter((c) => c.bx === e.bx || c.by === e.by).map((c) => c.id);
        if (e.bx > 2 * n || e.by > 2 * n) ray.reverse();
        q.elements.push({ kind: "sky", cells: ray, value: e.qnum });
      }
  } else throw Error(id);
  return q;
}

// pzpr uses odd cell centers, even vertices and half-step offsets for edges.
const key = (c) => coordKey((c.by - 1) / 2, (c.bx - 1) / 2);
function framedExample(id, board) {
  const q = framedGrid(loops[id] ?? "rectangle", board.cols, board.rows),
    cells = Array.from(board.cell);
  if (loops[id]) {
    for (const c of cells)
      if (c.qnum !== -1) {
        if (id === "slither") q.loops.numbers[key(c)] = c.qnum;
        if (id === "mashu") q.loops.pearls[key(c)] = c.qnum === 1 ? "white" : "black";
        if (id === "yajilin")
          q.loops.yajilin.arrows[key(c)] = {
            direction: ["", "up", "down", "left", "right"][c.qdir],
            count: c.qnum,
          };
      }
  } else if (id === "cojun") {
    const rooms = board.roommgr.components;
    q.symbols = Math.max(...rooms.map((r) => r.clist.length));
    for (const room of rooms) q.clues.push({ kind: "room", cells: Array.from(room.clist, key) });
    for (const c of cells) if (c.qnum > 0) q.givens[key(c)] = c.qnum;
    for (const edge of Array.from(board.border)) {
      const [a, b] = edge.sidecell.map(key);
      if (edge.ques) q.clues.push({ kind: "unique", cells: [a, b] });
      else if (rowOf(a) !== rowOf(b)) q.clues.push({ kind: "thermo", cells: [b, a] });
    }
  } else {
    q.symbols = 9;
    q.holes = cells.filter((c) => c.ques || c.qnum !== -1).map(key);
    function sum(run, value) {
      if (run.length === 1) q.givens[run[0]] = value;
      else q.clues.push({ kind: "killer", cells: run, value });
    }
    if (id === "kakuro") {
      for (const c of [...Array.from(board.excell), ...cells]) {
        for (const [value, dx, dy] of [
          [c.qnum, 2, 0],
          [c.qnum2, 0, 2],
        ])
          if (value > 0) {
            const run = [];
            for (let i = 1; ; i++) {
              const next = board.getc(c.bx + i * dx, c.by + i * dy);
              if (next.isnull || next.ques) break;
              run.push(key(next));
            }
            sum(run, value);
          }
      }
    } else {
      q.antiKing = true;
      for (const c of cells)
        if (c.qnum > 0)
          sum(
            cells
              .filter(
                (t) =>
                  !t.ques && t.qnum === -1 && Math.max(Math.abs(t.bx - c.bx), Math.abs(t.by - c.by)) <= 2,
              )
              .map(key),
            c.qnum,
          );
    }
  }
  return q;
}

// Always check a fresh upstream board, including the intentionally damaged control.
function checkAnswer(url, q, geometry, answer, damage) {
  const p = open(url),
    board = p.board,
    cells = Array.from(board.cell);
  if (q.field && q.field.kind !== "yin") {
    if (!damage) for (const c of cells) if (answer[c.id] === 1) c.setQans(1);
  } else if (q.route || q.loops) {
    const edges = q.route
      ? routeEdges(q.n, q.route).map((pair) => pair.map((i) => key(cells[i])))
      : [...geometry.loops.cells, ...geometry.loops.borders];
    const shift = q.loops?.only === "borders" ? 0 : 1;
    for (const [j, [x, y]] of edges.entries())
      if (answer[j + (q.route ? cells.length : 0)] === 1) {
        const edge = board.getb(colOf(x) + colOf(y) + shift, rowOf(x) + rowOf(y) + shift);
        edge.setLine();
      }
    if (q.loops?.yajilin) for (const c of cells) if (answer[edges.length + c.id] === 1) c.setQans(1);
    if (damage)
      Array.from(board.border)
        .find((e) => e.line === 1)
        .removeLine();
  } else {
    const empty = cells.filter(
      (c) => (!geometry || geometry.index.has(key(c))) && (p.pid === "factors" || c.qnum < 0),
    );
    for (const c of empty) {
      const value = answer[geometry ? geometry.index.get(key(c)) : c.id];
      c.setAnum(p.pid === "yinyang" ? 3 - value : value);
    }
    if (damage) empty[0].setAnum(-1);
    if (q.fill)
      for (const edge of Array.from(board.border)) {
        const [a, b] = edge.sidecell;
        if (a.getNum() !== b.getNum()) edge.setQans(1);
      }
  }
  board.rebuildInfo();
  const result = p.check(false);
  if (damage) assert.ok(result.length > 0, p.pid + " accepted an incomplete answer");
  else assert.ok(result.complete && !result.length, p.pid + " failed " + result[0]);
}

function compare(id, url) {
  const { board, pid } = open(url);
  assert.equal(pid, id);
  assert.equal(board.rows, board.cols);
  const framed = loops[id] || composed.includes(id);
  const draft = framed ? framedExample(id, board) : squareExample(id, board);
  const q = JSON.parse(JSON.stringify(draft));
  const geometry = framed ? checkGrid(q) : undefined;
  if (!framed) validate(q);
  const result = q.fill
    ? new FillSearch(q).search(2)
    : (framed ? gridEngine(q, geometry) : new Engine(q)).boundedSearch(2, 1, 50000);
  assert.ok(result, id + " exceeded the visit budget");
  assert.equal(result.count, 1, id);
  assert.equal(result.capped, false, id);
  checkAnswer(url, q, geometry, result.solution, false);
  checkAnswer(url, q, geometry, result.solution, true);
}

const urls = new Map(ids.map((id) => [id, sample(id)]));
assert.equal(urls.size, 245);
assert.equal(ids.length, urls.size);
console.log(
  urls.size,
  "player URL round trips across",
  new Set(ids.map((id) => player.variety(id).script)).size,
  "modules",
);
for (const id of tested) compare(id, urls.get(id));
assert.equal(new Set(tested).size, 28);
console.log(tested.length, "Pencilshire answers accepted and damaged controls rejected");

// Check that the roadmap assigns every picker ID exactly once and that A/B track the actual probes.
const roadmap = readFileSync(new URL("../../PUZZLINK.md", import.meta.url), "utf8");
const rows = [...roadmap.matchAll(/^\| ([A-E]) \| [^|]+ \| ([a-z0-9 -]+) \|$/gm)];
const assigned = (tiers) =>
  rows.flatMap(([, tier, genres]) => (tiers.includes(tier) ? genres.split(" ") : [])).sort();
assert.deepEqual(assigned("ABCDE"), [...ids].sort());
assert.deepEqual(assigned("AB"), [...tested].sort());
assert.deepEqual(assigned("B"), [...composed].sort());
console.log(
  "Planned types by tier",
  Array.from("ABCDE", (tier) => assigned(tier).length),
);

if (process.argv.includes("--shading")) {
  // Compare complete answer sets, including equal counts that hide swapped layouts.
  for (const id of ["cts", "kurodoko", "cave", "kurotto", "tapa", "yinyang", "mines"]) sweep(id);
  for (const id of ["cave", "kurodoko"]) for (const clue of [4, 7]) sweep(id, clue);
  for (const clue of [0, 3]) sweep("kurotto", clue);
  for (const clue of ["3", "?"]) sweep("tapa", clue);
}

function sweep(id, clue) {
  const p = open(id + "/4/4"),
    cells = p.board.cell,
    q = standalone(fields[id], 4),
    position = 5;
  if (clue !== undefined) {
    if (id === "tapa") {
      q.field.clues[position] = parseTapa(clue);
      cells[position].setQnums(clue === "?" ? [-2] : [+clue]);
    } else {
      q.field.clues[position] = (id === "kurotto" ? circleBase : 3) + clue;
      cells[position].setQnum(clue);
    }
  }
  const { samples, complete } = new Engine(validate(q)).sampleSpace(65536, 65536);
  assert.ok(complete);
  const masks = new Set(samples.map((a) => a.reduce((m, v, i) => (v === 1 ? m | (1 << i) : m), 0)));
  assert.equal(masks.size, samples.length);
  let both = 0;
  const playerOnly = [];
  for (let mask = 0; mask < 65536; mask++) {
    if (clue !== undefined && mask & (1 << position)) continue;
    for (let i = 0; i < 16; i++) {
      const dark = (mask >> i) & 1;
      if (id === "yinyang") cells[i].anum = 1 + dark;
      else cells[i].qans = dark;
    }
    p.board.rebuildInfo();
    p.checker.resetCache();
    if (!p.check(false).complete) continue;
    if (masks.delete(mask)) both++;
    else playerOnly.push(mask);
  }
  // A mask's low bit is R1C1. Keep an example from each direction of disagreement.
  const describe = (count, first) => (count ? count + " (e.g. " + first + ")" : 0);
  console.log(id, clue ?? "blank", {
    both,
    playerOnly: describe(playerOnly.length, playerOnly[0]),
    pencilshireOnly: describe(masks.size, masks.values().next().value),
  });
}
