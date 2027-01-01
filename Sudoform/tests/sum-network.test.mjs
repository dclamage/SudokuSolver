import test from "node:test";
import assert from "node:assert/strict";
import { blank, validate, range, ruleGroup } from "../dist/model.js";
import { equalTotals } from "../dist/sum-support.js";
import { Engine } from "../dist/engine.js";
import { bit } from "../dist/rules.js";

test("shared totals retain exactly the supported values with and without repeats", () => {
  const p = blank(4);
  let seed = 179;
  const next = () => (seed = (seed * 16807) % 2147483647);
  const runs = [
    [0, 1],
    [2, 3, 4],
    [5, 6],
  ];
  for (const distinct of [false, true]) {
    const r = equalTotals(p, runs, undefined, distinct);
    for (let round = 0; round < 120; round++) {
      const masks = Uint16Array.from(range(7), () => 1 + (next() % 15));
      const union = new Uint16Array(7);
      const v = [];
      function walk(i) {
        if (i < 7) {
          for (let d = 1; d <= 4; d++)
            if (masks[i] & bit(d)) {
              v[i] = d;
              walk(i + 1);
            }
        } else {
          if (distinct && runs.some((g) => new Set(g.map((k) => v[k])).size !== g.length)) return;
          if (v[0] + v[1] !== v[2] + v[3] + v[4] || v[0] + v[1] !== v[5] + v[6]) return;
          v.forEach((d, j) => (union[j] |= bit(d)));
        }
      }
      walk(0);
      assert.equal(r.filter(masks), !!union[0]);
      if (union[0]) assert.deepEqual(masks, union);
    }
  }
});

test("connected sum lines can share a cell total through a reversed intermediate run", () => {
  const p = blank(4);
  const all = new Engine(p).search(300, 300).samples;
  p.elements = [
    { kind: "segmentSum", cells: [3, 2, 6], cuts: [1] },
    { kind: "segmentSum", cells: [6, 2, 4, 0], cuts: [2] },
    { kind: "segmentSum", cells: [0, 4, 5], cuts: [2] },
    { kind: "segmentSum", cells: [5, 1, 6, 9], cuts: [1] },
  ];
  const expected = all.filter((v) =>
    v[3] === v[2] + v[6] && v[3] === v[4] + v[0] && v[3] === v[5] && v[3] === v[1] + v[6] + v[9],
  );
  assert.ok(expected.length);
  const e = new Engine(validate(p));
  assert.equal(e.sums, undefined);
  assert.deepEqual(e.search(300, 300).samples.map(String).sort(), expected.map(String).sort());
  const tc = e.trueCandidates(8);
  for (let i = 0; i < 16; i++)
    for (let d = 1; d <= 4; d++)
      assert.equal(tc.frequency[i * 16 + d - 1], Math.min(8, expected.filter((v) => v[i] === d).length));
});


test("overlapping region and manual sum lines preserve public partitions and candidate counts", () => {
  const p = blank(4),
    all = new Engine(p).search(300, 300).samples;
  const a = { kind: "regionSum", cells: [0, 1, 2, 3] };
  const b = { kind: "regionSum", cells: [0, 4, 8, 12] };
  const c = { kind: "segmentSum", cells: [1, 2, 5, 6], cuts: [2] };
  const d = { kind: "regionSum", cells: [5, 4, 8, 9] };
  const ok = (e, v) => v[e.cells[0]] + v[e.cells[1]] === v[e.cells[2]] + v[e.cells[3]];
  for (const es of [
    [a, b],
    [a, c],
    [a, b, d],
    [a, b, c, d],
  ]) {
    p.elements = es;
    const expected = all.filter((v) => es.every((e) => ok(e, v)));
    const engine = new Engine(validate(p));
    const key = (a) => a.join();
    const actual = engine.search(300, 300);
    assert.deepEqual(actual.samples.map(key).sort(), expected.map(key).sort());
    assert.equal(actual.count, expected.length);
    assert.equal(engine.root.length, 16);
    const partitions = engine.partition(16);
    assert.ok(partitions.every((b) => b.length === 16));
    assert.equal(
      partitions.reduce((n, b) => n + engine.search(300, 0, b).count, 0),
      actual.count,
    );
    const total = range(4).map((i) => engine.countPart(300, i, 4));
    assert.equal(
      total.reduce((n, r) => n + r.count, 0),
      actual.count,
    );
    assert.ok(total.every((r) => r.samples.every((v) => v.length === 16)));
    const candidates = engine.trueCandidates(300);
    assert.equal(candidates.masks.length, 16);
    for (let j = 0; j < 16; j++)
      for (let k = 1; k <= 4; k++)
        assert.equal(candidates.frequency[j * 16 + k - 1], expected.filter((v) => v[j] === k).length);
  }
  p.elements = [ruleGroup("any", [a, b]), d];
  assert.equal(
    new Engine(validate(p)).search(300).count,
    all.filter((v) => ok(d, v) && (ok(a, v) || ok(b, v))).length,
  );
});

test("large sums that share a search bucket still have to match exactly", () => {
  const p = blank(9);
  const solution = range(81).map((i) => (((i % 9) + 3 * Math.floor(i / 9) + Math.floor(i / 27)) % 9) + 1);
  p.givens = solution;
  const cells = (region, ds) =>
    ds.map((v) => solution.findIndex((d, i) => d === v && p.regions[i] === region));
  function line(i, j, a, b) {
    return { kind: "regionSum", cells: cells(i, a).concat(cells(j, b)) };
  }
  p.elements = [line(0, 1, [7, 8, 9], [7, 8, 9]), line(2, 3, [6, 8, 9], [6, 8, 9])];
  assert.deepEqual(new Engine(validate(p)).firstAnswer(), solution);
  p.elements[0] = line(0, 1, [7, 8, 9], [6, 8, 9]);
  assert.deepEqual(new Engine(validate(p)).firstAnswer(), []);
  p.houses = { rows: false, columns: false, regions: false };
  p.givens.fill(5);
  assert.equal(new Engine(validate(p)).search(2).count, 1);
});

import { machineRule } from "../dist/machine.js";

test("cage locks and long arrows across shared houses preserve the complete answer set", () => {
  const p = blank(4),
    all = new Engine(p).search(300, 300).samples;
  p.elements = [{ kind: "killer", cells: [0, 1, 5], value: 8 }];
  for (const cells of [
    [0, 1, 5],
    [0, 3, 5, 9],
    [1, 2, 10],
    [0, 1, 5, 12],
    [0, 1, 2, 3],
  ]) {
    for (let total = 5; total <= 10; total++) {
      for (const kind of ["killer", "sum", "arrow", "double"]) {
        p.elements = [{ kind, cells, ...(kind === "killer" || kind === "sum" ? { value: total } : {}) }];
        const expected = all.filter((a) => {
          const values = cells.map((i) => a[i]);
          const sum = values.reduce((x, y) => x + y);
          if (kind === "arrow") return sum === 2 * values[0];
          if (kind === "double") return sum === 2 * (values[0] + values.at(-1));
          return total === sum && (kind !== "killer" || values.length === new Set(values).size);
        });
        const r = new Engine(validate(p)).search(300, 300);
        assert.deepEqual(r.samples.map((a) => a.join()).sort(), expected.map((a) => a.join()).sort());
      }
    }
  }
});
test("cached machine prefixes, signed bit 32 and wide states agree after backtracking across cuts", () => {
  for (const n of [32, 33, 128]) {
    const m = {
      boundary: "symbol",
      examples: [],
      states: range(n).map((i) => ({ name: "q" + i, start: i === 0, accept: i === n - 1 })),
      transitions: [
        { from: 0, on: "odd", to: 1 },
        { from: 0, on: "2", to: 2 },
        { from: 0, on: "1", to: 2 },
        { from: 1, on: "|", to: n - 1 },
        { from: 2, on: "|", to: 3 },
        { from: n - 1, on: "even", to: n - 1 },
        { from: 3, on: "4", to: n - 1 },
      ],
    };
    const r = machineRule(m, 4, [0, 1], [1]);
    for (let a = 1; a <= 15; a++)
      for (let b = 15; b >= 1; b--) {
        const pair = Uint16Array.of(a, b);
        const supported = [0, 0];
        for (let i = 1; i <= 4; i++)
          for (let j = 1; j <= 4; j++) {
            if (a & bit(i) && b & bit(j) && ((i % 2 && j % 2 === 0) || (i <= 2 && j === 4))) {
              supported[0] |= bit(i);
              supported[1] |= bit(j);
            }
          }
        assert.equal(r.filter(pair), !!supported[0]);
        if (supported[0]) assert.deepEqual([...pair], supported);
      }
  }
});

test("large cage locks and overlapping cages agree with a six-by-six oracle", () => {
  const p = blank(6);
  const first = new Engine(p).firstAnswer();
  p.givens = first.map((v, i) => (i % 6 >= 4 || i >= 28 ? v : 0));
  const boards = new Engine(p).search(10000, 10000);
  assert.ok(!boards.capped && boards.count > 1);
  const paths = [
    [0, 1, 2, 3, 4],
    [4, 5],
    [6, 7, 12, 13, 14],
    [8, 9, 10, 11],
    [3, 9, 15, 21, 27],
  ];
  for (const cells of paths) {
    if (new Set(cells.map((i) => first[i])).size !== cells.length) continue;
    p.elements.push({ kind: "killer", cells, value: cells.reduce((v, i) => v + first[i], 0) });
    const good = boards.samples.filter((a) =>
      p.elements.every(
        (e) =>
          e.cells.reduce((v, i) => v + a[i], 0) === e.value &&
          new Set(e.cells.map((i) => a[i])).size === e.cells.length,
      ),
    );
    const got = new Engine(validate(p)).search(10000, 10000);
    assert.deepEqual(got.samples.map((a) => a.join()).sort(), good.map((a) => a.join()).sort());
  }
});
test("repeated cells in a large candidate disjunction share one remaining choice", () => {
  const p = blank(4);
  p.houses = { rows: false, columns: false, regions: false };
  p.elements = [
    ruleGroup(
      "any",
      [0, 0, 1, 2, 3].map((i, k) => ({ kind: "values", cells: [i], numbers: [1 + (k % 4)] })),
    ),
  ];
  const e = new Engine(validate(p)),
    b = e.root.slice();
  b[1] = b[2] = b[3] = 2;
  assert.ok(e.propagate(b));
  assert.equal(b[0], 3);
});

test("a sum across two almost complete houses constrains the omitted cells directly", () => {
  const p = blank(4);
  p.elements = [{ kind: "sum", cells: [0, 4, 8, 3, 7, 11], value: 17 }];
  const e = new Engine(p);
  const b = e.root.slice();
  assert.ok(e.propagate(b));
  assert.deepEqual([b[12], b[15]], [3, 3]);
  p.houses = { rows: true, columns: false, regions: false };
  const rows = new Engine(p);
  const open = rows.root.slice();
  assert.ok(rows.propagate(open));
  assert.deepEqual([open[12], open[15]], [15, 15]);
});

test("sum complements use disjoint complete houses and preserve exact candidate counts", () => {
  const p = blank(4);
  const all = new Engine(p).search(300, 300).samples;
  for (const cells of [
    [0, 4, 8, 1, 5, 9],
    [0, 4, 8, 1, 5, 13],
    [0, 1, 2, 3, 4, 8],
    [0, 1, 2, 3],
    [0, 1, 2, 3, 4, 5, 6, 7],
  ]) {
    for (const value of [9, 10, 11, 12, 15, 17, 19, 20, 21]) {
      p.elements = [{ kind: "sum", cells, value }];
      const valid = all.filter((a) => cells.reduce((s, i) => s + a[i], 0) === value);
      const e = new Engine(p);
      assert.equal(e.search(300, 0).count, valid.length);
      const got = e.trueCandidates(8);
      for (let i = 0; i < 16; i++)
        for (let d = 1; d <= 4; d++)
          assert.equal(got.frequency[i * 16 + d - 1], Math.min(8, valid.filter((a) => a[i] === d).length));
    }
  }
});

test("disjoint unique groups bound long repeated-digit sums without relying on standard houses", () => {
  const p = blank(4);
  p.houses = { rows: false, columns: false, regions: false };
  p.elements = [
    { kind: "unique", cells: [0, 1, 2] },
    { kind: "unique", cells: [3, 4] },
    { kind: "sum", cells: [0, 1, 2, 3, 4, 5], value: 10 },
  ];
  for (const [value, expected] of [
    [9, []],
    [10, [7, 7, 7, 3, 3, 1]],
    [11, [15, 15, 15, 7, 7, 3]],
    [19, [15, 15, 15, 14, 14, 12]],
    [20, [14, 14, 14, 12, 12, 8]],
    [21, []],
  ]) {
    p.elements[2].value = value;
    const e = new Engine(p);
    const b = e.root.slice();
    assert.equal(e.propagate(b), !!expected.length);
    if (expected.length) assert.deepEqual(Array.from(b.slice(0, 6)), expected);
  }
});

test("intersections with ordinary houses never double-count an overlapping distinct group", () => {
  const all = new Engine(blank(4)).search(300, 300).samples;
  const p = blank(4);
  const groups = [[0, 1, 10], [5, 8], [2, 10, 11], [11, 15]];
  const allowed = all.filter((a) => groups.every((g) => new Set(g.map((i) => a[i])).size === g.length));
  assert.equal(allowed.length, 24);
  for (const cells of [[0, 1, 10, 5, 8, 15], [5, 8, 2, 10, 11], [0, 5, 10, 8, 11, 15]]) {
    for (let value = cells.length; value <= 4 * cells.length; value++) {
      p.elements = [
        ...groups.map((g) => ({ kind: "unique", cells: g })),
        { kind: "sum", cells, value },
      ];
      const valid = allowed.filter((a) => cells.reduce((s, i) => s + a[i], 0) === value);
      const got = new Engine(p).search(300, 300);
      assert.deepEqual(got.samples.map(String).sort(), valid.map(String).sort());
    }
  }
});

test("ambiguous cages can share a digit set only when every branch requires the same distinct cells", () => {
  const all = new Engine(blank(4)).search(300, 300).samples;
  const killer = (cells, value) => ({ kind: "killer", cells, value });
  const first = killer([0, 1, 10], 6);
  for (const second of [
    killer([10, 0, 1], 9),
    killer([0, 1, 10], 6),
    killer([0, 1, 11], 7),
    { kind: "sum", cells: [0, 1, 10], value: 7 },
  ]) {
    for (const join of ["any", "one"]) {
      const p = blank(4);
      p.elements = [ruleGroup(join, [first, second])];
      const valid = all.filter((a) => {
        const matches = [first, second].filter((clue) => {
          const digits = clue.cells.map((i) => a[i]);
          return digits.reduce((s, d) => s + d, 0) === clue.value &&
            (clue.kind === "sum" || new Set(digits).size === digits.length);
        });
        return join === "one" ? matches.length === 1 : matches.length > 0;
      });
      const e = new Engine(p);
      assert.deepEqual(e.search(300, 300).samples.map(String).sort(), valid.map(String).sort());
      const got = e.trueCandidates(8);
      for (let i = 0; i < 16; i++)
        for (let d = 1; d <= 4; d++)
          assert.equal(got.frequency[i * 16 + d - 1], Math.min(8, valid.filter((a) => a[i] === d).length));
    }
  }
});

test("an impossible sum rejects its whole option and only enabled houses restrict outside cells", () => {
  const p = blank(4);
  p.houses = { rows: true, columns: false, regions: false };
  const option = (value, marker) =>
    ruleGroup("all", [
      { kind: "sum", cells: [0, 1, 4, 5], value },
      { kind: "sum", cells: [9], value: marker },
    ]);
  p.elements = [ruleGroup("any", [option(5, 3), option(6, 1)])];
  for (const rows of [false, true]) {
    p.houses.rows = rows;
    const e = new Engine(p);
    const b = e.root.slice();
    assert.ok(e.propagate(b));
    assert.equal(b[9], rows ? bit(1) : bit(1) | bit(3));
    for (const i of [2, 3, 6, 7]) assert.equal(b[i], rows ? bit(3) | bit(4) : 15);
  }
});

test("linked sum options preserve every solution and count a grid matching two options once", () => {
  const p = blank(4);
  const all = new Engine(p).search(300, 300).samples;
  const total = (a, cells) => cells.reduce((s, i) => s + a[i], 0);
  const option = (a, ...groups) =>
    ruleGroup("all", groups.map((cells) => ({ kind: "sum", cells, value: total(a, cells) })));
  for (let i = 0; i < 40; i++) {
    const options = [
      option(all[i], [0, 1, 6, 7], [2, 3]),
      option(all[i * 5], [1, 4, 5, 9, 14], [4, 8, 12, 15]),
      option(all[i], [0, 2, 8, 10, 12, 13], [15]),
    ];
    p.elements = [ruleGroup("any", options)];
    const valid = all.filter((a) =>
      options.some((e) => e.group.children.every((s) => total(a, s.cells) === s.value)),
    );
    const e = new Engine(p);
    assert.deepEqual(e.search(300, 300).samples.map(String).sort(), valid.map(String).sort());
    const got = e.trueCandidates(8);
    for (let j = 0; j < 16; j++)
      for (let d = 1; d <= 4; d++)
        assert.equal(got.frequency[j * 16 + d - 1], Math.min(8, valid.filter((a) => a[j] === d).length));
  }
});

test("a long sum one away from its limit also constrains digits outside the clue", () => {
  const p = blank(4);
  p.houses = { rows: true, columns: false, regions: false };
  p.elements = [{ kind: "sum", cells: [0, 1, 4, 5, 6, 8], value: 11 }];
  for (const [value, outside] of [[11, [14, 14, 12]], [19, [7, 7, 3]]]) {
    p.elements[0].value = value;
    const engine = new Engine(p);
    const b = engine.root.slice();
    assert.ok(engine.propagate(b));
    assert.deepEqual([b[2], b[3], b[7]], outside);
  }
  p.houses.rows = false;
  const engine = new Engine(p);
  const b = engine.root.slice();
  assert.ok(engine.propagate(b));
  assert.deepEqual([b[2], b[3], b[7]], [15, 15, 15]);
});

test("long sum bounds keep every valid solution across changing candidates and house partitions", () => {
  let seed = 4281;
  const next = () => (seed = (seed * 16807) % 2147483647);
  for (const regions of [true, false]) {
    const p = blank(4);
    p.houses = { rows: true, columns: true, regions };
    const all = new Engine(p).search(600, 600).samples;
    assert.equal(all.length, regions ? 288 : 576);
    for (let j = 0; j < 48; j++) {
      const cells = range(16);
      for (let t = 15; t > 0; t--) {
        const i = next() % (t + 1);
        [cells[t], cells[i]] = [cells[i], cells[t]];
      }
      cells.length = 5 + (next() % 10);
      const sum = (a) => cells.reduce((s, i) => s + a[i], 0);
      const value = sum(all[next() % all.length]) + (next() % 3) - 1;
      const valid = all.filter((a) => sum(a) === value);
      p.elements = [{ kind: "sum", cells, value }];
      const engine = new Engine(p);
      const answer = engine.search(600, 600);
      assert.deepEqual(answer.samples.map(String).sort(), valid.map(String).sort());
      for (let trial = 0; trial < 4 && valid.length; trial++) {
        const witness = valid[next() % valid.length];
        const b = Uint16Array.from(witness, (v) => bit(v) | (next() & 15));
        assert.ok(engine.propagate(b));
        for (let i = 0; i < b.length; i++) assert.ok(b[i] & bit(witness[i]));
      }
    }
  }
});

test("only a complete set of required sums can restrict every cage in the alternatives", () => {
  const p = blank(4);
  const all = new Engine(p).search(300, 300).samples;
  for (const cages of [
    [[0, 1], [4, 5], [8, 9]],
    [[0, 1], [0, 2], [2, 3]],
    [[0, 6], [1, 10], [2, 15]],
  ]) {
    for (const totals of [[3, 4, 5], [3, 4], [4, 4, 5], [4, 5, 6], [3, 5, 7]]) {
      p.elements = totals.map((value, j) => {
        const choices = cages.map((cells) => ({ kind: "sum", value, cells: cells.slice() }));
        return ruleGroup("any", j % 2 ? choices.reverse() : choices);
      });
      const valid = all.filter((a) => totals.every((s) => cages.some(([i, j]) => a[i] + a[j] === s)));
      const e = new Engine(p);
      assert.deepEqual(e.search(300, 300).samples.map(String).sort(), valid.map(String).sort());
      const got = e.trueCandidates(8);
      for (let i = 0; i < 16; i++)
        for (let d = 1; d <= 4; d++)
          assert.equal(got.frequency[i * 16 + d - 1], Math.min(8, valid.filter((a) => a[i] === d).length));
    }
  }
});

test("a digit selecting a cage total can use a separate unconditional no-repeat clue", () => {
  const p = blank(4);
  const all = new Engine(p).search(300, 300).samples;
  const cells = [1, 6, 11];
  const unique = { kind: "unique", cells: [11, 1, 6] };
  const pick = (numbers, value) =>
    ruleGroup("all", [
      { kind: "values", cells: [0], numbers },
      { kind: "sum", cells, value },
    ]);
  const choice = ruleGroup("any", [pick([1], 5), pick([2, 3, 4], 8)]);
  const conditional = ruleGroup("any", [unique, { kind: "values", cells: [0], numbers: [1] }]);
  for (const guard of [unique, conditional, undefined]) {
    p.elements = guard ? [choice, guard] : [choice];
    const engine = new Engine(validate(p));
    const valid = all.filter((v) => {
      const values = cells.map((i) => v[i]);
      if (guard && (guard === unique || v[0] !== 1) && new Set(values).size !== cells.length) return false;
      return values.reduce((a, b) => a + b) === (v[0] === 1 ? 5 : 8);
    });
    assert.ok(valid.length);
    assert.equal(valid.some((v) => v[0] === 1), guard !== unique);
    const board = engine.root.slice();
    assert.ok(engine.propagate(board));
    assert.equal(!!(board[0] & bit(1)), guard !== unique);
    assert.deepEqual(engine.search(300, 300).samples.map(String).sort(), valid.map(String).sort());
  }
});

test("shared segment totals preserve solutions, partitions and counts on overlapping paths", () => {
  const p = blank(4);
  const samples = new Engine(p).search(300, 300).samples;
  const groups = [[0, 1], [5, 9], [12, 13, 14], [10, 11], [8, 9], [5, 6], [3]];
  let seed = 79;
  const next = (n) => (seed = (seed * 16807) % 2147483647) % n;
  const sum = (row, g) => g.reduce((a, i) => a + row[i], 0);
  for (let trial = 0; trial < 100; trial++) {
    const witness = samples[next(samples.length)];
    const tests = [];
    const start = next(groups.length);
    p.elements = [];
    for (let k = 0; k < 4; k++) {
      let a = groups[(start + k) % groups.length];
      let b = groups[(start + k + 1) % groups.length];
      if (a.some((i) => b.includes(i))) continue;
      if (sum(witness, a) > sum(witness, b)) [a, b] = [b, a];
      const v = sum(witness, b) - sum(witness, a) + +(trial % 4 === 0);
      const absolute = next(2) === 0;
      tests.push((row) => {
        const diff = sum(row, b) - sum(row, a);
        return (absolute ? Math.abs(diff) : diff) === v;
      });
      p.elements.push({
        kind: "recipe", label: "Compare totals", value: v, cells: [...a.toReversed(), ...b], cuts: [a.length],
        recipe: {
          type: "groups", shape: "line", split: "dots", calc: "sum", span: 2,
          distinct: false, compare: absolute ? "gap" : "rise",
        },
      });
    }
    const valid = samples.filter((v) => tests.every((test) => test(v)));
    const engine = new Engine(validate(p));
    assert.deepEqual(engine.search(300, 300).samples.map(String).sort(), valid.map(String).sort());
    const parts = engine.partition(8);
    assert.ok(parts.every((b) => b.length === 16));
    assert.equal(parts.reduce((n, b) => n + engine.search(300, 0, b).count, 0), valid.length);
    const answer = engine.trueCandidates(8);
    for (let i = 0; i < 16; i++)
      for (let d = 1; d <= 4; d++)
        assert.equal(answer.frequency[i * 16 + d - 1], Math.min(8, valid.filter((v) => v[i] === d).length));
  }
});
