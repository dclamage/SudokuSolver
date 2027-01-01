import { compareIslands } from "../dist/island-survey.js";
import { survey } from "../dist/layout-analysis.js";
import { penpaPieces, inventoryKind } from "../dist/penpa-pieces.js";
import { penpaData } from "../dist/penpa-data.js";
import { deflateRawSync } from "node:zlib";

function drawing(sea = true, badKey = false, gray = false) {
  const stride = 10,
    plane = 120,
    origin = 22,
    n = 4;
  const ids = Array.from({ length: n * n }, (_, i) => origin + (i % 4) + Math.floor(i / 4) * stride);
  const numbers = {},
    symbols = {},
    surface = {};
  if (sea) {
    numbers[26] = ["2", 1, "1"];
    numbers[36] = ["0", 3, "1"];
    numbers[64] = ["0", 1, "1"];
    for (const [i, code] of [
      [22, 3],
      [24, 7],
      [82, 3],
      [83, 5],
      [85, 1],
    ])
      symbols[i] = [code, "battleship_G", 2];
  } else {
    symbols[22] = [2, "circle_S", 2];
    symbols[53] = [8, "circle_S", 2];
    numbers[84] = ["O", 4, "5"];
    for (let k = 0; k < 4; k++) symbols[82 + k * plane] = [2, "square_S", 2];
    if (gray) surface[55] = 4;
  }
  const text = [
    "square,6,8,38,0,1,1,180,180,20,20,0,0,0,0,Title: Pieces,Author: Test,,,OFF,false",
    "[0,0,0,0]",
    "",
    `{zN:${JSON.stringify(numbers)},zY:${JSON.stringify(symbols)},zS:${JSON.stringify(surface)}}`,
    "",
    JSON.stringify(ids.map((i, k) => (k ? i - ids[k - 1] : i))),
  ].join("\n");
  const a = sea
    ? [
        ["22", "23", "55"],
        ["23", "55"],
      ]
    : [["22", "23", "32", "33"], [], [], [], [], []];
  if (badKey) a[0].pop();
  const zip = (s) => deflateRawSync(s).toString("base64");
  return "https://example.invalid/penpa/#m=solve&p=" + zip(text) + "&a=" + zip(JSON.stringify(a));
}

import assert from "node:assert/strict";
import test from "node:test";
import { Engine } from "../dist/engine.js";
import { standalone, newField } from "../dist/fields.js";
import { blank, range, validate } from "../dist/model.js";
import { identifyPiece, piecePattern, placements, tetrominoes, pentominoes } from "../dist/pieces.js";

// Enumerate binary boards independently of the placement tables.
const cells = range(16);
const row = (i) => Math.floor(i / 4),
  column = (i) => i % 4;
function components(m) {
  const groups = [];
  while (m) {
    const group = [31 - Math.clz32(m)];
    m ^= 1 << group[0];
    for (const a of group)
      for (const b of cells)
        if (m & (1 << b) && Math.abs(row(a) - row(b)) + Math.abs(column(a) - column(b)) === 1) {
          m ^= 1 << b;
          group.push(b);
        }
    groups.push(group);
  }
  return groups.sort((a, b) => b.length - a.length);
}
function read(b) {
  return b.reduce((m, v, i) => m | (Number(v === 1) << i), 0);
}
const ships = [],
  park = [];
for (let m = 1; m < 65536; m++) {
  const occupied = components(m);
  const sizes = occupied.map((g) => g.length).join();
  if (sizes === "2,1,1" || sizes === "3,2" || sizes === "2,2") {
    const good = occupied.every(
      (g) => g.every((i) => row(i) === row(g[0])) || g.every((i) => column(i) === column(g[0])),
    );
    if (
      good &&
      !cells.some(
        (i) =>
          m & (1 << i) &&
          i < 12 &&
          ((column(i) > 0 && m & (1 << (i + 3))) || (column(i) < 3 && m & (1 << (i + 5)))),
      )
    )
      ships.push({ m, sizes });
  }
  if ((sizes === "3,3" || sizes === "2,2") && components(65535 ^ m).length === 1) {
    const pieces = occupied.map((g) =>
      g.every((i) => row(i) === row(g[0])) || g.every((i) => column(i) === column(g[0]))
        ? "I" + g.length
        : "L3",
    );
    park.push({ m, pieces: pieces.sort().join() });
  }
}

function compare(p, answers) {
  validate(p);
  const e = new Engine(p);
  const result = e.search(2000, 2000);
  assert.deepEqual(result.samples.map(read).sort(), answers.slice().sort());
  assert.equal(result.count, answers.length);
  assert.equal(e.search(2000, 0).count, answers.length);
  assert.equal(
    range(3).reduce((n, i) => n + e.countPart(2000, i, 3).count, 0),
    answers.length,
  );
  if (!answers.length) return;
  const tc = e.trueCandidates(5);
  for (const i of cells)
    for (let k = 0; k <= 1; k++) {
      const possible = answers.filter((m) => Boolean(m & (1 << i)) === (k === 0));
      assert.equal(tc.frequency[16 * i + k], Math.min(5, possible.length));
    }
}
test("fleet multiplicities, missing totals and zero clues agree with scanning all 4×4 boards", () => {
  const p = standalone("ships", 4),
    f = p.field;
  for (const sizes of ["2,1,1", "3,2", "2,2"]) {
    f.pieces = sizes.split(",").map((k) => "I" + k);
    const all = ships.filter((x) => x.sizes === sizes).map((x) => x.m);
    assert.ok(all.length);
    compare(p, all);
    f.totals[0] = 0;
    f.totals[6] = 1;
    compare(
      p,
      all.filter((m) => !(m & 15) && cells.filter((i) => column(i) === 2 && m & (1 << i)).length === 1),
    );
    f.totals.fill(-1);
  }
  for (let clue = 1; clue <= 8; clue++) {
    f.pieces = ["I3", "I2"];
    f.clues[5] = clue;
    const ok = (m) => {
      if (clue === 2) return !(m & 32);
      if (!(m & 32)) return false;
      if (clue === 1) return true;
      return (
        (m & (16 | 64 | 2 | 512)) === [0, 64, 512, 16, 2, 16 | 64, 2 | 512][clue - 3] ||
        (clue === 8 && (m & 514) === 514)
      );
    };
    compare(
      p,
      ships.filter((x) => x.sizes === "3,2" && ok(x.m)).map((x) => x.m),
    );
  }
});
test("Statue Park keeps empty cells connected, allows diagonal contact and never labels identical shapes", () => {
  const p = standalone("park", 4);
  for (const pieces of [
    ["I3", "L3"],
    ["I3", "I3"],
    ["L3", "L3"],
    ["I2", "I2"],
  ]) {
    p.field.pieces = pieces;
    const all = park.filter((x) => x.pieces === pieces.join()).map((x) => x.m);
    assert.ok(all.length);
    compare(p, all);
    p.field.clues[5] = 1;
    p.field.clues[10] = 2;
    compare(
      p,
      all.filter((m) => m & 32 && !(m & 1024)),
    );
    p.field.clues.fill(0);
  }
});
test("rotation and reflection preserve the identity of each free piece", () => {
  for (const code of [...tetrominoes, ...pentominoes]) {
    const shape = piecePattern(code);
    assert.equal(identifyPiece(shape), code);
    assert.equal(identifyPiece(shape.split("").reverse().join("")), code);
  }
  assert.equal(identifyPiece("##/#."), "L3");
  assert.equal(identifyPiece("##/#./#./##"), identifyPiece("##/.#/.#/##"));
  assert.equal(identifyPiece("##/.#/##"), "U5");
  assert.equal(identifyPiece("#./.#"), undefined);
  assert.equal(placements(4, "O4", false, []).length, 9);
  assert.equal(placements(4, "I3", false, []).length, 16);
  assert.equal(placements(4, "L4", false, []).length, 48);
});
test("a hybrid fleet restricts the digits under ships and leaves Sudoku intact", () => {
  const p = blank(4);
  p.field = newField(4, "ships", true);
  p.field.pieces = ["I2"];
  p.field.allowed = [1];
  assert.equal(new Engine(p).search(2, 0).count, 0);
  p.field.allowed = [1, 2];
  const rows = new Engine(blank(4)).search(400, 400).samples;
  const expected = rows.reduce(
    (sum, a) =>
      sum +
      cells.filter((i) => a[i] <= 2 && column(i) < 3 && a[i + 1] <= 2).length +
      cells.filter((i) => a[i] <= 2 && i < 12 && a[i + 4] <= 2).length,
    0,
  );
  assert.ok(expected);
  assert.equal(new Engine(p).search(5000, 0).count, expected);
  p.field.totals[0] = -2;
  assert.throws(() => validate(p));
  p.field.totals[0] = 0;
  p.field.pieces = ["O4"];
  assert.throws(() => validate(p));
});
test("Ship and shape trials match each actual edit, including erasure on a broken board", () => {
  for (const kind of ["ships", "park"]) {
    const p = standalone(kind, 4),
      last = kind === "ships" ? 8 : 2;
    p.field.clues[5] = kind === "ships" ? 3 : 1;
    p.field.clues[6] = 1;
    const original = JSON.stringify(p);
    const trials = compareIslands(p, 5, 10, true);
    for (const after of range(last + 1)) {
      const edit = structuredClone(p);
      edit.field.clues[5] = after;
      const r = new Engine(edit).search(10, 0);
      assert.equal(trials[after].count, r.count);
      assert.equal(trials[after].capped, r.capped);
      const surveyResult = survey(p, after, 10, true);
      for (const i of cells) {
        if (!after && !p.field.clues[i]) continue;
        const actual = structuredClone(p);
        actual.field.clues[i] = p.field.clues[i] === after ? 0 : after;
        const test = new Engine(actual).search(10, 0);
        assert.equal(surveyResult.cells[i], test.count);
        assert.equal(surveyResult.edits[i].capped, test.capped);
      }
    }
    assert.equal(JSON.stringify(p), original);
  }
});
test("Penpa inventories use outside symbols, retain absent totals, and verify both ship answer lists", async () => {
  for (const kind of ["ships", "park"]) {
    const sea = kind === "ships";
    const data = await penpaData(drawing(sea));
    assert.equal(inventoryKind(data), kind);
    const { p, checked } = penpaPieces(data, kind);
    assert.ok(checked);
    assert.equal(new Engine(p).search(100, 0).count > 0, true);
    assert.deepEqual(p.field.pieces, sea ? ["I2", "I1"] : ["O4"]);
    if (sea) assert.deepEqual(p.field.totals, [2, 0, -1, -1, -1, -1, 0, -1]);
    assert.equal(penpaPieces({ ...data, answer: undefined }, kind).checked, false);
    const bad = await penpaData(drawing(sea, true));
    assert.throws(() => penpaPieces(bad, kind));
    if (sea) {
      data.answer[1].shift();
      assert.throws(() => penpaPieces(data, kind));
    }
  }
  const extra = await penpaData(drawing(false, false, true));
  assert.throws(() => penpaPieces(extra, "park"));
  assert.equal(penpaPieces(extra, "park", "clear").p.field.clues[15], 2);
  assert.equal(penpaPieces(extra, "park", "art").p.elements[0].kind, "shade");
});

test("export draws one silhouette for each actual copy and preserves a visible zero", async () => {
  const { scl, inventoryArt } = await import("../dist/scene.js");
  const { board } = await import("../dist/board.js");
  for (const kind of ["ships", "park"]) {
    const p = standalone(kind, 4);
    if (kind === "ships") p.field.totals[0] = 0;
    const { marks, height } = inventoryArt(p);
    assert.equal(marks.length, kind === "ships" ? 4 : 6);
    assert.equal(new Set(marks.map((m) => String(m.center))).size, marks.length);
    assert.ok(
      marks.every((m) => m.center[0] > 4 && m.center[0] < 4 + height && m.center[1] > 0 && m.center[1] < 4),
    );
    const packed = scl(p);
    assert.equal(packed.overlays.filter((m) => m.backgroundColor === "#17685f").length, marks.length);
    if (kind === "ships") assert.ok(packed.overlays.some((m) => m.text === "0" && m.center[1] > 4));
    assert.ok(board(p, { selected: [], hidden: new Set(), inventory: marks }).includes("#17685f"));
  }
});
test("partial fleets respect the whole perimeter and all combinations of visible totals", () => {
  const p = standalone("ships", 4),
    f = p.field;
  f.pieces = ["I2", "I1", "I1"];
  const all = ships.filter((x) => x.sizes === "2,1,1").map((x) => x.m);
  const totals = (m) =>
    range(8).map((k) => cells.filter((i) => (k < 4 ? row(i) : 4 + column(i)) === k && m & (1 << i)).length);
  const counts = all.map(totals);
  for (let mask = 0; mask < 256; mask++) {
    const m = all[mask % all.length];
    f.totals = totals(m).map((v, i) => (mask & (1 << i) ? v : -1));
    const i = (mask * 7) % 16;
    f.clues[i] = m & (1 << i) ? 1 : 2;
    const expected = all.filter(
      (x, k) => ((x ^ m) & (1 << i)) === 0 && f.totals.every((a, j) => a < 0 || counts[k][j] === a),
    );
    const result = new Engine(p).search(1000, 1000);
    assert.deepEqual(result.samples.map(read).sort(), expected.sort());
    f.clues[i] = 0;
  }
});

test("Penpa allows a fleet or its labels halfway between centers, only outside the active board", async () => {
  const d = await penpaData(drawing(true));
  const s = d.q.symbol;
  for (const k of [82, 83, 85]) {
    s[k + 3 * d.plane] = s[k];
    delete s[k];
  }
  assert.deepEqual(penpaPieces(d, "ships").p.field.pieces, ["I2", "I1"]);
  s[22 + 3 * d.plane] = [1, "battleship_G", 2];
  assert.throws(() => penpaPieces(d, "ships"), /outside/);
  const p = await penpaData(drawing(false));
  const m = p.q.number;
  for (const layer of [1, 2, 3]) {
    m[84 + layer * p.plane] = m[84];
    assert.equal(penpaPieces(p, "park").checked, true);
    m[22 + layer * p.plane] = m[84];
    assert.throws(() => penpaPieces(p, "park"), /outside/);
    delete m[22 + layer * p.plane];
  }
  m[84 + 4 * p.plane] = m[84];
  assert.throws(() => penpaPieces(p, "park"), /coordinate/);
});
test("unnumbered rows and columns can already be full before any one strip gets its own total", () => {
  const p = standalone("ships", 6);
  const f = p.field;
  f.pieces = ["I2", "I1", "I1"];
  f.totals[0] = 2;
  f.totals[6] = 2;
  f.clues[3 * 6] = 1;
  f.clues[5 * 6 + 5] = 1;
  const e = new Engine(p);
  const root = e.root.slice();
  assert.ok(e.propagate(root));
  for (const i of range(36)) {
    if (i >= 6 && !f.clues[i]) assert.equal(root[i], 2);
  }
  assert.equal(e.search(10).count, 1);
  assert.equal(f.totals.filter((v) => v < 0).length, 10);
});
