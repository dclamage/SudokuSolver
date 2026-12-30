import test from "node:test";
import assert from "node:assert/strict";
import { blank, range } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { bit } from "../dist/rules.js";
import { newGrid, coordKey as at, gridEngine, checkGrid, publicGrid } from "../dist/custom-grid.js";
import { analyzeGrid } from "../dist/grid-analysis.js";

function independentPairs() {
  const squares = new Engine(blank(4)).search(1000, 1000).samples;
  const answers = [];
  for (const a of squares)
    for (const b of squares) {
      if ([0, 1, 4, 5].some((i) => a[i + 10] !== b[i])) continue;
      const row = [];
      for (let r = 0; r < 6; r++)
        for (let c = 0; c < 6; c++) {
          if (r < 4 && c < 4) row.push(a[4 * r + c]);
          else if (r >= 2 && c >= 2) row.push(b[4 * (r - 2) + c - 2]);
        }
      answers.push(row);
    }
  assert.equal(answers.length, 3456);
  return answers;
}
function compare(p, expected) {
  const s = gridEngine(p).search(10000, 10000);
  assert.equal(s.capped, false);
  assert.deepEqual(s.samples.map((a) => a.join("")).sort(), expected.map((a) => a.join("")).sort());
  const result = gridEngine(p).trueCandidates(10000);
  for (let i = 0; i < expected[0].length; i++) {
    let mask = 0;
    for (let d = 1; d <= p.n; d++) {
      const count = expected.filter((a) => a[i] === d).length;
      assert.equal(result.frequency[i * 16 + d - 1], count);
      if (count) mask |= bit(d);
    }
    assert.equal(result.masks[i], mask);
  }
}
test("Samurai shares exactly four boxes and solves every constituent board", () => {
  const p = newGrid(),
    g = checkGrid(p);
  assert.equal(g.active.length, 369);
  assert.equal(g.houses.length, 131);
  assert.equal(g.active.filter((i) => g.sets.get(i).length === 2).length, 36);
  assert.equal(g.index.has(at(0, 9)), false);
  const e = gridEngine(p),
    s = e.firstAnswer();
  const q = blank(9);
  for (const start of p.boards) {
    q.givens = range(81).map((i) => s[g.index.get(start + at(Math.floor(i / 9), i % 9))]);
    assert.equal(new Engine(q).search().count, 1);
  }
  const tc = e.trueCandidates(4);
  assert.ok(tc.masks.every((m) => m === 511));
  for (let i = 0; i < 369; i++) for (let d = 0; d < 9; d++) assert.equal(tc.frequency[i * 16 + d], 4);
  p.givens[at(6, 6)] = 2;
  for (const other of [at(6, 0), at(6, 14), at(0, 6), at(14, 6)]) {
    p.givens[other] = 2;
    assert.equal(gridEngine(p).search().count, 0);
    delete p.givens[other];
  }
});
test("Shared regions and cross-board clues match the full join of independent 4x4 solutions", () => {
  const p = newGrid("overlap", 4),
    g = checkGrid(p);
  const oracle = independentPairs();
  compare(p, oracle);
  const cells = [1, 2, 3, 4].map((c) => at(2, c));
  for (const [kind, value, valid] of [
    ["thermo", undefined, ([a, b, c, d]) => a < b && b < c && c < d],
    ["arrow", undefined, ([a, b, c, d]) => a === b + c + d],
    ["killer", 10, (row) => new Set(row).size === 4],
    ["sum", 9, (row) => row.reduce((s, d) => s + d, 0) === 9],
    ["renban", undefined, (row) => new Set(row).size === 4],
    ["whispers", 2, (row) => row.every((v, i) => !i || Math.abs(v - row[i - 1]) >= 2)],
  ]) {
    p.clues = [{ kind, cells: kind === "arrow" ? [at(1, 1), ...cells.slice(1)] : cells, value }];
    const expected = oracle.filter((s) => valid(p.clues[0].cells.map((i) => s[g.index.get(i)])));
    if (expected.length) compare(p, expected);
    else assert.equal(gridEngine(p).search().count, 0);
  }
});
test("Hexagons use three axial directions, including incomplete lines and cutouts", () => {
  const p = newGrid("hex", 5),
    g = checkGrid(p);
  assert.equal(g.active.length, 19);
  assert.equal(g.houses.length, 15);
  const center = at(2, 2),
    around = g.neighbors(center);
  assert.equal(around.length, 6);
  const trial = analyzeGrid({ grid: p, cap: 1, trial: { start: center, kind: "thermo", length: 2 } });
  assert.equal(trial.trials.length, 6);
  for (const i of around) {
    p.givens = { [i]: 2, [center]: 2 };
    assert.equal(gridEngine(p).search().count, 0);
  }
  p.givens = {};
  p.holes = g.active.filter((x) => !around.includes(x));
  const used = checkGrid(p).active;
  assert.equal(used.length, 6);
  const expected = [];
  for (let mask = 0; mask < 5 ** 6; mask++) {
    const row = range(6).map((i) => (Math.floor(mask / 5 ** i) % 5) + 1);
    const coords = used.map((i) => [Math.floor(i / 64), i % 64, Math.floor(i / 64) + (i % 64)]);
    if (
      !row.some((v, i) =>
        row.slice(i + 1).some((w, j) => w === v && coords[i].some((z, d) => z === coords[i + j + 1][d])),
      )
    )
      expected.push(row);
  }
  compare(p, expected);
  p.columns = p.rows = p.regions = false;
  assert.equal(gridEngine(p).search(20000, 0).count, 5 ** 6);
});
test("Joint intentions, counterexamples and line trials never alter public counts or public files", () => {
  const p = newGrid("overlap", 4);
  p.intentions = { 0: 1, 1: 1 };
  const result = analyzeGrid({ grid: p, cap: 4000 });
  assert.equal(result.count, 3456);
  assert.equal(result.privateAnswer.length, 0);
  assert.deepEqual(
    result.goals.map((g) => g.status),
    ["open", "open"],
  );
  p.givens = { 0: 1 };
  const check = analyzeGrid({ grid: p, cap: 10 });
  assert.deepEqual(
    check.goals.map((g) => g.status),
    ["forced", "impossible"],
  );
  assert.equal(check.goals[1].witness[0], 1);
  delete p.intentions[1];
  const s = analyzeGrid({
    grid: p,
    cap: 1000,
    candidates: true,
    trial: { start: 0, length: 3, kind: "thermo" },
  });
  assert.equal(s.count, 864);
  assert.equal(s.trials.length, 3);
  for (const t of s.trials) {
    const q = { ...p, clues: [t.clue] };
    assert.equal(t.count, gridEngine(q).search(1000).count);
    assert.equal(t.intended, !!t.count);
  }
  p.secret = "private";
  assert.deepEqual(publicGrid(p).intentions, {});
  assert.ok(!JSON.stringify(publicGrid(p)).includes("private"));
});
test("Geometry changes cannot silently discard clues, intentions, or givens", () => {
  const p = newGrid("overlap", 4);
  p.givens = { 0: 1 };
  p.holes = [0];
  assert.throws(() => checkGrid(p), /outside/);
  p.givens = {};
  p.clues = [{ kind: "arrow", cells: [0, 1, 2] }];
  assert.throws(() => checkGrid(p), /active/);
  p.holes = [];
  p.clues[0].kind = "__proto__";
  assert.throws(() => checkGrid(p));
  p.clues = [];
  p.boards.push(0);
  assert.throws(() => checkGrid(p));
  assert.throws(() => newGrid("hex", 6));
});

test("Board and local multiplicities respect independent alphabets, support and distinct counts", () => {
  const p = newGrid("square", 3);
  p.symbols = 4;
  p.regions = false;
  p.boardTypes = 3;
  const latins = [];
  for (let m = 0; m < 4 ** 9; m++) {
    const a = range(9).map((i) => 1 + ((m >> (i * 2)) & 3));
    if (new Set(a).size !== 3) continue;
    if (
      range(3).every(
        (r) =>
          new Set(a.slice(r * 3, r * 3 + 3)).size === 3 && new Set([a[r], a[r + 3], a[r + 6]]).size === 3,
      )
    )
      latins.push(a);
  }
  assert.equal(latins.length, 48);
  const e = gridEngine(p),
    s = e.search(100, 100);
  assert.deepEqual(s.samples.map((x) => x.join("")).sort(), latins.map((x) => x.join("")).sort());
  const c = e.trueCandidates(100);
  for (let i = 0; i < 9; i++) assert.deepEqual(c.frequency.slice(i * 16, i * 16 + 4), [12, 12, 12, 12]);
  p.clues = [{ kind: "variety", cells: [0, 65, 130], value: 1 }];
  const q = latins.filter((a) => a[0] === a[4] && a[4] === a[8]);
  assert.equal(gridEngine(p).search(100).count, q.length);
  assert.throws(() => checkGrid({ ...p, boardTypes: 2 }));
  assert.throws(() => checkGrid({ ...p, symbols: 17 }));
});
test("Suguru rooms and aligned boards use the chosen symbol range", () => {
  const p = newGrid("square", 3);
  Object.assign(p, {
    rows: false,
    columns: false,
    antiKing: true,
    symbols: 6,
    clues: [
      { kind: "room", cells: [0, 1, 2] },
      { kind: "room", cells: [64, 65, 66, 128, 129, 130] },
    ],
  });
  const s = gridEngine(p).search(1000, 1000);
  assert.ok(s.count > 0 && !s.capped);
  assert.ok(s.samples.every((a) => a.slice(0, 3).every((v) => v <= 3)));
  p.boards.push(at(4, 0));
  p.paired = true;
  p.givens = { 0: 2, [at(4, 0)]: 2 };
  assert.equal(gridEngine(p).search().count, 0);
});
