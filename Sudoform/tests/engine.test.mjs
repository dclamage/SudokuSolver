import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { blank, groups, validate, kinds, physical, ruleGroup, range } from "../dist/model.js";
import { linkExample, linkedClue } from "../dist/link-presets.js";
import { Engine } from "../dist/engine.js";
import { sample } from "../dist/sample.js";
import { impact, placements } from "../dist/impact.js";
import { startLogic, movesFor, trace, applyMove } from "../dist/logic.js";
import { padUrl, scl, visibleCells } from "../dist/scene.js";

const corpus = JSON.parse(readFileSync(new URL("../../benchmarks/corpus.json", import.meta.url)));
for (const row of corpus.filter(
  (r) =>
    r.givens &&
    r.givens.length === 81 &&
    ["solve", "count"].includes(r.op) &&
    r.category.startsWith("vanilla"),
)) {
  test("C# corpus / " + row.name, () => {
    const q = blank();
    q.givens = Array.from(row.givens, Number);
    const r = new Engine(q).search(2);
    assert.equal(r.count, 1);
    assert.ok(groups(q).every((g) => new Set(g.map((i) => r.solution[i])).size === 9));
  });
}

test("square grids, boxes, Latin squares, irregular regions and contradictions", () => {
  for (const n of [4, 5, 6, 9, 12, 16]) {
    const p = blank(n);
    const { solution } = new Engine(p).search(1);
    for (const group of groups(p)) assert.equal(new Set(group.map((i) => solution[i])).size, n);
  }
  const p = blank(4);
  assert.equal(new Engine(p).search(288).capped, false);
  assert.equal(new Engine(p).search(287).capped, true);
  assert.equal(new Engine(blank(4, 1)).search(1000).count, 576);
  p.regions = [0, 0, 0, 1, 0, 1, 1, 1, 2, 2, 2, 3, 2, 3, 3, 3];
  assert.ok(new Engine(p).search(2).count > 0);
  p.givens[0] = p.givens[5] = 1;
  p.givens[6] = 1;
  assert.equal(new Engine(p).search(10).count, 0);
  p.regions[5] = 0;
  assert.throws(() => new Engine(p), /region/);
});

// Build a separate enumeration without using solver filters.
function permutations(a) {
  return a.length ? a.flatMap((d) => permutations(a.filter((x) => x !== d)).map((t) => [d, ...t])) : [[]];
}
const rows = permutations([1, 2, 3, 4]);
const all = [];
function fill(board = []) {
  if (board.length === 16) {
    all.push(board);
    return;
  }
  for (const row of rows)
    if (
      row.every(
        (d, i) =>
          !board.some(
            (x, j) =>
              x === d &&
              (j % 4 === i ||
                (Math.floor(j / 8) === Math.floor(board.length / 8) &&
                  Math.floor((j % 4) / 2) === Math.floor(i / 2))),
          ),
      )
    )
      fill([...board, ...row]);
}
fill();
const separate = (values) => new Set(values).size === values.length;
const sum = (a) => a.reduce((s, d) => s + d, 0);
const consecutive = (a) => separate(a) && Math.max(...a) - Math.min(...a) === a.length - 1;
const path = [0, 1, 6];
const unmarked = (allowed) => (_, v) =>
  v.every((d, i) => (i % 4 === 3 || allowed(d, v[i + 1])) && (i >= 12 || allowed(d, v[i + 4])));
function rankedLines(grid) {
  const lines = [];
  for (let i = 0; i < 4; i++) {
    const row = grid.slice(i * 4, i * 4 + 4);
    const column = grid.filter((_, j) => j % 4 === i);
    lines.push(row.join(""), column.join(""), row.reverse().join(""), column.reverse().join(""));
  }
  return lines.sort();
}
const cases = [
  ["linked", [0, 1, 2, 5, 6, 7], ([a, b, c, d, e, f]) => a + b + c === d + e + f, undefined,
    linkExample("match", blank(4)).rule],
  [
    "shading",
    [],
    (_, ds) =>
      ds[0] % 2 === 1 &&
      [0, 1, 2, 4, 5, 6, 8, 9, 10].every((i) => [i, i + 1, i + 4, i + 5].some((j) => !(ds[j] % 2))),
    undefined,
    { shading: { clues: [1, ...Array(15).fill(0)], dark: [1, 3], connected: 0, noSquare: 1 } },
  ],
  ["values", [0, 5], (ds) => ds.every((d) => d === 1 || d === 3), undefined, { numbers: [1, 3] }],
  [
    "group",
    [0, 1, 5],
    ([a, b, c]) => a + b === 5 || b < c,
    undefined,
    {
      group: {
        join: "any",
        children: [
          { kind: "sum", cells: [0, 1], value: 5 },
          { kind: "thermo", cells: [1, 5] },
        ],
      },
    },
  ],
  [
    "recipe",
    [],
    (_, v) => v.every((d, i) => d !== 2 || v[i - 4] === 1 || v[i + 4] === 4),
    undefined,
    {
      label: "Flatmates",
      recipe: {
        type: "neighbors",
        trigger: 2,
        tests: [
          { x: 0, y: -1, digit: 1 },
          { x: 0, y: 1, digit: 4 },
        ],
        amount: "any",
        count: 1,
      },
    },
  ],
  ["negativeRatio", [], unmarked((a, b) => a !== 2 * b && b !== 2 * a)],
  ["negativeDifference", [], unmarked((a, b) => Math.abs(a - b) !== 1)],
  ["negativeXV", [], unmarked((a, b) => a + b !== 5 && a + b !== 10)],
  ["negativeRatio", [], unmarked((a, b) => a !== 3 * b && b !== 3 * a), undefined, { numbers: [3] }],
  ["negativeDifference", [], unmarked((a, b) => Math.abs(a - b) !== 3), undefined, { numbers: [3] }],
  ["negativeXV", [], unmarked((a, b) => a + b !== 7), undefined, { numbers: [7] }],
  [
    "machine",
    path,
    (v) => v.filter((x) => x % 2).length === 1,
    undefined,
    {
      label: "One odd",
      description: "Exactly one odd digit.",
      machine: {
        states: [
          { name: "None", start: true, accept: false },
          { name: "One", start: false, accept: true },
        ],
        transitions: [
          { from: 0, to: 0, on: "even" },
          { from: 0, to: 1, on: "odd" },
          { from: 1, to: 1, on: "even" },
        ],
        examples: [],
      },
    },
  ],
  ["thermo", path, ([a, b, c]) => a < b && b < c],
  ["slow", path, ([a, b, c]) => a <= b && b <= c],
  ["arrow", path, ([a, b, c]) => a === b + c],
  [
    "tomtom", path,
    (d) => {
      const [a, b, c] = d.slice().sort((x, y) => y - x);
      return [a + b + c, a - b - c, a * b * c, a / b / c].includes(2);
    },
    2,
  ],
  ["rellik", path, (d) => separate(d) && sum(d) !== 7 && !d.some((a) => d.includes(7 - a)), 7],
  ["killer", path, (d) => sum(d) === 7 && separate(d), 7],
  ["renban", path, consecutive],
  ["whispers", path, ([a, b, c]) => Math.abs(a - b) >= 2 && Math.abs(b - c) >= 2, 2],
  ["palindrome", path, ([a, , c]) => a === c],
  ["dot", [0, 1], ([a, b]) => Math.abs(a - b) === 1],
  ["dot", [0, 1], ([a, b]) => a === 2 * b || b === 2 * a, 2],
  ["between", path, ([a, b, c]) => (b - a) * (c - b) > 0],
  ["lockout", path, ([a, b, c]) => Math.abs(a - c) >= 2 && (b - a) * (c - b) < 0, 2],
  ["lunchbox", path, (v) => separate(v) && v[1] === 2 && Math.min(...v) === 1, 2],
  ["lunchbox", path, (v) => separate(v) && (v[1] === Math.min(...v) || v[1] === Math.max(...v)), 0],
  ["double", [0, 1, 6, 7], ([a, b, c, d]) => a + d === b + c],
  ["regionSum", path, ([a, b, c]) => a + b === c],
  ["segmentSum", path, ([a, b, c]) => a === b + c, undefined, { cuts: [1] }],
  [
    "segmentSum",
    [0, 1, 6, 7, 10],
    ([a, b, c, d, e]) => a + b === c && c === d + e,
    undefined,
    { cuts: [2, 3] },
  ],
  ["zipper", path, ([a, b, c]) => a + c === b],
  ["zipper", [0, 1, 6, 7], ([a, b, c, d]) => a + d === b + c],
  ["modular", path, (v) => separate(v.map((x) => x % 3))],
  ["entropy", path, (v) => separate(v.map((x) => Math.floor((x - 1) / 3)))],
  ["nabner", [0, 1], ([a, b]) => Math.abs(a - b) > 1],
  ["unique", path, separate],
  ["counting", [0, 5, 6, 8, 11], (d) => d.every((v) => d.filter((x) => x === v).length === v)],
  ["sum", path, (d) => sum(d) === 7, 7],
  ["xv", [0, 1], (d) => sum(d) === 5, 5],
  ["less", [0, 1], ([a, b]) => a < b],
  ["even", [0], ([a]) => a % 2 === 0],
  ["odd", [0], ([a]) => a % 2 !== 0],
  ["min", [0], ([a], v) => a < v[1] && a < v[4]],
  ["max", [0], ([a], v) => a > v[1] && a > v[4]],
  ["hiddenSky", [0, 1, 2, 3], (d) => d.find((x, i) => x < d[i - 1]) === 2, 2],
  ["sky", [0, 1, 2, 3], (d) => d.filter((x, i) => x > Math.max(...d.slice(0, i))).length === 2, 2],
  [
    "fullRank",
    [0, 4, 8, 12],
    (d, grid) => {
      const entries = rankedLines(grid);
      return entries.indexOf(d.join("")) === 6 && entries.lastIndexOf(d.join("")) === 6;
    },
    7,
  ],
  ["noRankTies", [], (_, grid) => separate(rankedLines(grid))],
  ["xsum", [0, 4, 8, 12], (d) => sum(d.slice(0, d[0])) === 5, 5],
  [
    "sandwich",
    [3, 2, 1, 0],
    (d) => sum(d.slice(Math.min(d.indexOf(1), d.indexOf(4)) + 1, Math.max(d.indexOf(1), d.indexOf(4)))) === 2,
    2,
  ],
  ["little", [0, 5, 10, 15], (d) => sum(d) === 9, 9],
  [
    "taxicab",
    [],
    (_, v) =>
      v.every((d, i) =>
        v.every((x, j) => x !== d || Math.abs((i % 4) - (j % 4)) + Math.abs((i >> 2) - (j >> 2)) !== d),
      ),
  ],
  ["diag", [], (_, v) => separate([v[0], v[5], v[10], v[15]])],
  ["antiDiag", [], (_, v) => separate([v[3], v[6], v[9], v[12]])],
  [
    "king",
    [],
    (_, v) =>
      v.every((d, i) =>
        v.every(
          (x, j) => x !== d || Math.abs((i % 4) - (j % 4)) !== 1 || Math.abs((i >> 2) - (j >> 2)) !== 1,
        ),
      ),
  ],
  [
    "knight",
    [],
    (_, v) =>
      v.every((d, i) =>
        v.every((x, j) => x !== d || Math.abs(((i % 4) - (j % 4)) * ((i >> 2) - (j >> 2))) !== 2),
      ),
  ],
  [
    "nc",
    [],
    (_, v) =>
      v.every((d, i) =>
        v.every(
          (x, j) =>
            Math.abs(x - d) !== 1 || Math.abs((i % 4) - (j % 4)) + Math.abs((i >> 2) - (j >> 2)) !== 1,
        ),
      ),
  ],
  ["disjoint", [], (_, v) => [0, 1, 4, 5].every((i) => separate([v[i], v[i + 2], v[i + 8], v[i + 10]]))],
  [
    "quad",
    [1, 2, 5, 6],
    (v) => v.includes(2) && v.filter((d) => d === 3).length >= 2,
    undefined,
    { numbers: [2, 3, 3] },
  ],
  ["multi", path, (v) => separate(v) && [6, 8].includes(sum(v)), undefined, { numbers: [6, 8] }],
  ["clone", [0, 6], ([a, b]) => a === b, undefined, { label: "1" }],
  ["difference", [0, 1], ([a, b]) => Math.abs(a - b) === 2, 2],
  ["ratio", [0, 1], ([a, b]) => a === 3 * b || b === 3 * a, 3],
  ["rowIndex", [4], ([a], v) => v[(a - 1) * 4] === 2],
  ["colIndex", [4], ([a], v) => v[a + 3] === 1],
  ["boxIndex", [4], ([a], v) => v[[0, 1, 4, 5][a - 1]] === 3],
  [
    "distance",
    [],
    (_, v) =>
      v.every((d, i) =>
        v.every((x, j) => d !== x || Math.abs((i % 4) - (j % 4)) + Math.abs((i >> 2) - (j >> 2)) !== 2),
      ),
    2,
  ],
  [
    "diagonalNC",
    [],
    (_, v) =>
      v.every((d, i) =>
        v.every(
          (x, j) =>
            Math.abs(d - x) !== 1 || Math.abs((i % 4) - (j % 4)) !== 1 || Math.abs((i >> 2) - (j >> 2)) !== 1,
        ),
      ),
  ],
  [
    "knightmare",
    [],
    (_, v) =>
      v.every((d, i) =>
        v.every(
          (x, j) => ![5, 15].includes(x + d) || Math.abs(((i % 4) - (j % 4)) * ((i >> 2) - (j >> 2))) !== 2,
        ),
      ),
  ],
  [
    "pattern",
    path,
    (v) => /1.*2/.test(v.join("")),
    undefined,
    { label: "One before two", pattern: ".*1.*2.*", description: "A 1 precedes a 2." },
  ],
  ["custom", path, ([a, b, c]) => a % 2 !== b % 2 && b % 2 !== c % 2],
];
test("compiled patterns keep exactly the supported digits of all matching sequences", async () => {
  const { patternRule } = await import("../dist/pattern.js");
  for (const source of [
    ".*1.*2.*",
    "(12|21)+[34]?",
    "(1?2*)*.3",
    "([12]|[34])+",
    "1[24]?3",
    "1?2?3?4?",
    ".".repeat(31),
  ]) {
    const length = source.length === 31 ? 31 : 4;
    const rule = patternRule(
      source,
      4,
      Array.from({ length }, (_, i) => i),
    );
    const regex = new RegExp("^(" + source + ")$");
    for (const start of [15, 3, 6, 10]) {
      const board = new Uint16Array(length).fill(length === 31 ? 2 : 15);
      board[0] = start;
      const expected = new Uint16Array(length);
      function enumerate(prefix) {
        if (prefix.length === length) {
          if (regex.test(prefix.join(""))) prefix.forEach((d, i) => (expected[i] |= 1 << (d - 1)));
          return;
        }
        for (let d = 1; d <= 4; d++) if (board[prefix.length] & (1 << (d - 1))) enumerate([...prefix, d]);
      }
      enumerate([]);
      assert.equal(rule.filter(board), !!expected[0], source);
      if (expected[0]) assert.deepEqual(board, expected, source);
    }
  }
  for (const bad of ["(12", "5", "[]", "1||2", "A", "1**", ".".repeat(32)])
    assert.throws(() => patternRule(bad, 4, path));
});

test("independent oracle covers all logical constraints", () => {
  assert.equal(all.length, 288);
  assert.deepEqual(new Set(cases.map((c) => c[0])), new Set(kinds.filter(physical)));
});
for (const [kind, cells, valid, value, extra] of cases) {
  test(`${kind} ${cells} ${value ?? ""} — exhaustive count, witnesses, masks and frequencies`, () => {
    const q = blank(4);
    q.elements.push({
      kind,
      cells,
      value,
      ...extra,
      ...(kind === "custom" ? { table: [10, 5, 10, 5] } : {}),
    });
    const engine = new Engine(validate(q));
    const expected = all.filter((sol) =>
      valid(
        cells.map((i) => sol[i]),
        sol,
      ),
    );
    const r = engine.search(300, 300);
    assert.deepEqual(new Set(r.samples.map((x) => x.join())), new Set(expected.map((x) => x.join())));
    assert.equal(r.count, expected.length);
    const { masks, frequency } = engine.trueCandidates(5);
    assert.deepEqual(engine.trueCandidates().masks, masks);
    for (let i = 0; i < 16; i++) {
      assert.equal(
        masks[i],
        expected.reduce((m, row) => m | (1 << (row[i] - 1)), 0),
      );
      for (let d = 1; d <= 4; d++)
        assert.equal(frequency[i * 16 + d - 1], Math.min(5, expected.filter((row) => row[i] === d).length));
    }
  });
}

test("every step of classic and variant inference chains follows from the independent oracle", () => {
  let eliminated = 0,
    placed = 0,
    special = 0;
  for (const [kind, cells, valid, value, extra] of cases) {
    const p = blank(4);
    p.elements = [{ kind, cells, value, ...extra, ...(kind === "custom" ? { table: [10, 5, 10, 5] } : {}) }];
    for (const givens of [[1], [0, 0, 3, 0, 0, 4], [0, 0, 0, 0, 1]]) {
      p.givens.fill(0);
      p.givens.splice(0, givens.length, ...givens);
      const solutions = all.filter(
        (sol) =>
          givens.every((d, i) => !d || sol[i] === d) &&
          valid(
            cells.map((i) => sol[i]),
            sol,
          ),
      );
      if (!solutions.length) continue;
      const s = startLogic(p);
      for (const m of movesFor(p, s)) {
        if (!m.chain) continue;
        if (m.place) placed++;
        else eliminated++;
        if (m.chain.some((pt) => pt.via && !["cell", "house"].includes(pt.via))) special++;
        const next = applyMove(p, s, m);
        for (const sol of solutions) {
          assert.ok(
            sol.every((d, i) => next.masks[i] & (1 << (d - 1))),
            m.reason,
          );
          const truth = m.chain.map((pt) => (pt.cells??[pt.cell]).some(i=>sol[i]===pt.digit)===pt.on);
          assert.equal(truth[0], false, m.reason);
          assert.equal(truth.at(-1), true, m.reason);
          for (let i = 1; i < truth.length; i++) assert.ok(!truth[i - 1] || truth[i], m.reason);
        }
      }
    }
  }
  assert.ok(eliminated && placed && special);
});

test("worker frontiers partition solutions without overlap, including at exact caps", () => {
  const p = blank(4);
  const engine = new Engine(p);
  for (const workers of [2, 3, 4]) {
    const parts = Array.from({ length: workers }, (_, i) => engine.countPart(288, i, workers));
    assert.equal(
      parts.reduce((sum, r) => sum + r.count, 0),
      288,
    );
    for (const [i, part] of parts.entries()) {
      assert.equal(engine.countPart(part.count, i, workers).capped, false);
      assert.equal(engine.countPart(part.count - 1, i, workers).capped, true);
    }
    const found = engine
      .partition(workers * 8)
      .flatMap((b) => engine.search(288, 288, b).samples.map((sol) => sol.join("")));
    assert.equal(found.length, 288);
    assert.deepEqual(new Set(found), new Set(all.map((sol) => sol.join(""))));
  }
  let reports = 0;
  const large = new Engine(blank(6)).countPart(17000, 0, 4, (r) => {
    assert.equal(r.count, ++reports * 8192);
    assert.equal(r.samples.length, 10);
  });
  assert.equal(reports, 2);
  assert.equal(large.capped, true);
  assert.equal(large.count, 17000);
  assert.equal(new Engine(sample()).countPart(10, 0, 4).count, 1);
  p.givens[0] = p.givens[1] = 2;
  assert.equal(new Engine(p).partition(16).length, 0);
});

test("placement analysis reports exact counts and remains sound with a tiny base cap", () => {
  const p = blank(4);
  const expected = placements(4, "arrow", 3, true)
    .map((cells) => ({
      cells,
      count: all.filter((s) => s[cells[0]] === s[cells[1]] + s[cells[2]]).length,
      capped: false,
    }))
    .filter((x) => x.count)
    .sort((a, b) => a.count - b.count);
  assert.ok(expected.length > 0);
  for (const cap of [1, 300]) {
    const r = impact(p, { kind: "arrow", cells: [] }, 3, true, undefined, cap);
    assert.equal(r.capped, cap === 1);
    assert.deepEqual(r.placements, expected);
  }
});

test("all offered moves at every step preserve the solution, including custom forcing", () => {
  const p = sample();
  p.techniques.push({ kind: "arrow", name: "Arrow squeeze", depth: 2 });
  const r = new Engine(p).search(2);
  assert.equal(r.count, 1);
  let s = startLogic(p),
    found = false;
  const path = trace(p, s);
  assert.ok(path.solved);
  for (const m of path.steps) {
    for (const option of movesFor(p, s)) {
      if (option.title === "Arrow squeeze") found = true;
      const next = applyMove(p, s, option);
      assert.ok(r.solution.every((d, i) => next.masks[i] & (1 << (d - 1))));
    }
    s = applyMove(p, s, m);
  }
  assert.ok(found);
  assert.deepEqual(s.values, r.solution);
});

test("withholding a naked single finds the alternative hidden single", () => {
  const p = sample();
  p.givens = new Engine(p).search().solution;
  p.givens[1] = 0;
  const s = startLogic(p),
    m = movesFor(p, s)[0];
  const r = trace(p, s, m);
  assert.equal(m.title, "Naked single");
  assert.equal(r.bypass, true);
  assert.equal(r.steps[0].title, "Hidden single");
});

test("fog needs correct triggers, exports zero-based coordinates and no solver marks", () => {
  const p = sample(),
    solution = new Engine(p).search().solution;
  p.elements.push(
    { kind: "light", cells: [0, 1, 2] },
    { kind: "reveal", cells: [1, 64, 65] },
    { kind: "text", cells: [42], label: "☀", color: "#abcdef" },
  );
  assert.throws(() => scl(p), /unique/);
  assert.deepEqual([...visibleCells(p, [0, 2], solution)], [0, 1, 2]);
  assert.deepEqual([...visibleCells(p, [0, 3], solution)], [0, 1, 2, 64, 65]);
  const data = scl(p, solution);
  assert.deepEqual(data.foglight, [
    [0, 0],
    [0, 1],
    [0, 2],
  ]);
  assert.equal(data.triggereffect[0].trigger.cell, "r1c2");
  assert.equal(data.triggereffect[0].effect.cells, "r8c2r8c3");
  assert.equal(data.overlays.at(-1).text, "☀");
  assert.equal(data.metadata.solution, solution.join(""));
  assert.equal(data.cages.length, 2);
  assert.match(padUrl(p, solution), /^https:\/\/sudokupad\.app\/scl/);
});
test("reject unsupported documents, invalid bindings, and invalid custom tables", () => {
  const p = sample();
  assert.throws(() => validate({ ...p, version: 2 }));
  for (const e of [
    { kind: "arrow", cells: [0, 1, 99] },
    { kind: "custom", cells: [1, 2], table: [1, 2] },
    { kind: "unknown", cells: [0] },
  ])
    assert.throws(() => validate({ ...p, elements: [e] }));
});

test("the uniqueness suggestion is sufficient and each added clue is necessary", async () => {
  const { makeUnique } = await import("../dist/impact.js");
  const p = blank(6);
  p.givens[0] = 4;
  const proposed = makeUnique(p);
  assert.equal(proposed[0], 4);
  assert.equal(new Engine({ ...p, givens: proposed }).search(2).count, 1);
  proposed.forEach((d, i) => {
    if (!d || p.givens[i]) return;
    const givens = proposed.slice();
    givens[i] = 0;
    assert.equal(new Engine({ ...p, givens }).search(2).count, 2);
  });
});
test("symbol permutations never extend to givens or arithmetic constraints", () => {
  const p = blank(4);
  p.givens[0] = 1;
  const engine = new Engine(p);
  assert.deepEqual(engine.trueCandidates().masks, engine.trueCandidates(10).masks);
  assert.equal(engine.trueCandidates().masks[1], 14);
  p.elements.push({ kind: "even", cells: [1] });
  assert.equal(new Engine(p).trueCandidates().masks[1], 10);
});

test("a 9×9 three-cell arrow survey covers every ordered touching path", () => {
  const at = (a, b) =>
    Math.max(Math.abs((a % 9) - (b % 9)), Math.abs(Math.floor(a / 9) - Math.floor(b / 9))) === 1;
  const expected = new Set();
  for (let a = 0; a < 81; a++)
    for (let b = 0; b < 81; b++)
      if (at(a, b))
        for (let c = 0; c < 81; c++) {
          if (a !== c && at(b, c)) expected.add([a, b, c].join());
        }
  assert.equal(expected.size, 3328);
  assert.deepEqual(new Set(placements(9, "arrow", 3, true).map((c) => c.join())), expected);
  const p = sample(),
    result = impact(p, { kind: "arrow", cells: [] }, 3, true);
  const solution = new Engine(p).search().solution;
  assert.equal(
    result.placements.length,
    [...expected].filter((key) => {
      const [a, b, c] = key.split(",");
      return solution[a] === solution[b] + solution[c];
    }).length,
  );
});

test("cage outies, house locks and manual techniques give sound results", () => {
  const q = blank(4);
  q.elements = [
    { kind: "killer", cells: [0, 1], value: 3 },
    { kind: "killer", cells: [2, 3, 7], value: 9 },
  ];
  const solutions = new Engine(q).search(300, 300).samples;
  assert.ok(solutions.length);
  const position = startLogic(q),
    moves = movesFor(q, position);
  assert.ok(moves.some((m) => m.title === "Outie" && m.place[0] === 7 && m.place[1] === 2));
  assert.ok(moves.some((m) => m.title === "Locked sum digit"));
  for (const m of moves) {
    const next = applyMove(q, position, m);
    for (const sol of solutions) assert.ok(sol.every((d, i) => next.masks[i] & (1 << (d - 1))));
  }
});

test("an XY-Wing eliminates the common digit only from cells seeing both wings", () => {
  const p = blank(9),
    s = startLogic(p);
  s.masks[0] = 3;
  s.masks[3] = 5;
  s.masks[27] = 6;
  const wing = movesFor(p, s).find((m) => m.title === "XY-Wing");
  assert.ok(wing);
  assert.deepEqual(wing.remove, [[30, 4]]);
});

test("all solver bindings reject invalid or unsupported imported geometry", () => {
  const p = blank(9);
  for (const e of [
    { kind: "dot", cells: [0, 2] },
    { kind: "sky", cells: [4, 5], value: 1 },
    { kind: ["thermo"], cells: [1, 2] },
  ]) {
    assert.throws(() => validate({ ...p, elements: [e] }));
  }
});

test("workspace history cannot overwrite a newer edit from another tab", async () => {
  const { Workspace } = await import("../dist/session.js");
  const stored = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, v) => stored.set(key, v),
    },
  });
  try {
    const a = new Workspace(),
      b = new Workspace();
    a.commit({ ...a.puzzle, title: "First tab" });
    a.history(false);
    assert.equal(a.puzzle.title, "Ripple Effect");
    a.history(true);
    b.commit({ ...b.puzzle, title: "Second tab" });
    assert.equal(b.status, "Save conflict");
    assert.equal(new Workspace().puzzle.title, "First tab");
  } finally {
    delete globalThis.localStorage;
  }
});

test("Shared meanings inside nested logic preserve exact board sets and projected frequencies", () => {
  // Fixed seed. Compare each generated clue with the same 288 independent
  // grids. A board can pass through several assignments of the two meanings.
  let seed = 937528;
  function random(n) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor((seed * n) / 2 ** 32);
  }
  function pair(a, b, key) {
    return [false, Math.abs(a - b) === 1, a === 2 * b || b === 2 * a, a + b === 5, a + b === 10][key];
  }
  for (let j = 0; j < 320; j++) {
    const p = blank(4), pool = range(16);
    const indices = range(5).map(() => pool.splice(random(pool.length), 1)[0]);
    const [a, b, c, d, f] = indices;
    const target = random(9) + 2;
    const link = linkedClue("Shared meanings", "", [[a, b], [c, d], [f]],
      "different(x,y)\npair(A,x)\npair(B,y)\nx+y+C == " + target, "x = 1..4\ny = 1..4");
    const sum = { kind: "sum", cells: [a, c], value: random(6) + 2 };
    const join = ["all", "any", "one"][j % 3];
    const alone = j % 4 === 0;
    p.elements = [alone ? link : ruleGroup(join, [link, sum])];
    const expected = all.filter((board) => {
      let ok = false;
      for (let x = 1; x <= 4; x++)
        for (let y = 1; y <= 4; y++)
          if (x !== y && pair(board[a], board[b], x) && pair(board[c], board[d], y) &&
              x + y + board[f] === target) ok = true;
      if (alone) return ok;
      const equal = board[a] + board[c] === sum.value;
      return join === "all" ? ok && equal : join === "any" ? ok || equal : ok !== equal;
    });
    const engine = new Engine(validate(p));
    const { samples, capped } = engine.search(300, 300);
    assert.equal(capped, false);
    assert.deepEqual(new Set(samples.map(x => x.join())), new Set(expected.map(x => x.join())), "Trial " + j);
    const { frequency } = engine.trueCandidates(300);
    for (const id of indices)
      for (let digit = 1; digit <= 4; digit++)
        assert.equal(frequency[id * 16 + digit - 1], expected.filter(b => b[id] === digit).length, "Trial " + j);
  }
});
