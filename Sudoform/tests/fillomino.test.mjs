import { fillCounts, fillCandidates } from "../dist/fill-candidates.js";
import { candidatesFromCheck } from "../dist/session.js";
import { surveyFill } from "../dist/fill-survey.js";
import assert from "node:assert/strict";
import test from "node:test";
import { Engine } from "../dist/engine.js";
import { FillSearch } from "../dist/fill-search.js";
import { range, validate } from "../dist/model.js";
import { newFill } from "../dist/fill-editor.js";
import { analyzeRegions } from "../dist/region-analysis.js";
import { checkIntentions } from "../dist/intentions.js";
import { scl } from "../dist/scene.js";
// Independent exact cover by connected subsets. Store each region size as
// one bit set of cells so a new region cannot touch one of equal size.
const neighbors = range(16).map((i) =>
  [i - 4, i - 1, i + 1, i + 4]
    .filter((j) => j >= 0 && j < 16 && Math.abs((i % 4) - (j % 4)) <= 1)
    .reduce((s, j) => s | (1 << j), 0),
);
const sets = range(16).map(() => []);
const count = new Uint8Array(65536);
for (let s = 1; s < 65536; s++) {
  count[s] = 1 + count[s & (s - 1)];
  let region = s & -s,
    last = 0,
    near = 0;
  while (region !== last) {
    last = region;
    for (let b = region; b; b &= b - 1) near |= neighbors[31 - Math.clz32(b & -b)];
    region |= s & near;
  }
  if (region === s) sets[31 - Math.clz32(s & -s)].push({ s, size: count[s], near: near & ~s });
}

const answers = [],
  bySize = new Uint32Array(17),
  board = new Uint16Array(17);
function cover(open, limit) {
  if (!open) {
    bySize[limit]++;
    if (limit <= 4) answers.push(range(16).map((i) => board.findIndex((s) => s & (1 << i))));
    return;
  }
  const i = 31 - Math.clz32(open & -open);
  for (const { s, size, near } of sets[i])
    if ((s & open) === s && !(near & board[size])) {
      board[size] |= s;
      cover(open ^ s, Math.max(limit, size));
      board[size] ^= s;
    }
}
cover(65535, 0);

test("Fillomino uses the region alphabet, permits repeated clues and matches exhaustive connected partitions", () => {
  const p = validate(newFill(4, 4));
  const e = new Engine(p);
  assert.equal(answers.length, 10783);
  assert.equal(
    bySize.reduce((a, b) => a + b, 0),
    259728,
  );
  const r = e.search(11000, 11000);
  assert.deepEqual(r.samples.map((a) => a.join("")).sort(), answers.map((a) => a.join("")).sort());
  p.givens[1] = p.givens[2] = 2;
  p.fill.joins.push([4, 8]);
  p.fill.borders.push([10, 11]);
  const expect = answers.filter((a) => a[1] === 2 && a[2] === 2 && a[4] === a[8] && a[10] !== a[11]);
  assert.ok(expect.length);
  const trial = new Engine(validate(p));
  const tc = trial.trueCandidates(10000);
  assert.equal(trial.search(2000).count, expect.length);
  for (let i = 0; i < 16; i++)
    for (let d = 1; d <= 4; d++) {
      assert.equal(tc.frequency[i * 16 + d - 1], expect.filter((a) => a[i] === d).length);
    }
  assert.equal(scl(p).lines.length, 2);
  assert.deepEqual(scl(p).regions, []);
  assert.match(scl(p).metadata.rules, /same|equal/);
  assert.throws(() => validate({ ...p, fill: { ...p.fill, max: 1 } }));
});
test("Fillomino sizes beyond the board width and isolated components", () => {
  const p = newFill(4, 16);
  p.givens[0] = 16;
  const r = new Engine(validate(p)).search();
  assert.equal(r.count, 1);
  assert.deepEqual(r.solution, Array(16).fill(16));
  assert.throws(() => scl(p), /above 9/);
  p.fill.borders = [[3, 7]];
  assert.equal(new Engine(p).search().count, 0);
  p.fill.borders = [];
  p.givens[0] = 15;
  assert.equal(new Engine(p).search(100).count, 15);
  p.givens[0] = 2;
  p.givens[1] = p.givens[4] = 1;
  assert.equal(new Engine(p).search().count, 0);
});
test("Independent full answer proof for each edge and membership uses connected regions", () => {
  const p = newFill(4, 4);
  const q = { anchor: 0, include: [], exclude: [], level: "joint", prove: true, pockets: false, cap: 1 };
  const areas = answers.map((a) => {
    const path = new Set([0]);
    for (const i of path)
      for (let j = 0; j < 16; j++) if (a[j] === a[0] && neighbors[i] & (1 << j)) path.add(j);
    return path;
  });
  const result = analyzeRegions(p, q);
  for (const {
    pair: [a, b],
    state,
  } of result.edges)
    assert.equal(
      state,
      answers.reduce((s, g) => s | (g[a] === g[b] ? 1 : 2), 0),
    );
  for (const i of range(16))
    assert.equal(
      result.states[i],
      areas.reduce((s, a) => s | (a.has(i) ? 1 : 2), 0),
    );
  const goal = { layer: "region", anchor: 0, cells: [5], mask: 1, mode: "every", count: 0 };
  p.intentions = [goal, { ...goal, cells: [1, 4, 5], mode: "exactly", count: 3 }];
  assert.ok(checkIntentions(validate(p)).possible.length);
  p.givens[0] = p.givens[5] = 1;
  const check = checkIntentions(p);
  assert.ok(check.publicAnswer.length);
  assert.equal(check.tests[0].verdict, "impossible");
  assert.equal(check.tests[1].verdict, "impossible");
});

test("Fill search matches independent bounded and unrestricted partitions, including unnumbered regions", () => {
  const p = newFill(4, 4);
  const e = new FillSearch(p);
  assert.equal(e.boundedSearch(100, 100, 1), undefined);
  const r = e.search(11000, 11000);
  assert.deepEqual(r.samples.map(String).sort(), answers.map(String).sort());
  const open = new FillSearch(newFill(4, 16)).search(300000, 0);
  assert.equal(
    open.count,
    bySize.reduce((a, b) => a + b),
  );
  assert.equal(open.capped, false);
  for (let j = 0; j < 32; j++) {
    const q = newFill(4, 4),
      sample = answers[(738 * j) % answers.length];
    for (const i of [j % 16, (j * 5 + 1) % 16]) q.givens[i] = sample[i];
    q.fill.joins.push([0, 1], [1, 5]);
    q.fill.borders.push([9, 13], [4, 5]);
    const match = answers.filter(
      (a) =>
        q.givens.every((v, i) => !v || a[i] === v) &&
        a[0] === a[1] &&
        a[1] === a[5] &&
        a[9] !== a[13] &&
        a[4] !== a[5],
    );
    const search = new FillSearch(q);
    assert.deepEqual(search.search(11000, 11000).samples.map(String).sort(), match.map(String).sort());
    assert.equal(search.search(1).capped, match.length > 1);
  }
});

test("Fill search handles 33 and 256 as whole sizes and distinguishes a touching duplicate", () => {
  for (const n of [6, 16]) {
    const p = newFill(n, n * n);
    const full = Array(n * n).fill(n * n);
    p.givens[0] = n * n;
    const search = new FillSearch(p);
    const r = search.search(1);
    assert(!r.capped);
    assert.deepEqual(r.solution, full);
    p.fill.borders.push([0, 1]);
    assert.equal(new FillSearch(p).search(1).count, 0);
  }
  const q = newFill(6, 36);
  q.givens[0] = 33;
  q.givens[35] = 3;
  const result = new FillSearch(q).search(500, 500);
  assert.ok(!result.capped && result.count > 1);
  for (const answer of result.samples) assert.equal(answer.filter((v) => v === 33).length, 33);
  q.givens[1] = 4;
  assert.equal(new FillSearch(q).search(1).count, 0);
});

test("joined cells respect all given size restrictions and repeated calls restore exclusions", () => {
  const p = newFill(4, 4);
  p.fill.joins.push([0, 1], [1, 2]);
  p.givenMarks = { center: Array(16).fill(0), corner: Array(16).fill(0) };
  p.givenMarks.center[0] = 12;
  p.givenMarks.center[2] = 4;
  const groups = answers.filter((a) => a[0] === 3 && a[1] === 3 && a[2] === 3);
  const engine = new FillSearch(p);
  assert.equal(engine.search(0).capped, true);
  assert.equal(engine.search(5000).count, groups.length);
  assert.equal(engine.boundedSearch(100, 10, 1), undefined);
  assert.equal(engine.search(5000).count, groups.length);
  p.givens[1] = 4;
  assert.equal(new FillSearch(p).search().count, 0);
  p.centerHints = true;
  assert.equal(new FillSearch(p).search(5000).count, new Engine(p).search(5000).count);
  p.fill.borders = [[1, 2]];
  assert.throws(() => new FillSearch(p));
});

test("an isolated piece needs a viable size even when distant regions still have open exits", () => {
  const p = newFill(8, 64);
  p.givens[1] = p.givens[8] = 1;
  p.givens[54] = 9;
  assert.equal(new FillSearch(p).boundedSearch(2, 0, 1).count, 0);

  const joined = newFill(4, 16);
  joined.givens.fill(14, 2);
  joined.fill.joins = [[0, 1]];
  joined.fill.borders = [[0, 4], [1, 5], [1, 2]];
  const r = new FillSearch(joined).search(2, 1);
  assert.equal(r.count, 1);
  assert.deepEqual(r.solution, [2, 2, ...Array(14).fill(14)]);

  const search = new FillSearch(newFill(5, 12));
  const first = search.search(20, 20);
  assert.equal(search.boundedSearch(20, 20, 2), undefined);
  assert.deepEqual(search.search(20, 20), first);
});

test("Fillomino impact compares adding, swapping and erasing against exact independent answers", () => {
  const p = newFill(4, 4);
  p.givens[0] = p.givens[1] = 1;
  p.givens[10] = 3;
  p.fill.borders.push([4, 8]);
  p.fill.joins.push([2, 3]);
  validate(p);
  const before = structuredClone(p);
  const allowed = answers.filter((a) => a[4] !== a[8] && a[2] === a[3]);
  const count = (cell, size) =>
    allowed.filter((a) => p.givens.every((d, i) => (i === cell ? !size || a[i] === size : !d || a[i] === d)))
      .length;
  for (const cap of [1, 4, 1000]) {
    for (const query of [
      ...range(5).map((brush) => ({ brush })),
      { cell: 0 },
      { cell: 1 },
      { cell: 9 },
      { cell: 10 },
    ]) {
      const s = surveyFill(p, { cap, ...query, prove: true });
      assert.deepEqual(s.current, { count: 0, capped: false });
      assert.equal(s.size, s.options.length);
      if (query.brush === 0)
        assert.deepEqual(
          s.options.map((o) => o.cell),
          [0, 1, 10],
        );
      for (const o of s.options) {
        if (query.brush !== undefined)
          assert.equal(o.size, p.givens[o.cell] === query.brush ? 0 : query.brush);
        const k = count(o.cell, o.size);
        assert.deepEqual(o.total, { count: Math.min(k, cap), capped: k > cap });
      }
    }
  }
  assert(surveyFill(p, { cell: 0, cap: 1 }).options.some((o) => o.total?.count));
  assert.deepEqual(p, before);
});
test("comparing Fillomino sizes keeps exact counts at the cap, even above size 16", () => {
  const p = newFill(6, 36);
  p.givens[0] = 36;
  const s = surveyFill(p, { cell: 3, cap: 1 });
  assert.equal(s.options.length, 36);
  assert.deepEqual(
    s.options.map((o) => o.total),
    range(36).map((i) => ({ count: i === 35 ? 1 : 0, capped: false })),
  );
  const map = surveyFill(p, { brush: 36, cap: 1 });
  assert.deepEqual(map.options[0], { cell: 0, size: 0, total: { count: 1, capped: true } });
  assert.deepEqual(map.options[1], { cell: 1, size: 36, total: { count: 1, capped: false } });
  assert.throws(() => surveyFill(p, { brush: 37, cap: 1 }), /size/);
  assert.throws(() => surveyFill(p, { cell: 36, cap: 1 }), /cell/);
  assert.throws(() => surveyFill(p, { brush: 2, cell: 1, cap: 1 }), /cell/);
  assert.throws(() => surveyFill(p, { brush: 1, cap: 0 }), /cap/);
});

test("Fillomino quantities and their complements match independent connected partitions", () => {
  const p = newFill(4, 4);
  p.fill.joins = [
    [0, 1],
    [1, 5],
  ];
  p.fill.borders = [[3, 7]];
  const legal = answers.filter((a) => a[0] === a[1] && a[1] === a[5] && a[3] !== a[7]);
  assert(legal.length > 50);
  const area = (a, i) => {
    const path = new Set([i]);
    for (const k of path)
      for (let j = 0; j < 16; j++) if (a[k] === a[j] && neighbors[k] & (1 << j)) path.add(j);
    return path;
  };
  const passes = (a, t) => {
    const path = t.sizes ? null : area(a, t.anchor);
    const k = t.cells.filter((i) => (path ? path.has(i) : t.sizes.includes(a[i]))).length;
    return (t.lo <= k && k <= t.hi) !== !!t.negate;
  };
  const cells = [0, 1, 5, 6, 9, 11];
  for (let i = 0; i < 32; i++) {
    const lo = i % 5,
      hi = lo + (i % 3);
    const goal = { cells, lo, hi, anchor: i % 16 };
    const digit = { cells: [2, 4, 5, 8], sizes: i % 2 ? [1, 3] : [2, 4], lo: i % 4, hi: 3 };
    for (const tests of [
      [goal],
      [{ ...goal, negate: true }],
      [digit, { ...goal, negate: !!(i % 2) }],
      [{ ...digit, negate: true }],
    ]) {
      const expect = legal.filter((a) => tests.every((t) => passes(a, t)));
      const engine = new FillSearch(p, tests);
      assert.deepEqual(engine.search(11000, 11000).samples.map(String).sort(), expect.map(String).sort());
    }
  }
});
test("Fillomino proofs see all 35 possible singleton positions after a capped count", () => {
  const p = newFill(6, 36);
  p.givens[0] = 35;
  const q = { anchor: 0, level: "joint", prove: true, cap: 1 };
  const proof = analyzeRegions(p, q);
  assert(proof.capped);
  assert.deepEqual(proof.states, [1, ...Array(35).fill(3)]);
  assert(proof.edges.every((e) => e.state === 3));
  const exact = analyzeRegions(p, { ...q, cap: 35 });
  assert.equal(exact.count, 35);
  assert(!exact.capped);
  assert.deepEqual(exact.freq, [35, ...Array(35).fill(34)]);
  const goal = { cells: [1, 8, 18, 35], mode: "exactly", count: 1, anchor: 0, layer: "region", mask: 2 };
  p.intentions = [
    goal,
    { ...goal, count: 2 },
    { ...goal, mode: "most" },
    { layer: "digits", cells: [35], mode: "every", count: 0, mask: 1 },
  ];
  const s = checkIntentions(p);
  assert.deepEqual(
    s.tests.map((t) => t.verdict),
    ["open", "impossible", "forced", "open"],
  );
  assert.deepEqual(s.possible, []);
  assert(s.tests[0].counterexample.every((v, i) => !goal.cells.includes(i) || v === 35));
  p.intentions.splice(1, 1);
  assert.equal(checkIntentions(p).possible[35], 1);
});

test("an edit can preserve a public answer and still conflict with private Fillomino intentions", () => {
  const p = newFill(4, 4);
  p.givens[0] = 2;
  p.intentions = [
    { layer: "region", cells: [1], anchor: 0, mask: 1, mode: "every", count: 0 },
    { layer: "digits", cells: [1, 14], mask: 2, mode: "every", count: 0 },
  ];
  const good = answers.filter((a) => a[0] === 2 && a[1] === 2 && a[14] === 2);
  assert(good.length > 0);
  for (const query of [{ cell: 0 }, { cell: 1 }, { cell: 14 }, { brush: 2 }, { brush: 3 }, { brush: 0 }]) {
    const r = surveyFill(validate(p), { cap: 1, ...query, prove: true });
    assert(r.goals);
    for (const o of r.options)
      assert.equal(
        o.intended,
        good.some((a) => !o.size || a[o.cell] === o.size),
      );
  }
  const r = surveyFill(p, { cap: 1, cell: 1 });
  assert(r.options[0].total.count === 1 && !r.options[0].intended);
  const impossible = newFill(4, 4);
  impossible.givens[0] = 1;
  impossible.givens[1] = 1;
  impossible.intentions = p.intentions;
  const fix = surveyFill(impossible, { cap: 1, brush: 2 });
  assert.equal(fix.options[1].intended, false);
});

test("large open region witnesses start with the reference piece and finish within a small visit budget", () => {
  const p = newFill(9, 81);
  for (const i of range(72)) {
    const t = { anchor: i, cells: [i + 9], lo: 1, hi: 1, negate: true };
    const s = new FillSearch(p, [t]).boundedSearch(0, 1, 20);
    assert(s?.capped);
    assert.notEqual(s.solution[i], s.solution[i + 9]);
  }
});

test("size probes share witnesses without double-counting or carrying any state across searches", () => {
  for (const cap of [1, 2, 100, 1300]) {
    const p = newFill(4, 4);
    if (cap > 100) p.givens[0] = 2;
    const all = cap > 100 ? answers.filter((a) => a[0] === 2) : answers;
    const expected = fillCounts(p, all, cap);
    for (const i of [0, 1, 7, 15])
      for (const d of [1, 2, 3, 4]) {
        assert.equal(expected.frequency[i * 16 + d - 1], Math.min(cap, all.filter((a) => a[i] === d).length));
      }
    assert.deepEqual(fillCandidates(p, cap, 13), expected);
  }
  const q = newFill(4, 4);
  q.fill.joins = [[1, 2]];
  q.fill.borders = [[2, 3]];
  q.givenMarks = { center: Array(16).fill(0), corner: Array(16).fill(0) };
  q.givenMarks.center[2] = 6;
  const match = answers.filter((a) => a[1] === a[2] && a[2] !== a[3] && [2, 3].includes(a[2]));
  assert.deepEqual(fillCandidates(q, 12), fillCounts(q, match, 12));
  const s = new FillSearch(q);
  s.prepareSizes();
  assert.equal(s.withSize(2, 4, 2, 0, 1000).count, 0);
  assert.equal(s.withSize(1, 3, 4, 1, 1), undefined);
  assert.equal(s.search(11000, 0).count, match.length);
  q.givens[1] = 1;
  assert.deepEqual(fillCandidates(q, 1), fillCounts(q, [], 1));
});
test("size 35, 36 and 256 never alias a smaller value in live or counted candidates", () => {
  for (const n of [6, 16]) {
    const p = newFill(n, n * n);
    p.givens[n] = n * n;
    const r = fillCandidates(p, 1);
    assert(r.fillSizes.every((row) => row.length === 1 && row[0] === n * n));
    assert(!r.masks.some(Boolean));
    assert.deepEqual(
      r.frequency,
      range(n ** 4).map((i) => +((i + 1) % (n * n) === 0)),
    );
    assert.deepEqual(candidatesFromCheck(p, new FillSearch(p).search(2, 2), 1), r);
  }
  const p = newFill(6, 36);
  p.givens[0] = 35;
  const r = fillCandidates(p, 100);
  assert.deepEqual(r.fillSizes[0], [35]);
  for (const i of range(36)) {
    assert.equal(r.frequency[i * 36 + 34], i ? 34 : 35);
    assert.equal(r.frequency[i * 36], i ? 1 : 0);
    assert.equal(r.frequency[i * 36 + 2], 0);
  }
  assert.throws(() => fillCandidates(p, 10001), /cap/);
});

test("selected Fillomino cells count each tuple once while preserving all support outside that selection", () => {
  const p = newFill(4, 4);
  p.fill.joins = [[0, 1]];
  const ok = answers.filter((a) => a[0] === a[1]);
  for (const selected of [Uint32Array.of(0), Uint32Array.of(1, 0), Uint32Array.of(2, 6, 10)]) {
    const key = (a) => Array.from(selected, (i) => a[i]).join();
    const expected = [...new Set(ok.map(key))].sort();
    const e = new FillSearch(p, [], selected);
    const r = e.search(1000, 1000);
    assert.equal(r.count, expected.length);
    assert.deepEqual(r.samples.map(key).sort(), expected);
    for (const cap of [1, 2, 100]) {
      const counts = fillCandidates(p, cap, 4, undefined, selected);
      for (let i = 0; i < 16; i++)
        for (let d = 1; d <= 4; d++) {
          const frequency = new Set(ok.filter((a) => a[i] === d).map(key)).size;
          assert.equal(counts.frequency[i * 16 + d - 1], Math.min(cap, frequency));
        }
    }
  }
});
test("Fillomino estimates weight decisions without counting multiple completions per selected answer", () => {
  const p = newFill(4, 4);
  const e = new FillSearch(p, [], Uint32Array.of(0));
  let k = 0;
  assert.deepEqual(
    e.estimate(4, () => k++ / 4),
    { estimate: 4, hits: 4, trials: 4 },
  );
  assert.equal(e.search(10).count, 4);
  const q = newFill(16, 256);
  q.givens[0] = 256;
  const single = new FillSearch(q);
  assert.deepEqual(single.estimate(8), { estimate: 1, hits: 8, trials: 8 });
  q.givens[1] = 2;
  assert.deepEqual(new FillSearch(q).estimate(8), { estimate: 0, hits: 0, trials: 8 });
});

test("an interrupted extension pass preserves every answer exactly once and uses the original visit budget", () => {
  const p = newFill(8, 16);
  const cells = "1....23....14....a1...a29.aa.3.3.9...94.9...99.4..49...694.22.6.";
  for (const i of [-1, 17, 47, 60]) {
    p.givens = Array.from(cells, (d) => (d === "." ? 0 : parseInt(d, 17)));
    if (i >= 0) p.givens[i] = 0;
    const expected = new Engine(validate(p)).search(50, 50);
    assert(!expected.capped);
    const e = new FillSearch(p);
    assert.equal(e.boundedSearch(50, 50, 220), undefined);
    const full = e.search(50, 50);
    assert.equal(full.count, expected.count);
    assert.deepEqual(full.samples.map(String).sort(), expected.samples.map(String).sort());
    assert(full.visits > 220);
    if (full.visits > 500) {
      assert.equal(e.boundedSearch(50, 50, full.visits - 1), undefined);
      assert.equal(e.visits, full.visits);
      assert.deepEqual(e.boundedSearch(50, 50, full.visits), full);
    }
  }
});
