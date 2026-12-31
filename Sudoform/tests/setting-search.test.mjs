import test from "node:test";
import assert from "node:assert/strict";
import { DigitQueue } from "../dist/digit-queue.js";
import { Engine } from "../dist/engine.js";
import { blank, ruleGroup } from "../dist/model.js";
import { binary, bit, compileElement, distinct, size } from "../dist/rules.js";
import { cyclicWitnesses } from "../dist/cyclic.js";
import { SolutionPool } from "../dist/solution-pool.js";

test("a newly required Renban digit locks outside its holders without losing a position", () => {
  const p = blank(4);
  // Removing 4 leaves only 123, so 1 becomes mandatory. Cells 0 and 1
  // can hold it. Cell 3 sees both, and cell 4 sees only one of them.
  const rules = [
    ...compileElement(p, { kind: "renban", cells: [0, 1, 2] }),
    distinct([0, 1, 3], 4),
    distinct([1, 4], 4),
  ];
  const q = new DigitQueue(4, 5, rules);
  const b = Uint16Array.of(7, 7, 6, 15, 15);
  assert.ok(q.propagate(b, 2, bit(4)));
  assert.equal(b[3], 15 & ~bit(1));
  assert.ok(b[4] & bit(1));
  // Widen again after backtracking. Both windows now survive.
  const other = Uint16Array.of(7, 7, 14, 15, 15);
  assert.ok(q.propagate(other, 0, bit(4)));
  assert.ok(other[3] & bit(1));
});

test("pair support includes all exclusions on that edge and respects direction after a failed branch", () => {
  const nc = binary(4, (a, b) => Math.abs(a - b) !== 1);
  const lower = binary(4, (a, b) => a < b);
  const queue = new DigitQueue(4, 5, [nc(0, 1), nc(0, 2), lower(3, 1), distinct([0, 1], 4)]);
  assert.equal(queue.propagate(Uint16Array.of(3, 3, 15, 7, 15), 0, 12), false);
  const b = Uint16Array.of(3, 15, 15, 7, 15);
  assert.ok(queue.propagate(b, 0, 12));
  assert.equal(b[1], 12);
  assert.equal(b[2], 15);
  const c = Uint16Array.of(15, 15, 15, 4, 15);
  assert.ok(queue.propagate(c, 3, 3));
  assert.equal(c[1], 8);
  assert.equal(c[0], 3);
});

const boards = new Engine(blank(4)).search(300, 300).samples;
test("nonconsecutive locks include the two possible homes and their common neighbors", () => {
  const nc = binary(5, (a, b) => Math.abs(a - b) !== 1);
  const queue = new DigitQueue(5, 7, [distinct([0, 1, 2, 3, 4], 5), nc(0, 1), nc(0, 5), nc(5, 1), nc(6, 0)]);
  // The 3 can only go in cell 0 or 1. Cell 5 touches both, but shares
  // no house with them, so 3 itself must remain an option there.
  const b = Uint16Array.of(31, 31, 27, 27, 27, 31, 31);
  assert.ok(queue.propagate(b, 2, bit(3)));
  for (const i of [0, 1, 5]) assert.equal(b[i], bit(1) | bit(3) | bit(5));
  assert.equal(b[6], 31);
  // Backtrack and leave a third home that does not touch cell 5.
  const other = Uint16Array.of(31, 31, 31, 27, 27, 31, 31);
  assert.ok(queue.propagate(other, 3, bit(3)));
  assert.equal(other[5], 31);
});

test("locks merge the outgoing supports of directed edges without reversing the relation", () => {
  const lower = binary(5, (a, b) => a < b);
  const queue = new DigitQueue(5, 6, [distinct([0, 1, 2, 3, 4], 5), lower(0, 5), lower(1, 5)]);
  const b = Uint16Array.of(15, 15, 27, 27, 27, 30);
  assert.ok(queue.propagate(b, 2, bit(3)));
  assert.equal(b[5], bit(4) | bit(5));
});

test("mixed pair restrictions agree with independently filtered completed grids", () => {
  const tests = [
    (a, b) => a !== b && Math.abs(a - b) !== 1,
    (a, b) => a <= b,
    (a, b) => a + b !== 5,
    (a, b) => a !== 2 * b,
  ];
  const p = blank(4);
  const standard = new Engine(p).rules;
  for (const f of tests)
    for (const g of tests)
      for (const h of tests) {
        const rules = [binary(4, f)(0, 6), binary(4, g)(6, 1), binary(4, h)(1, 2)];
        const expected = boards.filter((b) => f(b[0], b[6]) && g(b[6], b[1]) && h(b[1], b[2]));
        const engine = new Engine({ ...p, elements: [{ kind: "nc", cells: [] }] }, [...standard, ...rules]);
        const actual = engine.search(300, 300);
        assert.deepEqual(actual.samples.map(String).sort(), expected.map(String).sort());
      }
});

test("live candidate previews bracket the exact answer throughout open, narrow and contradictory edits", () => {
  for (const given of [0, 1, 2, 3, 4]) {
    const p = blank(4);
    p.elements.push({ kind: "renban", cells: [0, 1] });
    p.givens[2] = given;
    const expected = boards.filter((a) => (!given || a[2] === given) && Math.abs(a[0] - a[1]) === 1);
    if (!given) assert.ok(expected.length > 128);
    const masks = p.givens.map((_, i) => expected.reduce((m, a) => m | bit(a[i]), 0));
    const engine = new Engine(p);
    for (const cap of [1, 2, 8, 32, 200]) {
      let visits = 0,
        checked = 0;
      const result = engine.trueCandidates(cap, 0, {
        checked(r) {
          checked++;
          assert.equal(r.count, 2);
          assert.equal(r.capped, true);
          assert.ok(expected.some((a) => String(a) === String(r.solution)));
        },
        preview(possible, confirmed) {
          visits++;
          for (let i = 0; i < masks.length; i++) {
            assert.equal(confirmed[i] & ~masks[i], 0);
            assert.equal(masks[i] & ~possible[i], 0);
          }
        },
      });
      assert.equal(checked, 1);
      assert.ok(visits > 0);
      assert.deepEqual(result.masks, masks);
      for (let i = 0; i < masks.length; i++)
        for (let d = 1; d <= 4; d++)
          assert.equal(
            result.frequency[i * 16 + d - 1],
            Math.min(cap, expected.filter((a) => a[i] === d).length),
          );
    }
  }
  const p = blank(4);
  p.givens[0] = p.givens[1] = 1;
  let proof;
  const data = new Engine(p).trueCandidates(1, 0, {
    checked(r) {
      proof = r;
    },
    preview() {
      assert.fail("An invalid grid has no witnesses");
    },
  });
  assert.equal(proof.count, 0);
  assert.ok(!data.masks.some(Boolean));
});

test("search-only contradictions settle every candidate with one exhaustive traversal", () => {
  const p = blank(9);
  p.givens = Array.from(
    "150007090030020008009600500005300900010080002600004000300000010040000007007000300",
    Number,
  );
  const engine = new Engine(p);
  assert.ok(engine.propagate(engine.root.slice()));
  const original = engine.search(2);
  assert.equal(original.count, 0);
  assert.ok(original.visits > 1);
  for (const cap of [1, 8]) {
    const r = engine.trueCandidates(cap);
    assert.equal(engine.visits, original.visits);
    assert.ok(!r.masks.some(Boolean) && !r.frequency.some(Boolean));
  }
});

test("witness keys survive board reuse, hash collisions, auxiliary sums and pool saturation", () => {
  for (const capacity of [1024, 4096, 16384]) {
    const pool = new SolutionPool(15, capacity);
    const board = new Uint16Array(16);
    let saved = 0;
    for (let code = 0; code <= 16384; code++) {
      for (let i = 0; i < 15; i++) board[i] = 1 + ((code >> i) & 1);
      const stored = pool.add(board);
      assert.equal(stored, code < capacity);
      if (stored) saved++;
      board[15]++;
      assert.equal(pool.add(board), false);
    }
    assert.equal(saved, capacity);
    let read = 0;
    pool.forEachMatch(new Uint16Array(15).fill(3), (b) => {
      for (let i = 0; i < 15; i++) assert.equal(b[i], 1 + ((read >> i) & 1));
      b.fill(0);
      read++;
    });
    assert.equal(read, capacity);
  }
});

test("packed solutions preserve all sixteen symbols across word boundaries", () => {
  const pool = new SolutionPool(17);
  const row = Uint16Array.from([8, 7, 6, 5, 4, 3, 2, 16, 1, 9, 10, 11, 12, 13, 14, 15, 16], bit);
  assert.ok(pool.add(row));
  const other = row.slice();
  other[16] = bit(1);
  assert.ok(pool.add(other));
  const matches = [];
  pool.forEachMatch(row, (b) => matches.push(b.slice()));
  assert.deepEqual(matches, [row]);
});

test("counts from overlapping probes stay exact for rare digits on large solution sets", () => {
  const p = blank(4);
  p.houses = { rows: true, columns: false, regions: false };
  // With 4 in the first cell the first three rows are fixed. The last
  // row still has 24 orders. With another digit all four rows are free.
  const fixed = { kind: "thermo", cells: [3, 2, 1, 0] };
  p.elements = [
    ruleGroup("any", [
      { kind: "values", cells: [0], numbers: [1, 2, 3] },
      ruleGroup("all", [
        fixed,
        { kind: "thermo", cells: [4, 5, 6, 7] },
        { kind: "thermo", cells: [8, 9, 10, 11] },
      ]),
    ]),
  ];
  const engine = new Engine(p);
  for (const cap of [1, 8, 24, 25, 128, 129]) {
    const { masks, frequency } = engine.trueCandidates(cap);
    assert.ok(masks.every((m) => m === 15));
    for (let i = 0; i < 16; i++)
      for (let d = 1; d <= 4; d++)
        assert.equal(frequency[i * 16 + d - 1], i === 0 && d === 4 ? Math.min(cap, 24) : cap);
  }
});

test("a deferred probe stays open while other cells finish and cannot double-count an answer", () => {
  const p = blank(4);
  p.houses = { rows: false, columns: false, regions: false };
  p.givens.fill(1, 8);
  // Require an exhaustive search for the 4 in the first cell. Exactly
  // four assignments survive when enabled, one per last free digit.
  for (const enabled of [true, false]) {
    let leaves = 0;
    const rule = {
      cells: [0, 1, 2, 3, 4, 5, 6, 7],
      filter(b) {
        if (b[0] !== bit(4)) return true;
        for (let i = 1; i < 8; i++) if (size[b[i]] !== 1) return true;
        leaves++;
        for (let i = 1; i < 7; i++) if (b[i] !== bit(1)) return false;
        return enabled;
      },
    };
    const engine = new Engine(p, [rule]);
    for (const cap of [8, 1, 32]) {
      const expected = enabled ? Math.min(cap, 4) : 0;
      leaves = 0;
      let advanced = false;
      const result = engine.trueCandidates(cap, 0, {
        priority: 0,
        preview(possible, confirmed, frequency, settled) {
          assert.ok(frequency[3] <= expected);
          if (settled?.[0] & bit(4)) assert.equal(frequency[3], expected);
          if (leaves && leaves < 4 ** 7) {
            assert.ok(possible[0] & bit(4));
            if (confirmed[2] === 15 && !(settled?.[0] & bit(4))) advanced = true;
          }
        },
      });
      if (cap > 1) assert.ok(advanced);
      // A failed cap-one search must retry and eventually exhaust the
      // full 4^7 subtree, even when no witness ever enters the preview.
      if (!enabled && cap === 1) assert.ok(leaves > 4 ** 7);
      assert.equal(result.masks[0], enabled ? 15 : 7);
      assert.equal(result.frequency[3], expected);
      assert.ok(result.masks.slice(1, 8).every((m) => m === 15));
      assert.equal(engine.root[0], 15);
    }
    assert.equal(engine.search(4).count, 4);
  }
});

test("jigsaws without drawn clues respect irregular regions during search and counting", () => {
  const p = blank(4);
  p.regions = Array.from("0001011122232333", Number);
  p.givens[0] = 1;
  const latin = new Engine(blank(4, 1)).search(576, 576).samples;
  const valid = latin.filter(
    (a) =>
      a[0] === 1 &&
      [0, 1, 2, 3].every((r) => new Set(a.filter((_, i) => p.regions[i] === r)).size === 4),
  );
  assert.equal(valid.length, 36);
  const engine = new Engine(p);
  assert.deepEqual(engine.search(576, 576).samples.map(String).sort(), valid.map(String).sort());
  for (const cap of [1, 8, 40]) {
    const { frequency } = engine.trueCandidates(cap);
    for (let i = 0; i < 16; i++)
      for (let d = 1; d <= 4; d++)
        assert.equal(frequency[i * 16 + d - 1], Math.min(cap, valid.filter((a) => a[i] === d).length));
  }
});

test("an anonymous filter can distinguish digits even on an otherwise empty grid", () => {
  const p = blank(4);
  const odd = { cells: [0], filter: (b) => !!(b[0] &= bit(1) | bit(3)) };
  const engine = new Engine(p, [...new Engine(p).rules, odd]);
  for (const cap of [1, 8]) assert.equal(engine.trueCandidates(cap).masks[0], bit(1) | bit(3));
});

test("cyclic proposals respect Sudoku and nonconsecutive, and must still pass every extra rule", () => {
  const p = blank();
  p.elements = [{ kind: "nc", cells: [] }];
  const engine = new Engine(p);
  const proposed = [];
  cyclicWitnesses(engine.root, new Uint16Array(81), (b) => {
    assert.ok(b.every((m) => size[m] === 1));
    assert.ok(engine.propagate(b.slice()));
    proposed.push(b.slice());
    return proposed.length === 72;
  });
  assert.equal(proposed.length, 72);
  const result = engine.trueCandidates(8);
  assert.ok(result.masks.every((m) => m === 511));
  assert.ok(result.frequency.every((v, i) => v === (i % 16 < 9 ? 8 : 0)));

  // Leave two cyclic solutions in the domains, then enforce a rule
  // that only rejects boards at completion. Every proposal must fail.
  const impossible = new Engine(p, [
    ...engine.rules,
    { cells: p.givens.map((_, i) => i), filter: (b) => b.some((m) => size[m] > 1) },
  ]);
  impossible.root.set(proposed[0].map((m, i) => m | proposed[1][i]));
  assert.ok(impossible.propagate(impossible.root.slice()));
  const none = impossible.trueCandidates(8, 0, { preview: () => assert.fail("Unverified witness") });
  assert.ok(!none.masks.some(Boolean) && !none.frequency.some(Boolean));
});

test("a selected cell gets its exact counts first without ever overstating a preview", () => {
  const p = blank(4);
  p.houses = { rows: true, columns: false, regions: false };
  p.elements = [
    ruleGroup("any", [
      { kind: "values", cells: [15], numbers: [1, 2, 3] },
      ruleGroup(
        "all",
        [0, 1, 3].map((r) => ({ kind: "thermo", cells: [0, 1, 2, 3].map((i) => 4 * r + i) })),
      ),
    ]),
  ];
  const engine = new Engine(p);
  const expected = engine.trueCandidates(32);
  assert.deepEqual(expected.frequency.slice(240, 244), [32, 32, 32, 24]);
  function finish(priority) {
    let step = 0, settledAt;
    const actual = engine.trueCandidates(32, 0, {
      priority,
      preview(possible, confirmed, frequency, settled) {
        step++;
        for (let i = 0; i < 16; i++)
          for (let d = 1; d <= 4; d++) {
            const slot = 16 * i + d - 1;
            assert.ok(frequency[slot] <= expected.frequency[slot]);
            if (settled[i] & bit(d)) assert.equal(frequency[slot], expected.frequency[slot]);
            if (frequency[slot]) assert.ok(confirmed[i] & bit(d));
          }
        if (settled[15] === possible[15]) settledAt ??= step;
      },
    });
    assert.deepEqual(actual, expected);
    assert.ok(settledAt);
    return settledAt;
  }
  const normal = finish(undefined);
  assert.ok(finish(15) < normal);
  assert.equal(finish(99), normal);
});

test("a failed probe removes dependent candidates from the same preview without changing later queries", () => {
  const p = blank(4, 1);
  p.elements = [
    { kind: "values", cells: [2, 3], numbers: [2, 3, 4] },
    ...[0, 1].map((i) => ({ kind: "custom", cells: [6, i], table: [14, 15, 15, 15] })),
    { kind: "custom", cells: [6, 7], table: [15, 7, 7, 7] },
  ];
  // The first row needs a 1 in cell 0 or 1. Neither allows a 1 in
  // cell 6, which is the only support for a 4 in cell 7.
  const valid = new Engine(blank(4, 1))
    .search(576, 576)
    .samples.filter((a) => a[2] !== 1 && a[3] !== 1 && a[6] !== 1 && a[7] !== 4);
  assert.equal(valid.length, 160);
  const e = new Engine(p);
  const root = e.root.slice();
  for (const cap of [1, 8, 128]) {
    let seen = false;
    const actual = e.trueCandidates(cap, 0, {
      priority: 6,
      preview(possible) {
        if (!(possible[6] & bit(1))) {
          assert.equal(possible[7] & bit(4), 0);
          seen = true;
        }
      },
    });
    assert.ok(seen);
    assert.deepEqual(e.root, root);
    assert.deepEqual(actual, e.trueCandidates(cap));
    for (let i = 0; i < 16; i++)
      for (let d = 1; d <= 4; d++)
        assert.equal(actual.frequency[i * 16 + d - 1], Math.min(cap, valid.filter((a) => a[i] === d).length));
  }
});

test("edge scheduling considers every outgoing table for each source domain", () => {
  const rules = [
    binary(4, (a, b) => a === 4 || b < 3)(0, 1),
    binary(4, (a, b) => b === 1 || a !== 4)(2, 0),
  ];
  const q = new DigitQueue(4, 3, rules);
  for (let m = 1; m < 15; m++) {
    const b = Uint16Array.of(m, 15, 15);
    assert.ok(q.propagate(b, 0, 15 ^ m));
    assert.equal(b[1], m & bit(4) ? 15 : 3);
    assert.equal(b[2], m & bit(1) ? 15 : 7);
  }
});

test("house locks keep both ends of the position mask for the largest digit", () => {
  const full = Array.from({ length: 9 }, (_, i) => i);
  const q = new DigitQueue(9, 10, [distinct(full, 9), distinct([0, 8, 9], 9)]);
  const b = new Uint16Array(10).fill(255);
  b[0] = b[8] = b[9] = 511;
  assert.ok(q.propagate(b, 4, bit(9)));
  assert.equal(b[9], 255);
  b[1] = b[9] = 511;
  assert.ok(q.propagate(b, 4, bit(9)));
  assert.equal(b[9], 511);
});

test("skipping branches whose counts are already saturated preserves rare nonconsecutive candidates", () => {
  const p = blank(9);
  p.elements = [{ kind: "nc", cells: [] }];
  p.givens = Array.from(
    "010000000000000000000000000000009000000000040805000000000000000000000000000000000",
    Number,
  );
  const e = new Engine(p);
  const { samples, capped } = e.search(300, 300);
  assert.equal(capped, false);
  assert.equal(samples.length, 206);
  for (const cap of [2, 8]) {
    let reports = 0;
    const actual = e.trueCandidates(cap, 0, {
      checked(r) {
        reports++;
        assert.equal(r.count, 2);
        assert.equal(r.capped, true);
      },
    });
    assert.equal(reports, 1);
    assert.equal(actual.frequency.filter(Boolean).length, 458);
    for (let i = 0; i < 81; i++)
      for (let d = 1; d <= 9; d++) {
        const count = samples.filter((s) => s[i] === d).length;
        assert.equal(actual.frequency[16 * i + d - 1], Math.min(cap, count));
        assert.equal(!!(actual.masks[i] & bit(d)), count > 0);
      }
  }
  assert.equal(e.search(300, 0).count, 206);
});

test("a symmetric house counts all digit permutations and supplies a live check", () => {
  const p = blank(4);
  const engine = new Engine(p);
  const all = engine.search(300, 300);
  assert.equal(all.count, 288);
  for (const cap of [1, 5, 7, 71, 72, 73, 10000]) {
    const checks = [];
    const answer = engine.trueCandidates(cap, 0, { checked: (check) => checks.push(check) });
    assert.equal(checks.length, 1);
    assert.equal(checks[0].count, 2);
    assert.ok(checks[0].capped);
    assert.ok(all.samples.some((s) => s.every((d, i) => d === checks[0].solution[i])));
    assert.deepEqual(checks[0].samples, [checks[0].solution]);
    for (let i = 0; i < 16; i++) {
      assert.equal(answer.masks[i], 15);
      for (let d = 0; d < 16; d++)
        assert.equal(answer.frequency[i * 16 + d], d < 4 ? Math.min(cap, 72) : 0);
    }
  }
});

test("digit symmetry works without a house and distinguishes exactly two solutions from more", () => {
  // Each pair of adjacent cells differs. An odd cycle is impossible.
  for (const [edges, total] of [
    [[], 8],
    [[[0, 1], [1, 2]], 2],
    [[[0, 1], [1, 2], [2, 0]], 0],
  ]) {
    const e = new Engine({
      symbols: 2,
      domains: Uint16Array.of(3, 3, 3),
      interchangeable: 3,
      filters: edges.map(([a, b]) => binary(2, (x, y) => x !== y)(a, b)),
    });
    for (const cap of [1, 2, 8]) {
      const checks = [];
      const r = e.trueCandidates(cap, 0, { checked: (check) => checks.push(check) });
      assert.equal(checks.length, 1);
      assert.equal(checks[0].count, Math.min(2, total));
      assert.equal(checks[0].capped, total > 2);
      assert.equal(checks[0].solution.length, total ? 3 : 0);
      assert.deepEqual(r.masks, Array(3).fill(total ? 3 : 0));
      assert.ok(r.frequency.every((v, i) => v === (i % 16 < 2 ? Math.min(total / 2, cap) : 0)));
    }
  }
});

test("a symmetric contradiction only needs one fixed house", () => {
  const p = blank(4);
  p.elements = [{ kind: "knight", cells: [] }, { kind: "diag", cells: [] }];
  const e = new Engine(p);
  assert.equal(e.search(2).count, 0);
  for (const cap of [1, 8]) {
    const checks = [];
    const r = e.trueCandidates(cap, 0, { checked: (check) => checks.push(check) });
    assert.equal(checks.length, 1);
    assert.equal(checks[0].count, 0);
    assert.deepEqual(checks[0].samples, []);
    assert.ok(!r.masks.some(Boolean));
    assert.ok(!r.frequency.some(Boolean));
  }
});

test("permuting unused digits respects fixed labels and never exposes a restricted house", () => {
  const q = blank(5, 1);
  q.givens[0] = 2;
  q.givens[12] = 2;
  const p = blank(4);
  p.givens[1] = 3;
  for (const puzzle of [p, q]) {
    const e = new Engine(puzzle);
    const all = e.search(50000, 50000);
    assert.ok(!all.capped && all.count > 2);
    const expected = new Uint32Array(puzzle.givens.length * 16);
    for (const solution of all.samples) solution.forEach((d, i) => expected[i * 16 + d - 1]++);
    for (const cap of [1, 2, 3, 6, 7]) {
      let previews = 0;
      const limit = puzzle.n === 5 ? 6 : 2;
      const answer = e.trueCandidates(cap, 0, {
        priority: puzzle.givens.length - 1,
        checked(check) {
          assert.equal(check.count, 2);
          assert.equal(check.capped, true);
          assert.ok(all.samples.some((s) => s.every((d, i) => d === check.solution[i])));
        },
        preview(possible, confirmed, counts) {
          previews++;
          for (let j = 0; j < expected.length; j++) {
            const d = 1 << (j % 16);
            const i = j >> 4;
            if (expected[j]) assert.ok(possible[i] & d);
            if (confirmed[i] & d) assert.ok(expected[j]);
            assert.ok(counts[j] <= Math.min(expected[j], cap));
          }
        },
        complete() {
          assert.ok(cap > limit, "a symmetry-reduced search cannot supply an exhaustive index");
        },
      });
      assert.ok(previews);
      assert.deepEqual(answer.frequency, Array.from(expected, (n) => Math.min(n, cap)));
    }
  }
});

test("no unrestricted permutations are assumed on a puzzle without a complete house", () => {
  const p = blank(4);
  p.houses = { rows: false, columns: false, regions: false };
  p.givens[0] = 3;
  p.elements = Array.from({ length: 14 }, (_, i) => ({ kind: "palindrome", cells: [i + 1, i + 2] }));
  const engine = new Engine(p);
  const result = engine.trueCandidates(2);
  assert.equal(result.masks[0], bit(3));
  assert.equal(result.masks[8], 15);
  assert.deepEqual(result.frequency.slice(8 * 16, 8 * 16 + 4), [1, 1, 1, 1]);
});
