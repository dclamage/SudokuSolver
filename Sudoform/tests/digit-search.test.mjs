import { markedCounts } from "../dist/marked-counts.js";
import { orderedPairs } from "../dist/ordered-pairs.js";
import { selectedDigits } from "../dist/selected-digits.js";
import { signedSum } from "../dist/signed-sum.js";
import { choiceQuotas, classTables, prepareClasses, preparePairClasses } from "../dist/class-table.js";
import { neighborCounts } from "../dist/neighbor-counts.js";
import test from "node:test";
import assert from "node:assert/strict";
import { generateMachine } from "../dist/formula.js";
import { Engine } from "../dist/engine.js";
import { DigitSearch } from "../dist/digit-search.js";
import { ForbiddenTuples } from "../dist/forbidden-tuples.js";
import { threeCellMachines } from "../dist/three-cell-machines.js";
import { blank, range, ruleGroup } from "../dist/model.js";
import { binary, bit, compile, compileElement } from "../dist/rules.js";
import { namedDigits } from "../dist/named-digits.js";
import { shadeArea } from "../dist/shading.js";
import { renban } from "../dist/renban.js";
import { sandwich } from "../dist/sandwich.js";
import { equalTotals, searchSum } from "../dist/sum-support.js";
import { countingCircles } from "../dist/counting-circles.js";
import { complementCounts, countHouses, machineSearch } from "../dist/machine-search.js";

const classic = new Engine(blank(4)).search(300, 300).samples;
const total = (ds) => ds.reduce((a, b) => a + b, 0);
function check(p, valid) {
  const expected = classic.filter(valid);
  assert.ok(expected.length > 0 && expected.length < classic.length);
  const e = new Engine(p);
  const r = e.search(300, 300);
  assert.equal(r.capped, false);
  assert.deepEqual(r.samples.map(String).sort(), expected.map(String).sort());
  assert.equal(e.search(300, 0).count, expected.length);
  assert.equal(
    range(3).reduce((n, i) => n + e.countPart(300, i, 3).count, 0),
    expected.length,
  );
  const tc = e.trueCandidates(3);
  for (let i = 0; i < 16; i++)
    for (let d = 1; d <= 4; d++)
      assert.equal(tc.frequency[i * 16 + d - 1], Math.min(3, expected.filter((a) => a[i] === d).length));
}
let seed = 43;
function random(n) {
  seed = (seed * 16807) % 2147483647;
  return seed % n;
}

test("Renban mask tables match enumeration of viable runs, including the high bit", () => {
  for (const n of [4, 6, 9, 16])
    for (const len of [2, 3, n - 1, n]) {
      const rule = renban(n, range(len), true);
      for (let t = 0; t < 200; t++) {
        const masks = range(len).map(() => 1 + random((1 << n) - 1));
        const a = Uint16Array.from(masks);
        const pool = masks.reduce((s, m) => s | m, 0);
        const windows = range(n - len + 1)
          .map((j) => ((1 << len) - 1) << j)
          .filter((w) => (w & pool) === w && masks.every((m) => m & w));
        const keep = windows.reduce((s, w) => s | w, 0);
        const must = windows.reduce((s, w) => s & w, keep);
        const expected = masks.map((m, i) => {
          const only = m & must & ~masks.reduce((s, v, j) => (i === j ? s : s | v), 0);
          return only & (only - 1) ? 0 : only || m & keep;
        });
        assert.equal(rule.filter(a), expected.every(Boolean));
        if (expected.every(Boolean)) assert.deepEqual([...a], expected);
      }
    }
});

function between(a, x, y) {
  const i = a.indexOf(x),
    j = a.indexOf(y);
  return total(a.slice(Math.min(i, j) + 1, Math.max(i, j)));
}
test("sandwich support agrees with all permutations on narrowing and widening domains", () => {
  const options = [
    { bread: bit(1) | bit(4), target: 2 },
    { bread: bit(2) | bit(3), target: 0 },
  ];
  const rule = sandwich(range(4), options);
  const rows = classic
    .map((a) => a.slice(0, 4))
    .filter((a) => between(a, 1, 4) === 2 || between(a, 2, 3) === 0);
  for (let k = 0; k < 300; k++) {
    const b = Uint16Array.from(range(4), () => 1 + random(15));
    const ok = rows.filter((a) => a.every((v, i) => bit(v) & b[i]));
    assert.equal(rule.filter(b), !!ok.length);
    if (ok.length)
      assert.deepEqual(
        [...b],
        range(4).map((i) => ok.reduce((s, a) => s | bit(a[i]), 0)),
      );
  }
});

test("signed word boundaries and sparse fixed sums retain every supported digit", () => {
  const p = blank(9);
  for (const target of [9, 27, 31, 32, 33, 53, 62, 63, 64, 81]) {
    const cells = range(9);
    const r = equalTotals(p, [cells], target);
    const search = searchSum({ ...r, source: { kind: "little", cells, value: target } });
    for (let t = 0; t < 20; t++) {
      const masks = cells.map(() => bit(1 + random(9)) | bit(1 + random(9)));
      const supported = new Uint16Array(9),
        tuple = [];
      function visit(j, left) {
        if (j === 9) {
          if (!left) tuple.forEach((d, k) => (supported[k] |= bit(d)));
          return;
        }
        for (let d = 1; d <= 9; d++)
          if (masks[j] & bit(d)) {
            tuple[j] = d;
            visit(j + 1, left - d);
          }
      }
      visit(0, target);
      const precise = Uint16Array.from(masks),
        cheap = precise.slice();
      assert.equal(r.filter(precise), !!supported[0]);
      if (supported[0]) {
        assert.deepEqual(precise, supported);
        assert.ok(search.filter(cheap));
        assert.ok(supported.every((m, j) => (m & cheap[j]) === m));
      }
    }
  }
});
test("zipper addends only exclude repeats in an active house", () => {
  const p = blank(4),
    z = { kind: "zipper", cells: [0, 1, 2] };
  for (const rows of [false, true]) {
    p.houses = { rows, columns: false, regions: false };
    const [rule] = compileElement(p, z, true);
    assert.equal(rule.filter(Uint16Array.of(1, 2, 1)), !rows);
  }
});
test("independent custom pairs, short all-different sets and shared sums preserve answers", () => {
  const p = blank(4);
  const cells = [0, 6, 1, 7];
  p.elements = [
    { kind: "unique", cells: [0, 6] },
    { kind: "unique", cells: [1, 7] },
    { kind: "segmentSum", cells, cuts: [2] },
    { kind: "segmentSum", cells: [4, 5, 6, 7], cuts: [2] },
    { kind: "custom", cells: [1, 2], table: [6, 9, 2, 1] },
  ];
  check(
    p,
    (a) =>
      a[0] !== a[6] &&
      a[1] !== a[7] &&
      a[0] + a[6] === a[1] + a[7] &&
      a[4] + a[5] === 5 &&
      [6, 9, 2, 1][a[1] - 1] & bit(a[2]),
  );
});

function machine(cells, count, accept, next, n = 4) {
  const states = range(count).map((i) => ({ name: String(i), start: i === 0, accept: accept(i) }));
  const transitions = [];
  for (const from of range(count))
    for (let d = 1; d <= n; d++) {
      const to = next(from, d);
      if (to < count) transitions.push({ from, to, on: d.toString(17) });
    }
  return { kind: "machine", cells, machine: { states, transitions, examples: [] } };
}
test("machine rewrites respect the actual transition table, including missing arcs and cuts", () => {
  const p = blank(4),
    cells = range(4);
  const adjacent = (x, y) =>
    machine(
      cells,
      3,
      (s) => s === 2,
      (s, d) => (s === 2 ? 2 : d === x || d === y ? s + 1 : s ? 3 : 0),
    );
  const a = adjacent(1, 4),
    b = adjacent(2, 3);
  p.elements = [ruleGroup("any", [a, b])];
  const optimized = () => {
    const rules = compile(p);
    return machineSearch(4, rules).at(-1) !== rules.at(-1);
  };
  assert.ok(optimized());
  check(p, (v) => between(v.slice(0, 4), 1, 4) === 0 || between(v.slice(0, 4), 2, 3) === 0);
  p.elements = [a];
  a.machine.transitions = a.machine.transitions.filter((t) => !(t.from === 1 && t.on === "4"));
  assert.ok(!optimized());
  check(p, (v) => v.indexOf(4) + 1 === v.indexOf(1));
  a.machine.boundary = "restart";
  a.cuts = [2];
  assert.ok(!optimized());
  const parity = machine(
    [0, 1],
    2,
    (s) => s === 0,
    (s, d) => (s + d) % 2,
  );
  p.elements = [parity];
  assert.ok(optimized());
  check(p, (v) => (v[0] + v[1]) % 2 === 0);
  p.houses = { rows: false, columns: false, regions: false };
  assert.ok(!optimized());
});
test("Counting Circles fusion needs a complete set of digit counters", () => {
  const p = blank(4),
    cells = [1, 7, 2, 4, 11];
  p.elements = range(4).map((i) =>
    machine(
      cells,
      i + 2,
      (s) => !s || s === i + 1,
      (s, d) => s + (d === i + 1 ? 1 : 0),
    ),
  );
  const rules = compile(p);
  assert.equal(machineSearch(4, rules).length, rules.length - 3);
  const valid = (a, d) => {
    const count = cells.filter((i) => a[i] === d).length;
    return count === 0 || count === d;
  };
  check(p, (a) => [1, 2, 3, 4].every((d) => valid(a, d)));
  p.elements.pop();
  const partial = compile(p);
  assert.equal(machineSearch(4, partial).length, partial.length);
  check(p, (a) => [1, 2, 3].every((d) => valid(a, d)));
});
test("overlapping Boolean alternatives include unconstrained cells in every surviving branch", () => {
  const p = blank(4);
  const is = (i, d) => ({ kind: "values", cells: [i], numbers: [d] });
  const branch = ruleGroup("all", [is(0, 1), ruleGroup("any", [is(0, 2), is(6, 3)])]);
  p.elements = [ruleGroup("any", [branch, ruleGroup("all", [is(0, 3), is(7, 4)])])];
  check(p, (a) => (a[0] === 1 && a[6] === 3) || (a[0] === 3 && a[7] === 4));
});

test("counting circles lock required occurrences across full houses only", () => {
  const cells = [0, 1, 2, 4, 5, 6, 8, 9, 12, 13];
  const rows = compile(blank(4)).slice(0, 4);
  const r = countingCircles(4, cells, rows);
  // Ten circles need every digit. Each row must use its 4 inside.
  const b = new Uint16Array(16).fill(15);
  assert.ok(r.filter(b));
  for (const i of [3, 7, 10, 11, 14, 15]) assert.equal(b[i] & bit(4), 0);
  // Two rows requiring a circled 1 cannot both be satisfied.
  b[3] &= ~bit(1);
  b[7] &= ~bit(1);
  assert.equal(r.filter(b), false);
  // A missing row does not justify any of those locks.
  const partial = countingCircles(4, cells, rows.slice(0, 3));
  b.fill(15);
  assert.ok(partial.filter(b));
  assert.ok(b.every((m) => m === 15));
});

test("house bounds on counting circles preserve every witnessed digit", () => {
  const houses = compile(blank(4)).filter((r) => r.house);
  let seed = 353;
  const random = () => (seed = (seed * 16807) % 2147483647);
  for (let j = 0; j < 100; j++) {
    const a = classic[random() % classic.length];
    const cells = [];
    for (let d = 1; d <= 4; d++) {
      const places = range(16).filter((i) => a[i] === d);
      for (let k = 0; k < d; k++) cells.push(places.splice(random() % places.length, 1)[0]);
    }
    const r = countingCircles(4, cells, houses);
    for (let round = 0; round < 6; round++) {
      const b = Uint16Array.from(a, (d) => (random() & 15) | bit(d));
      assert.ok(r.filter(b));
      for (let i = 0; i < 16; i++) assert.ok(b[i] & bit(a[i]));
    }
  }
});

test("an OR keeps only shared eliminations across failed, partial and disjoint alternatives", () => {
  const p = blank(4);
  const options = [
    { kind: "killer", cells: [0, 1], value: 4 },
    { kind: "thermo", cells: [0, 4, 8] },
    { kind: "sum", cells: [2, 3, 7], value: 8 },
  ];
  const r = compileElement(p, ruleGroup("any", options))[0];
  const branches = options.map((e) => compileElement(p, e));
  let seed = 214;
  const random = () => (seed = (seed * 16807) % 2147483647);
  for (let round = 0; round < 500; round++) {
    // Longer boards include auxiliary variables that must be left alone.
    const board = Uint16Array.from(range(16 + (round % 3)), () => 1 + (random() % 15));
    const union = new Uint16Array(board.length);
    let valid = false;
    for (const branch of branches) {
      const test = board.slice();
      if (!branch.every((rule) => rule.filter(test))) continue;
      valid = true;
      for (let i = 0; i < board.length; i++) union[i] |= test[i];
    }
    assert.equal(r.filter(board), valid);
    if (valid) assert.deepEqual(board, union);
  }
});

function copies(cells, value, count, exact = false) {
  return machine(
    cells,
    count + 1,
    (s) => s === count,
    (s, d) => (d === value && (exact || s < count) ? s + 1 : s),
  );
}

test("independent digit counters share positions only when all minima fit", () => {
  const p = blank(4);
  const cells = [0, 1, 6, 15];
  p.elements = [copies(cells, 1, 2), copies(cells, 2, 1), copies(cells, 3, 1)];
  const rules = compile(p);
  assert.equal(machineSearch(4, rules).length, rules.length - 2);
  const count = (a, v) => cells.filter((i) => a[i] === v).length;
  check(p, (a) => count(a, 1) === 2 && count(a, 2) === 1 && count(a, 3) === 1);
  p.elements.pop();
  check(p, (a) => count(a, 1) >= 2 && count(a, 2) >= 1);
  p.elements.push(copies(cells, 1, 2, true));
  check(p, (a) => count(a, 1) === 2 && count(a, 2) >= 1);
  p.elements.push(copies(cells, 1, 1, true));
  assert.equal(new Engine(p).search().count, 0);
});

test("counter rewrites preserve arbitrary accepted counts and require true self-loops", () => {
  const p = blank(4);
  const cells = [0, 6, 9, 15];
  const odd = machine(cells, 2, (s) => s === 1, (s, d) => (d === 2 ? 1 - s : s));
  p.elements = [odd];
  const rewritten = () => {
    const rules = compile(p);
    return machineSearch(4, rules).at(-1) !== rules.at(-1);
  };
  assert.ok(rewritten());
  check(p, (a) => cells.filter((i) => a[i] === 2).length % 2 === 1);
  odd.machine.transitions = odd.machine.transitions.filter((t) => t.on !== "4" || t.from !== 0);
  assert.ok(!rewritten());
  p.elements = [copies(cells, 1, 1)];
  p.elements[0].machine.boundary = "restart";
  p.elements[0].cuts = [2];
  assert.ok(!rewritten());
  p.elements = [copies([0, 6, 9, 0], 1, 2)];
  assert.ok(!rewritten());
});

test("counter placements respect only enabled peer groups and preserve all valid supports", () => {
  const p = blank(4);
  for (let k = 0; k < 120; k++) {
    const cells = [];
    while (cells.length < 6) {
      const i = random(16);
      if (!cells.includes(i)) cells.push(i);
    }
    const house = k % 2;
    p.houses = { rows: !!house, columns: !!house, regions: !!house };
    const row = classic[random(classic.length)];
    const witness = house ? row : range(16).map(() => 1 + random(4));
    p.elements = [];
    for (let d = 1; d <= 4; d++) {
      const count = cells.filter((i) => witness[i] === d).length;
      if (count) p.elements.push(copies(cells, d, count, !!random(2)));
    }
    const rules = machineSearch(4, compile(p));
    const b = Uint16Array.from(witness, (v) => bit(v) | random(16));
    for (const r of rules) assert.ok(r.filter(b));
    for (let i = 0; i < b.length; i++) assert.ok(b[i] & bit(witness[i]));
  }
});

function balanceCounters(n, cells) {
  const k = cells.length / 2;
  return range(n).map((i) => ({
    kind: "machine",
    cells,
    machine: generateMachine(
      {
        start: String(k),
        next: `s/20==${2 * k}?-1:s+20+(d!=${i + 1}?0:s/20<${k}?1:-1)`,
        accept: `s==${41 * k}`,
      },
      n,
    ),
  }));
}

test("digit balances can become one matching only for a complete family of counters", () => {
  const p = blank(4);
  const cells = [0, 6, 9, 1, 7, 14];
  const same = (a) => {
    const values = (c) => c.map((i) => a[i]).sort().join();
    return values(cells.slice(0, 3)) === values(cells.slice(3));
  };
  p.elements = balanceCounters(4, cells);
  const rules = compile(p);
  assert.equal(machineSearch(4, rules).length, rules.length - 3);
  check(p, same);
  const all = ruleGroup("all", p.elements);
  assert.equal(compileElement(p, all).length, 1);
  p.elements = [ruleGroup("any", [all, { kind: "values", cells: [6], numbers: [1] }])];
  check(p, (a) => same(a) || a[6] === 1);

  const reject = (elements) => {
    p.elements = elements;
    const original = compile(p);
    assert.equal(machineSearch(4, original).length, original.length);
  };
  const counters = balanceCounters(4, cells);
  reject(counters.slice(1));
  reject([...counters.slice(1), counters[1]]);
  reject(balanceCounters(4, [0, 6, 9, 0, 5, 10]));
  counters[0].machine.transitions.shift();
  reject(counters);
});

test("matching counter support agrees with every pairing, including repeated digits", () => {
  for (const k of [2, 3, 4, 5, 6]) {
    const p = blank(9);
    const [rule] = compileElement(p, ruleGroup("all", balanceCounters(9, range(2 * k))));
    for (let t = 0; t < 80; t++) {
      const b = Uint16Array.from(range(2 * k), () => bit(1 + random(9)) | bit(1 + random(9)));
      const support = new Uint16Array(b.length);
      const pairs = new Uint16Array(k);
      function visit(i, used) {
        if (i === k) {
          for (let j = 0; j < k; j++) {
            const other = pairs[j];
            support[j] |= b[j] & b[other];
            support[other] |= b[j] & b[other];
          }
          return;
        }
        for (let j = 0; j < k; j++) {
          if (used & (1 << j) || !(b[i] & b[k + j])) continue;
          pairs[i] = k + j;
          visit(i + 1, used | (1 << j));
        }
      }
      visit(0, 0);
      assert.equal(rule.filter(b), !!support[0]);
      if (support[0]) assert.deepEqual(b, support);
    }
  }
});

test("all k-way combinations reduce to a threshold without inventing missing choices", () => {
  const p = blank(4);
  const is = (i, d) => ({ kind: "values", cells: [i], numbers: [d] });
  const parts = [
    [is(0, 1), is(6, 2)],
    [is(9, 2), is(10, 4)],
    [is(2, 3), is(3, 4)],
    [is(11, 3), is(15, 1)],
  ];
  const pairs = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
  for (const ids of [pairs, pairs.slice(0, 5), [...pairs.slice(0, 5), pairs[0]], [...pairs, pairs[0]]]) {
    const options = ids.map(([i, j]) => ruleGroup("all", [...parts[i], ...parts[j]].reverse()));
    p.elements = [ruleGroup("any", options)];
    const before = structuredClone(p);
    check(p, (a) => ids.some(([i, j]) => [...parts[i], ...parts[j]].every((e) => a[e.cells[0]] === e.numbers[0])));
    assert.deepEqual(p, before);
  }
});

test("A first digit counting matching neighbors respects each enabled house", () => {
  const cells = range(9);
  const e = machine(cells, 6, (s) => s === 1, (s, d) => {
    if (s === 0) return d + 1;
    if (d !== 4) return s;
    return s > 1 ? s - 1 : 6;
  });
  const p = blank(4);
  p.elements = [e];
  const rule = (p) => {
    const rules = compile(p);
    const optimized = machineSearch(4, rules).at(-1);
    assert.notEqual(optimized, rules.at(-1));
    return optimized;
  };
  const board = new Uint16Array(16).fill(15);
  assert.ok(rule(p).filter(board));
  // The second row contains one 4, the last cell can add one and
  // a center other than 4 contributes one from its own row.
  assert.equal(board[0], bit(2) | bit(3));
  check(p, (g) => g[0] === g.slice(1, 9).filter((v) => v === 4).length);
  p.houses = { rows: false, columns: false, regions: false };
  board.fill(15);
  board[0] = bit(4);
  assert.ok(rule(p).filter(board));
  assert.ok(board.slice(1).every((m) => m === 15));
  board.fill(bit(1), 5);
  assert.ok(rule(p).filter(board));
  assert.ok(board.slice(1, 5).every((m) => m === bit(4)));
});

test("Neighborhood rewrites preserve a digit-dependent predicate and reject order-sensitive transitions", () => {
  const p = blank(4), cells = [0, 1, 5, 6, 8, 13];
  const e = machine(cells, 9, (s) => s >= 5, (s, d) => {
    if (!s) return d;
    const target = (s - 1) % 4 + 1;
    const odd = (s > 4) !== (d === target);
    return target + (odd ? 4 : 0);
  });
  p.elements = [e];
  const optimized = () => {
    const rules = compile(p);
    return machineSearch(4, rules).at(-1) !== rules.at(-1);
  };
  assert.ok(optimized());
  check(p, (g) => cells.slice(1).filter((i) => g[0] === g[i]).length % 2 === 1);
  e.machine.transitions.find((t) => t.from === 5 && t.on === "3").to = 4;
  assert.ok(!optimized());
});

test("Long counts project onto missing cells only with a disjoint full-house cover", () => {
  const p = blank(4);
  for (let length = 10; length <= 16; length++) {
    const cells = range(length).reverse();
    const e = machine(cells, 4, (s) => s === 1, (s, d) =>
      s === 0 ? 1 + ((5 - d) % 3) : 1 + ((s - 1 + d % 2) % 3),
    );
    p.elements = [e];
    const compiled = compile(p);
    const rule = neighborCounts(e, 4, compiled.filter((r) => r.distinct), new Map());
    assert.ok(rule.cells.length < length);
    assert.equal(rule.cells[0], cells[0]);
    assert.ok(rule.cells.slice(1).every((i) => !cells.includes(i)));
    check(p, (g) => cells.slice(1).filter((i) => g[i] % 2).length % 3 === (g[cells[0]] + 1) % 3);
    const free = compile({ ...p, houses: { rows: false, columns: false, regions: false } });
    assert.equal(neighborCounts(e, 4, free.filter((r) => r.distinct), new Map()), undefined);
  }
});

test("A projected count with an already fixed key runs before the first guess", () => {
  // Exactly three 4s occupy the first three rows. The count after
  // the first cell is even only when the first cell itself holds 4.
  const p = blank(4);
  p.elements = [machine(range(12), 3, (s) => s === 1, (s, d) => !s ? 1 : d === 4 ? 3 - s : s)];
  check(p, (g) => g[0] === 4);
  p.givens[0] = 3;
  const engine = new Engine(p);
  assert.equal(engine.propagate(engine.root.slice()), false);
  assert.equal(engine.search(1).count, 0);
  assert.ok(engine.trueCandidates(8).masks.every((v) => v === 0));
});

test("A machine leaving a house can exclude paths that repeat digits before leaving", () => {
  // End in 4 if the first three positions contain two or more 1s, else 2.
  const p = blank(4);
  const e = machine([0, 1, 2, 6], 13, (s) => s === 12, (s, d) => {
    if (s < 9) return s + 3 + Number(s % 3 < 2 && d === 1);
    return d === (s === 11 ? 4 : 2) ? 12 : 13;
  });
  p.elements = [e];
  check(p, (g) => g[6] === 2);
  const last = (rule) => {
    const b = new Uint16Array(16).fill(15);
    assert.ok(rule.filter(b));
    return b[6];
  };
  const both = bit(2) | bit(4);
  assert.equal(last(compile(p).at(-1)), bit(2));
  assert.equal(last(compileElement(p, e)[0]), both);
  assert.equal(last(compile({ ...p, houses: { rows: false, columns: true, regions: true } }).at(-1)), both);
  e.cells = [0, 1, 0, 6];
  assert.equal(last(compile(p).at(-1)), both);
  check(p, (g) => g[6] === (g[0] === 1 ? 4 : 2));
});

test("Repeated conditional digits break ties after a stall without excluding other answers", () => {
  const p = blank(4);
  const condition = (i, d) =>
    ruleGroup("any", [
      { kind: "values", cells: [i], numbers: [1, 2, 3, 4].filter((v) => v !== d) },
      { kind: "values", cells: [i + 4], numbers: [1, 2] },
    ]);
  p.elements = range(4).map((i) => condition(i, 3));
  check(p, (g) => g[g.indexOf(3) + 4] <= 2);
  const board = new Uint16Array(16).fill(15);
  function stalled() {
    const search = new DigitSearch(4, 16, compile(p));
    for (let i = 0; i < 1024; i++) search.failed(i % 16, true);
    search.pick(board);
    return search;
  }
  const search = stalled();
  assert.equal(search.split, bit(3));
  search.reset();
  search.pick(board);
  assert.equal(search.split, 0);
  p.elements.push(...range(4).map((i) => condition(i + 4, 4)));
  assert.equal(stalled().split, 0);
});

test("positions shared across nested branches prioritize a required digit only after a stall", () => {
  const p = blank(4);
  const at = (i, d) => ({ kind: "values", cells: [i], numbers: [d] });
  const cells = [6, 7, 8, 9];
  const clue = (i, last) =>
    ruleGroup(
      "any",
      range(4).map((j) =>
        ruleGroup("all", [
          at(i, j + 1),
          ruleGroup("any", [at(i - (i % 4) + j, 3), at((i % 4) + j * 4, last)]),
        ]),
      ),
    );
  p.elements = cells.map((i) => clue(i, 3));
  check(p, (g) =>
    cells.every((i) => g[i - (i % 4) + g[i] - 1] === 3 || g[(i % 4) + 4 * (g[i] - 1)] === 3),
  );
  const board = new Uint16Array(16).fill(15);
  function stalled() {
    const search = new DigitSearch(4, 16, compile(p));
    search.pick(board);
    assert.equal(search.split, 0);
    for (let i = 0; i < 1024; i++) search.failed(i % 16, true);
    search.pick(board);
    return search.split;
  }
  assert.equal(stalled(), bit(3));
  p.elements = cells.map((i) => clue(i, 2));
  assert.equal(stalled(), 0);
});

test("Short negative machines check every missing position and fully fixed words", () => {
  const tables = new ForbiddenTuples(4);
  const p = blank(4);
  const step = (s, d) => (3 * s + d) % 4;
  for (const len of [3, 4, 5]) {
    const cells = [0, 5, 10, 2, 14].slice(0, len);
    const e = machine(cells, 4, (s) => s !== 0, step);
    const rule = tables.rule(e);
    const normal = compileElement(p, e)[0];
    p.elements = [e];
    check(p, (g) => cells.reduce((s, i) => step(s, g[i]), 0) !== 0);
    for (let code = 0; code < 4 ** len; code++) {
      for (let open = -1; open <= len; open++) {
        const b = new Uint16Array(16);
        cells.forEach((i, j) => (b[i] = 1 << ((code >> (2 * j)) & 3)));
        if (open === len) b[cells[0]] = b[cells[1]] = 3;
        else if (open >= 0) b[cells[open]] = 15;
        const expected = b.slice();
        const ok = normal.filter(expected);
        assert.equal(rule.filter(b), ok);
        if (ok) assert.deepEqual(b, expected);
      }
    }
    assert.equal(tables.rule({ ...e, cuts: [1] }), undefined);
    assert.equal(tables.rule({ ...e, cells: [0, 5, 0] }), undefined);
    assert.equal(tables.rule(machine(cells, 4, (s) => s > 1, step)), undefined);
  }
});

test("complete occurrence lists become houses over their actual digits only", () => {
  const p = blank(16);
  const digits = [2, 5, 10, 16];
  const filters = digits.flatMap((d, j) => {
    const cells = range(4).map((i) => (i + j) % 4);
    const e = machine(cells, 2, (s) => s === 1, (s, v) => v === d ? s + 1 : s, p.n);
    return compileElement(p, e);
  });
  const rules = countHouses(p.n, filters);
  assert.equal(rules.length, 1);
  assert.ok(rules[0].house && rules[0].distinct);
  const domains = new Uint16Array(4).fill(65535);
  const problem = { domains, filters, symbols: p.n, uniformDigits: true };
  const e = new Engine(problem);
  const b = domains.slice();
  assert.ok(e.propagate(b));
  const mask = digits.reduce((m, d) => m | bit(d), 0);
  assert.deepEqual(Array.from(b), Array(4).fill(mask));
  assert.equal(e.search(100).count, 24);
  assert.deepEqual(e.trueCandidates(3).masks, Array(4).fill(mask));
  const partial = filters.slice(0, 3);
  assert.equal(countHouses(p.n, partial), partial);
  assert.equal(new Engine({ ...problem, filters: partial }).search(400).count, 24 * 13);
  const conflict = machine(range(4), 3, (s) => s === 2, (s, d) => d === 5 ? s + 1 : s, p.n);
  assert.equal(new Engine({ ...problem, filters: filters.concat(compileElement(p, conflict)) }).search(1).count, 0);
});

test("three-cell lookups keep exact support for each arrangement of shared houses", () => {
  const p = blank(4);
  const units = compile(p).filter((r) => r.distinct);
  const compileTriple = threeCellMachines(4, units);
  const step = (s, d) => (3 * s + d) % 5;
  const triples = range(64).map((v) => [1 + (v & 3), 1 + ((v >> 2) & 3), 1 + (v >> 4)]);
  for (const cells of [[0, 1, 2], [0, 6, 11], [1, 0, 8], [0, 1, 10], [0, 10, 1], [10, 0, 1]]) {
    const e = machine(cells, 5, (s) => s < 2, step);
    const rule = compileTriple(e);
    const valid = triples.filter(
      (v) => v.reduce(step, 0) < 2 && units.every((u) => {
        const digits = v.filter((_, j) => u.cells.includes(cells[j]));
        return new Set(digits).size === digits.length;
      }),
    );
    const b = new Uint16Array(16);
    for (let code = 0; code < 15 ** 3; code++) {
      cells.forEach((i, j) => (b[i] = 1 + (Math.floor(code / 15 ** j) % 15)));
      const masks = [0, 0, 0];
      for (const v of valid)
        if (v.every((d, j) => bit(d) & b[cells[j]]))
          for (let j = 0; j < 3; j++) masks[j] |= bit(v[j]);
      assert.equal(rule.filter(b), !!masks[0]);
      if (masks[0]) assert.deepEqual(cells.map((i) => b[i]), masks);
    }
    assert.equal(compileTriple({ ...e, cuts: [1] }), undefined);
    assert.equal(compileTriple({ ...e, cells: [0, 1, 0] }), undefined);
  }
});

test("three-cell lookups combine both bytes of wide masks with pair exclusions", () => {
  const cells = [0, 1, 2];
  const step = (s, d) => (5 * s + d) % 7;
  for (const n of [10, 11, 13, 16]) {
    const compileTriple = threeCellMachines(n, [{ cells: [0, 2] }]);
    const rule = compileTriple(machine(cells, 7, (s) => s === 2, step, n));
    const b = new Uint16Array(3);
    for (let trial = 0; trial < 160; trial++) {
      for (const i of cells) b[i] = trial < n ? bit(1 + ((trial + i) % n)) : 1 + random((1 << n) - 1);
      const masks = [0, 0, 0];
      for (let x = 1; x <= n; x++)
        for (let y = 1; y <= n; y++)
          for (let z = 1; z <= n; z++) {
            if (!(bit(x) & b[0]) || !(bit(y) & b[1]) || !(bit(z) & b[2])) continue;
            if (x === z || step(step(step(0, x), y), z) !== 2) continue;
            masks[0] |= bit(x);
            masks[1] |= bit(y);
            masks[2] |= bit(z);
          }
      assert.equal(rule.filter(b), !!masks[0]);
      if (masks[0]) assert.deepEqual(Array.from(b), masks);
    }
  }
});

test("dense wide machine paths partition every answer and reset after capped candidate probes", () => {
  const n = 16;
  const paths = [[0, 1, 2], [2, 1, 3], [1, 3, 0], [0, 3, 2]];
  const step = (s, d) => (2 * s + d) % 5;
  const choices = [1, 8, 9, 13, 16];
  const mask = choices.reduce((m, d) => m | bit(d), 0);
  const filters = paths.flatMap((cells) =>
    compileElement(blank(n), machine(cells, 5, (s) => s <= 2, step, n)),
  );
  const engine = new Engine({ symbols: n, uniformDigits: true, domains: new Uint16Array(4).fill(mask), filters });
  const expected = range(choices.length ** 4)
    .map((code) => range(4).map((i) => choices[Math.floor(code / choices.length ** i) % choices.length]))
    .filter((v) => paths.every((cells) => cells.map((i) => v[i]).reduce(step, 0) <= 2));
  const result = engine.search(1000, 1000);
  assert.ok(expected.length > 5);
  assert.deepEqual(result.samples.map(String).sort(), expected.map(String).sort());
  const tc = engine.trueCandidates(5);
  for (const i of range(4))
    for (const d of choices)
      assert.equal(tc.frequency[i * 16 + d - 1], Math.min(5, expected.filter((v) => v[i] === d).length));
  assert.deepEqual(engine.search(1000, 1000), result);
});

test("three-cell machine options on different paths share only their common eliminations", () => {
  const p = blank(4);
  const step = (s, d) => (s * 2 + d) % 7;
  const options = [[0, 2, 1], [5, 9, 1]].map((cells) => machine(cells, 7, (s) => s === 0, step));
  p.elements = [ruleGroup("any", options)];
  const rules = compile(p);
  assert.notEqual(machineSearch(4, rules).at(-1), rules.at(-1));
  check(p, (g) => options.some((e) => e.cells.map((i) => g[i]).reduce(step, 0) === 0));
  const compileTriple = threeCellMachines(4, []);
  assert.equal(compileTriple(ruleGroup("one", options)), undefined);
  options[1].machine.transitions.push({ from: 0, to: 0, on: "1" });
  assert.equal(compileTriple(p.elements[0]), undefined);
});

test("equivalent digits keep support in their own input domains, even with missing transitions", () => {
  const p = blank(4);
  const cells = [0, 5, 13, 11];
  const step = (s, d) => (s === 2 && d % 3 === 0 ? 5 : (2 * s + d % 3) % 5);
  const e = machine(cells, 5, (s) => s === 1 || s === 4, step);
  const table = classTables(4)(e);
  const accepts = (ds) => {
    let state = 0;
    for (const d of ds) {
      state = step(state, d);
      if (state === 5) return false;
    }
    return state === 1 || state === 4;
  };
  const allowed = range(256)
    .map((v) => range(4).map((j) => 1 + ((v >> (2 * j)) & 3)))
    .filter(accepts);
  assert.ok(table);
  const board = new Uint16Array(16);
  for (let word = 0; word < 15 ** cells.length; word++) {
    let index = word;
    for (const i of cells) {
      board[i] = 1 + (index % 15);
      index = Math.floor(index / 15);
    }
    const keep = [0, 0, 0, 0];
    for (const ds of allowed)
      if (ds.every((d, j) => bit(d) & board[cells[j]]))
        for (let j = 0; j < 4; j++) keep[j] |= bit(ds[j]);
    assert.equal(table.filter(board), !!keep[0]);
    if (keep[0]) for (let j = 0; j < 4; j++) assert.equal(board[cells[j]], keep[j]);
  }
  p.elements = [e];
  check(p, (g) => accepts(cells.map((i) => g[i])));
});

test("packed class tables handle bit 15 and fall back for wider or non-deterministic rules", () => {
  const compile = classTables(4);
  const parity = machine(range(8), 2, (s) => !s, (s, d) => (s + d) % 2);
  const even = compile(parity);
  const b = new Uint16Array(8).fill(10);
  b[7] = 15;
  assert.ok(even.filter(b));
  assert.equal(b[7], 10);
  b[0] = b[7] = 5;
  assert.ok(even.filter(b));
  b[7] = 10;
  assert.equal(even.filter(b), false);
  assert.equal(compile({ ...parity, cells: range(9) }), undefined);
  assert.equal(compile({ ...parity, cells: [0, 1, 0, 2] }), undefined);
  assert.equal(compile({ ...parity, cuts: [2] }), undefined);
  assert.equal(compile(machine(range(6), 3, () => true, (s, d) => (s + d) % 3)), undefined);
  parity.machine.transitions.push({ from: 0, to: 0, on: "1" });
  assert.equal(compile(parity), undefined);
});

test("class splits preserve both sides and full houses require the right number from each class", () => {
  const p = blank(4);
  const paths = [
    [0, 5, 13, 11],
    [1, 4, 12, 10],
    [2, 7, 15, 9],
    [3, 6, 14, 8],
    [1, 11, 7, 0],
  ];
  const step = (s, d) => (2 * s + d) % 3;
  const totals = (g) => paths.map((cells) => cells.map((i) => g[i]).reduce(step, 0)).join();
  p.elements = paths.map((cells) => {
    const goal = cells.map((i) => classic[0][i]).reduce(step, 0);
    return machine(cells, 3, (s) => s === goal, step);
  });
  check(p, (g) => totals(g) === totals(classic[0]));
  const search = new DigitSearch(4, 16, compile(p));
  assert.equal(search.extraDepth, 32);
  const board = new Uint16Array(16).fill(15);
  search.pick(board);
  assert.equal(search.split, 0);
  for (let t = 0; t < 64; t++) search.failed(3, true);
  assert.equal(search.pick(board), 3);
  assert.equal(search.split, bit(1) | bit(4));
  board[3] &= ~bit(1);
  assert.equal(search.pick(board), 3);
  assert.equal(search.split, bit(4));
  search.reset();
  search.pick(board.fill(15));
  assert.equal(search.split, 0);

  const rules = machineSearch(4, compile(p));
  const start = rules.length;
  assert.ok(prepareClasses(4, rules));
  const row = rules.slice(start).find((r) => r.cells.join() === "0,1,2,3");
  for (const [masks, expected] of [
    [[9, 9, 15, 15], [9, 9, 6, 6]],
    [[6, 6, 15, 15], [6, 6, 9, 9]],
    [[9, 9, 9, 15], null],
    [[6, 6, 6, 15], null],
  ]) {
    const b = Uint16Array.from(masks);
    assert.equal(row.filter(b), !!expected);
    if (expected) assert.deepEqual([...b], expected);
  }
  p.elements.push(machine([1, 3, 5, 7], 3, (s) => !s, (s, d) => step(s, d === 4 ? 2 : d)));
  assert.equal(new DigitSearch(4, 16, compile(p)).extraDepth, 0);
  p.elements.pop();
  const last = p.elements.pop();
  assert.equal(new DigitSearch(4, 16, compile(p)).extraDepth, 0);
  p.elements.push(last);
  p.elements.push({ kind: "sum", cells: range(5), value: 13 });
  assert.equal(new DigitSearch(4, 16, compile(p)).extraDepth, 0);
});

test("mixed parity edges split only after multiple answers and reset before reusing the search", () => {
  const p = blank(4);
  p.elements = range(8).map((i) => ({
    kind: "custom",
    cells: [2 * i, 2 * i + 1],
    table: i < 4 ? [10, 5, 10, 5] : [5, 10, 5, 10],
  }));
  const valid = (g) =>
    p.elements.every(({ cells: [x, y] }, i) => ((g[x] ^ g[y]) & 1) === Number(i < 4));
  check(p, valid);
  const answers = classic.filter(valid);
  assert.equal(answers.length, 32);
  const e = new Engine(p);
  for (const cap of [1, 8, 100]) {
    const { masks, frequency } = e.trueCandidates(cap);
    for (let i = 0; i < 16; i++) {
      assert.equal(masks[i], answers.reduce((m, g) => m | bit(g[i]), 0));
      for (let d = 1; d <= 4; d++)
        assert.equal(frequency[i * 16 + d - 1], Math.min(cap, answers.filter((g) => g[i] === d).length));
    }
    assert.equal(e.search(40).count, answers.length);
  }
  const rules = compile(p);
  const original = rules.slice();
  const search = new DigitSearch(4, 16, rules);
  assert.deepEqual(rules, original);
  const board = new Uint16Array(16).fill(15);
  const failures = () => {
    for (let i = 0; i < 64; i++) search.failed(3, true);
    search.pick(board);
    assert.equal(search.split, 0);
  };
  failures();
  search.markMultiple();
  assert.equal(search.pick(board), 3);
  assert.equal(search.split, 5);
  search.reset();
  failures();

  // Same support rows, but a different column for 1 and 3.
  p.elements[0].table = [11, 5, 11, 5];
  assert.equal(preparePairClasses(4, compile(p)), undefined);
  for (const table of [[5, 10, 5, 10], [10, 5, 10, 5]]) {
    for (const edge of p.elements) edge.table = table;
    assert.equal(preparePairClasses(4, compile(p)), undefined);
  }
});

test("directed residue tables share the full-house quota for each residue", () => {
  const p = blank(6);
  const groups = [9, 18, 36];
  p.elements = range(12).map((i) => ({
    kind: "custom",
    cells: [2 * i, 2 * i + 1],
    table: range(6).map((j) => groups[(j + (i % 2)) % 3]),
  }));
  const { plan, quotas } = preparePairClasses(6, compile(p));
  assert.equal(plan.k, 3);
  const row = quotas.find((r) => r.cells.join() === "0,1,2,3,4,5");
  const b = Uint16Array.of(9, 9, 63, 63, 63, 63);
  assert.ok(row.filter(b));
  assert.equal(b[2], 63);
  plan.active = true;
  assert.ok(row.filter(b));
  assert.deepEqual([...b], [9, 9, 54, 54, 54, 54]);
  assert.equal(row.filter(Uint16Array.of(9, 9, 9, 63, 63, 63)), false);
  p.elements.pop();
  assert.equal(preparePairClasses(6, compile(p)), undefined);
});

test("Two-set machine alternatives can share digits only where houses allow it", () => {
  const p = blank(4);
  function compare(cells, target) {
    // Store the position and signed difference modulo 17.
    return machine(cells, 85, (s) => s === 68 + target, (s, d) => {
      const pos = Math.floor(s / 17);
      return (pos + 1) * 17 + ((s + 17 + (pos < 2 ? d : -d)) % 17);
    });
  }
  for (const cells of [[0, 1, 4, 5], [0, 1, 10, 11]]) {
    const group = ruleGroup("any", [compare(cells, 2), compare(cells, 15)]);
    p.elements = [group];
    const matches = (rules) => machineSearch(4, rules).some((r) => r.source === group);
    assert.equal(matches(compile(p)), false);
    assert.equal(matches(compileElement(p, group)), true);
    const [a, b, c, d] = cells;
    check(p, (g) => Math.abs(g[a] + g[b] - g[c] - g[d]) === 2);
    group.group.children[1].cells = [a, c, b, d];
    assert.equal(matches(compile(p)), true);
    group.group.children[1].cells = cells;
    group.group.children[1].machine.transitions.find((t) => t.from === 0 && t.on === "1").to++;
    assert.equal(matches(compile(p)), true);
  }
});

test("Alternative multiplicities determine missing sets only with complete disjoint houses", () => {
  const p = blank(4);
  // The first and last boxes, excluding cells 5 and 10.
  const cells = [0, 1, 4, 11, 14, 15];
  const missing = (digits) =>
    ruleGroup("all", [1, 2, 3, 4].map((d) => {
      const count = digits.includes(d) ? 1 : 2;
      return machine(cells.slice(), count + 1, (s) => s === count, (s, v) => s + Number(v === d));
    }));
  const group = ruleGroup("any", [missing([1, 4]), missing([2, 3])]);
  p.elements = [group];
  const projected = (q) => !complementCounts(4, compile(q)).some((r) => r.source === group);
  assert.ok(projected(p));
  check(p, (g) => g[5] + g[10] === 5);
  assert.equal(projected({ ...p, houses: { rows: true, columns: true, regions: false } }), false);
  const branch = group.group.children[0].group.children;
  branch[1] = branch[0];
  assert.equal(projected(p), false);
});

test("A threshold of disjoint pattern branches may split on a digit without requiring it", () => {
  const p = blank(4);
  const rows = range(4).map((r) => [1, 2, 3, 4].map((d) => classic[0].indexOf(d, r * 4)));
  const parts = rows.map(([a, b, c, d]) => [
    { kind: "segmentSum", cells: [a, b, c], cuts: [2] },
    { kind: "segmentSum", cells: [a, c, d], cuts: [2] },
    { kind: "segmentSum", cells: [a, d, b, c], cuts: [2] },
  ]);
  const votes = (grid) => rows.filter((cells) => cells.every((i, j) => grid[i] === j + 1)).length;
  const direct = ruleGroup("count", parts.map((children) => ruleGroup("all", children)));
  direct.group.operator = "ge";
  direct.group.threshold = 2;
  const expanded = ruleGroup("any", parts.flatMap((set, j) =>
    parts.slice(j + 1).map((other) => ruleGroup("all", [...set, ...other])),
  ));
  for (const e of [direct, expanded]) {
    p.elements = [e];
    const rule = compile(p).at(-1);
    assert.equal(rule.pivots.length, 16);
    const b = new Uint16Array(16).fill(15);
    b[rows[0][0]] = 14;
    assert.ok(rule.filter(b));
    assert.equal(b[rows[1][0]], 15);
    b[rows[1][0]] = 14;
    assert.ok(rule.filter(b));
    for (const row of rows.slice(2)) row.forEach((i, j) => assert.equal(b[i], bit(j + 1)));
    check(p, (a) => votes(a) >= 2);
  }
  direct.group.operator = "eq";
  p.elements = [direct];
  check(p, (a) => votes(a) === 2);

  p.houses = { rows: false, columns: false, regions: false };
  p.elements = [direct.group.children[0]];
  assert.equal(compile(p).length, 3);
});

test("An overlapping vote can constrain a cell even with a spare branch", () => {
  const p = blank(4);
  const e = ruleGroup("count", [
    { kind: "values", cells: [0], numbers: [1] },
    { kind: "values", cells: [0], numbers: [2] },
    { kind: "values", cells: [5], numbers: [3] },
  ]);
  e.group.operator = "ge";
  e.group.threshold = 2;
  p.elements = [e];
  const board = new Uint16Array(16).fill(15);
  assert.ok(compile(p).at(-1).filter(board));
  assert.equal(board[0], 3);
  check(p, (a) => a[0] <= 2 && a[5] === 3);
});

test("Every orientation of an equal-sum square survives and its middle is fixed", () => {
  const p = blank(9);
  const box = [0, 1, 2, 9, 10, 11, 18, 19, 20];
  const lines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6],
  ];
  const links = lines.slice(1).map((indices) => {
    const left = lines[0].filter((i) => !indices.includes(i));
    const right = indices.filter((i) => !lines[0].includes(i));
    return { kind: "segmentSum", cells: [...left, ...right].map((j) => box[j]), cuts: [left.length] };
  });
  p.elements = [ruleGroup("all", links)];
  const rule = compile(p).at(-1);
  assert.deepEqual(rule.pivots, [{ cell: box[4], mask: bit(5) }]);
  const values = [8, 1, 6, 3, 5, 7, 4, 9, 2];
  for (let k = 0; k < 8; k++) {
    const board = new Uint16Array(81).fill(511);
    board[box[0]] = bit(values[0]);
    board[box[1]] = bit(values[1]);
    assert.ok(rule.filter(board));
    assert.deepEqual(box.map((i) => board[i]), values.map(bit));
    const next = k === 3 ? [2, 1, 0, 5, 4, 3, 8, 7, 6] : [6, 3, 0, 7, 4, 1, 8, 5, 2];
    values.splice(0, 9, ...next.map((i) => values[i]));
  }
});

test("Pattern choices retain extra constraints and leave other alternatives possible", () => {
  const p = blank(4);
  const marked = { kind: "values", cells: [5], numbers: [4] };
  const independent = { kind: "values", cells: [1], numbers: [3] };
  const pattern = ruleGroup("all", [
    { kind: "segmentSum", cells: [0, 1, 2], cuts: [2] },
    marked,
    { kind: "segmentSum", cells: [0, 2, 3], cuts: [2] },
    { kind: "segmentSum", cells: [0, 3, 1, 2], cuts: [2] },
  ]);
  p.elements = [ruleGroup("any", [pattern, independent])];
  assert.equal(compile(p).at(-1).pivots.length, 4);
  check(p, (a) => (a.slice(0, 4).join("") === "1234" && a[5] === 4) || a[1] === 3);
  assert.ok(classic.some((a) => a.slice(0, 4).join("") === "1234" && a[5] !== 4));
});

test("exact piece sizes restrict labels only when every option fills the piece", () => {
  const p = blank(11);
  const cells = range(36);
  const label = bit(11),
    other = bit(3);
  const counter = (extra = false) =>
    machine(
      cells,
      extra ? 35 : 3,
      (s) => s === 2 || (extra && s === 34),
      (s, v) => s + (v === 11),
      p.n,
    );
  const option = (a, b) =>
    ruleGroup(
      "all",
      [a, b].map((i) => ({ kind: "values", cells: [i], numbers: [11] })),
    );
  const choice = ruleGroup("any", [option(0, 1), option(1, 2), option(2, 3)]);
  const domains = new Uint16Array(36).fill(other | label);
  const problem = (...es) =>
    new Engine({
      domains,
      filters: es.flatMap((e) => compileElement(p, e)),
      symbols: p.n,
      uniformDigits: true,
    });
  const engine = problem(counter(), choice);
  const b = domains.slice();
  assert(engine.propagate(b));
  assert.deepEqual(Array.from(b.slice(4)), Array(32).fill(other));
  b[0] = label;
  assert(engine.propagate(b));
  assert.deepEqual(Array.from(b.slice(0, 4)), [label, label, other, other]);
  assert.equal(engine.search(9).count, 3);
  const tc = engine.trueCandidates(3);
  for (let j = 0; j < 36; j++) assert.equal(tc.frequency[16 * j + 10], [1, 2, 2, 1][j] ?? 0);
  assert(domains.every((m) => m === (other | label)));

  // A repeated test still fixes only one label. Counts 2 and 34 must
  // also stay separate even though JS shifts would alias them.
  for (const [e, filled] of [
    [problem(counter(), ruleGroup("any", [option(0, 0), option(1, 2)])), [0, 35]],
    [problem(counter(true), choice), range(34)],
    [problem(choice), [0, 1, 35]],
    [problem(counter()), [30, 31]],
  ]) {
    const full = new Uint16Array(36).fill(other);
    for (const i of filled) full[i] = label;
    assert(e.propagate(full));
  }
});

test("one marked digit contributes the shared total only with proved defaults and count", () => {
  const p = blank(10);
  const flags = [0, 1, 2];
  const exactly = (k) =>
    compileElement(
      p,
      machine(
        flags,
        k + 1,
        (s) => s === k,
        (s, v) => s + (v === 2),
        10,
      ),
    )[0];
  const gate = binary(10, (f, v) => f === 2 || v === 3);
  const links = flags.map((i) => gate(i, i + 3));
  const sum = (target) => signedSum([6, 3, 4, 5], [1, -1, -1, -1], target);
  const rules = [exactly(1), ...links, sum(-6)];
  const extended = selectedDigits(10, rules);
  assert.equal(extended.length, rules.length + 1);
  const base = bit(3),
    a = bit(1),
    z = bit(10);
  const domains = Uint16Array.from([3, 3, 3, a | base, base | z, base | a | z, z]);
  const engine = new Engine({ domains, filters: rules, symbols: 10, uniformDigits: true });
  const b = domains.slice();
  assert(extended.at(-1).filter(b));
  assert.equal(b[0], 1);
  assert.equal(b[3], base);
  const expected = [
    [1, 2, 1, 3, 10, 3, 10],
    [1, 1, 2, 3, 3, 10, 10],
  ];
  assert.deepEqual(engine.search(10, 10).samples.map(String).sort(), expected.map(String).sort());
  const tc = engine.trueCandidates(2);
  for (const i of range(7))
    for (let d = 1; d <= 10; d++)
      assert.equal(tc.frequency[16 * i + d - 1], expected.filter((v) => v[i] === d).length);
  for (const partial of [
    [exactly(2), ...links, sum(-6)],
    [exactly(1), ...links, sum(-5)],
    [exactly(1), ...links.slice(1), sum(-6)],
    [exactly(1), gate(0, 4), ...links.slice(1), sum(-6)],
    [exactly(1), binary(10, (f, v) => f === 2 || v === 3 || v === 4)(0, 3), ...links.slice(1), sum(-6)],
  ])
    assert.equal(selectedDigits(10, partial), partial);
});

test("ordered pairs prove the full comparison, including ties, aliases and terminal digits", () => {
  // Three interleaved digit pairs, followed by an optional result symbol.
  const make = (cells, exception = false) =>
    machine(
      cells,
      40,
      (s) => (cells.length === 6 ? s === 37 || s === 38 : s === 39),
      (s, d) => {
        if (s >= 36)
          return s !== 39 && ((s === 37 && d !== 2) || (s === 38 && d === 2) || (s === 36 && d === 3))
            ? 39
            : 40;
        const stage = s - (s % 12),
          k = s % 12;
        if (k < 3) return stage + 3 + 3 * k + d - 1;
        const order = Math.floor((k - 3) / 3),
          a = 1 + (k % 3);
        if (exception && stage === 24 && order === 1 && a === 2 && d === 3) return 40;
        return stage + 12 + (order || (a === d ? 0 : a < d ? 1 : 2));
      },
      3,
    );
  const compare = orderedPairs(3, []);
  for (const cells of [range(6), range(7), [0, 1, 2, 2, 4, 5, 0], [0, 0, 2, 2, 3, 3, 4]]) {
    const spec = make(cells),
      rule = compare(spec);
    assert(rule);
    const all = [];
    for (const code of range(3 ** 7)) {
      const ds = range(7).map((i) => 1 + (Math.floor(code / 3 ** i) % 3));
      const a = 100 * ds[cells[0]] + 10 * ds[cells[2]] + ds[cells[4]];
      const z = 100 * ds[cells[1]] + 10 * ds[cells[3]] + ds[cells[5]];
      const v = ds[cells[6]];
      const ok = cells.length === 6 ? a !== z : a < z ? v !== 2 : a > z ? v === 2 : v === 3;
      const b = Uint16Array.from(ds, bit);
      assert.equal(rule.filter(b), ok);
      if (ok) all.push(b);
    }
    for (let t = 0; t < 45; t++) {
      const b = Uint16Array.from(range(7), () => 1 + random(7));
      const support = new Uint16Array(7);
      for (const word of all) if (word.every((m, i) => m & b[i])) word.forEach((m, i) => (support[i] |= m));
      if (!rule.filter(b)) assert(!support.some(Boolean));
      else for (let k = 0; k < b.length; k++) assert.equal(support[k] & ~b[k], 0);
    }
  }
  const e = make(range(7));
  assert.equal(compare({ ...e, cuts: [2] }), undefined);
  assert.equal(compare(make(range(7), true)), undefined);
  const peer = orderedPairs(3, [{ cells: [2, 3], distinct: true }]);
  assert.deepEqual(peer(e).cells, [0, 1, 2, 3, 6]);
  assert.deepEqual(peer(make(range(6))).cells, []);
});

test("shared digit counters require exactly one marked occurrence per listed digit", () => {
  const n = 16,
    p = blank(n),
    cells = range(6);
  const counter = (value, repeat = 6) =>
    machine(
      cells,
      6,
      (s) => s === 1,
      (s, d) => {
        if (s < 2) return 2 + 2 * s + Number(d === value);
        if (d < 2 || d > 4) return 6;
        if (d !== 3 && s % 2) return s === 3 ? 1 : repeat;
        return Number(s >= 4);
      },
      n,
    );
  const first = counter(1),
    second = counter(16);
  const rules = [first, second].flatMap((e) => compileElement(p, e));
  const [combined, extra] = markedCounts(n, rules);
  assert.equal(extra, undefined);
  assert.equal(combined.markedDigits, bit(1) | bit(16));
  const samples = [];
  const options = range(12).map((i) => [bit([1, 8, 16][i % 3]), bit(1 + Math.floor(i / 3))]);
  for (const a of options)
    for (const b of options)
      for (const c of options) {
        const board = Uint16Array.from([...a, ...b, ...c]);
        const marked = [a, b, c].filter(([, m]) => m === bit(2) || m === bit(4));
        const valid =
          !board.some((m, i) => i % 2 && m === bit(1)) &&
          [1, 16].every((d) => marked.filter(([x]) => x === bit(d)).length === 1);
        assert.equal(combined.filter(board.slice()), valid);
        assert.equal(
          rules.every((r) => r.filter(board.slice())),
          valid,
        );
        if (valid) samples.push(board);
      }
  for (let t = 0; t < 400; t++) {
    const board = Uint16Array.from(cells, (i) =>
      i % 2 ? 1 + random(15) : [1, 8, 16].reduce((mask, d) => mask | (random(2) ? bit(d) : 0), bit(8)),
    );
    const good = samples.filter((sample) => sample.every((v, i) => v & board[i]));
    const ok = combined.filter(board);
    if (good.length) {
      assert.ok(ok);
      assert.ok(good.every((sample) => sample.every((v, i) => v & board[i])));
    }
  }
  const variants = [
    counter(16, 1),
    { ...second, cells: [0, 1, 0, 3, 4, 5] },
    { ...second, cells: [0, 1, 2, 3, 5, 4] },
    { ...second, cuts: [2] },
  ];
  for (const source of variants) {
    const pair = [rules[0], { ...rules[1], source }];
    assert.equal(markedCounts(n, pair), pair);
  }
});

test("a global choice of digit groups splits only the surviving values and counts each house exactly", () => {
  const p = blank(4);
  const mask = bit(1) | bit(4);
  const inside = (d) => Boolean(mask & bit(d));
  const branch = (same) =>
    ruleGroup(
      "all",
      range(4).map((i) => ({
        kind: "custom",
        cells: [i, i + 8],
        table: range(4).map((d) => (inside(d + 1) === same ? mask : 15 ^ mask)),
      })),
    );
  const relation = ruleGroup("any", [branch(true), branch(false)]);
  p.elements = [relation];
  p.givens[0] = 1;
  const engine = new Engine(p);
  const board = engine.root.slice();
  const r = engine.schedule.find((r) => r.pivots?.length);
  assert.deepEqual(r.pivots, [{ cell: 8, mask }]);
  check(p, (a) => a[0] === 1 && new Set(range(4).map((i) => inside(a[i]) === inside(a[i + 8]))).size === 1);
  const digits = new DigitSearch(4, 16, engine.schedule);
  board[8] = bit(1) | bit(2);
  assert.equal(digits.pick(board), 8);
  assert.equal(digits.split, bit(1));
  board[8] = bit(4);
  assert.notEqual(digits.pick(board), 8);
  const domains = Uint16Array.from([15, 15, 15, 15, 1, 1, 1, 1]);
  const original = { cells: range(4), house: true, distinct: true };
  const group = ruleGroup("any", [branch(true), branch(false)]);
  for (const e of group.group.children)
    for (const c of e.group.children) c.cells = c.cells.map((i) => (i < 4 ? i + 4 : i - 8));
  const filters = [original, { source: group }];
  const extra = choiceQuotas(domains, filters).at(-1);
  const partial = Uint16Array.from([mask, mask, 15, 15]);
  assert.ok(extra.filter(partial));
  assert.deepEqual([...partial], [mask, mask, 6, 6]);
  assert.equal(extra.filter(Uint16Array.from([mask, mask, mask, 15])), false);
  domains[0] |= bit(5);
  assert.equal(choiceQuotas(domains, filters), filters);
  domains.fill(15);
  assert.equal(choiceQuotas(domains, filters), filters);
});

test("shading choices preserve joint answers and capped counts when lines have several readings", () => {
  const p = blank(4);
  const cells = [16, 19, 17, 18];
  const shade = shadeArea(2, cells, { connected: 3, noSquare: 3, clues: [] });
  const color = (i, value) => ({ kind: "values", cells: [i], numbers: [value] });
  const lines = range(4).map((j) => [j, j + 4, j + 8, j ^ 1, (j ^ 1) + 4, (j ^ 1) + 12]);
  p.givens[0] = 1;
  for (let j = 0; j < 4; j++) {
    p.elements.push(ruleGroup("any", [
      color(cells[j], 1),
      color(cells[j ^ 1], 2),
      { kind: "sum", cells: lines[j], value: 14 },
    ]));
  }
  // On a 2×2 layer only solid colors and checkerboards are illegal.
  const expected = [];
  for (const grid of classic) {
    if (grid[0] !== 1) continue;
    for (let mask = 1; mask < 15; mask++) {
      if (mask === 6 || mask === 9) continue;
      const answer = grid.slice();
      for (let j = 0; j < 4; j++) answer[cells[j]] = 1 + ((mask >> j) & 1);
      if (cells.every((i, j) =>
        answer[i] === 1 || answer[cells[j ^ 1]] === 2 || total(lines[j].map((k) => grid[k])) === 14,
      )) expected.push(answer);
    }
  }
  assert.ok(expected.length > 8);
  const problem = namedDigits(p, [{ id: "color", length: 4, role: "answer" }], [shade]);
  const e = new Engine(problem);
  const { samples, capped } = e.search(expected.length, expected.length);
  assert.equal(capped, false);
  assert.deepEqual(samples.map(String).sort(), expected.map(String).sort());
  for (const cap of [1, 8]) {
    const tc = e.trueCandidates(cap);
    for (let i = 0; i < 20; i++) {
      for (let d = 1; d <= 4; d++) {
        const count = expected.filter((a) => a[i] === d).length;
        assert.equal(tc.frequency[i * 16 + d - 1], Math.min(cap, count));
        assert.equal(!!(tc.masks[i] & bit(d)), count > 0);
      }
    }
  }
});

test("overlapping placement guards and counted houses stay local to an inclusive OR", () => {
  const p = blank(4);
  const values = (cells, ...numbers) => ({ kind: "values", cells, numbers });
  const domains = new Uint16Array(5).fill(15);
  const answers = range(4 ** 5).map((k) => range(5).map((i) => 1 + ((k >> (2 * i)) & 3)));
  for (const required of [[1], [1, 2], [1, 2, 4]]) {
    const counters = required.map((v) => machine(range(3), 2, (s) => s === 1, (s, d) => d === v ? s + 1 : s));
    for (const equal of [false, true]) {
      const active = ruleGroup("all", [
        ...counters,
        values([3, 4], 1, 2, 3),
        values([3], 3, 4),
        values([4], 1, 3),
        ...(equal ? [{ kind: "segmentSum", cells: [0, 1], cuts: [1] }] : []),
      ]);
      const other = ruleGroup("all", [
        { kind: "sum", cells: range(3), value: 7 },
        values([3], 1, 3),
        values([4], 3, 4),
      ]);
      const filters = compileElement(p, ruleGroup("any", [active, other]));
      const e = new Engine({ uniformDigits: true, domains, filters, symbols: 4 });
      const expected = answers.filter(([a, b, c, x, y]) =>
        (x === 3 && (y === 1 || y === 3) && (!equal || a === b) &&
          required.every((v) => [a, b, c].filter((d) => d === v).length === 1)) ||
        ((x === 1 || x === 3) && y >= 3 && a + b + c === 7));
      const result = e.search(1025, 1025);
      assert.deepEqual(result.samples.map(String).sort(), expected.map(String).sort());
      const tc = e.trueCandidates(5);
      for (const i of range(5))
        for (let d = 1; d <= 4; d++)
          assert.equal(tc.frequency[i * 16 + d - 1], Math.min(5, expected.filter((a) => a[i] === d).length));
      const board = e.root.slice();
      assert(e.propagate(board));
      if (equal && required.length === 3) assert.equal(board[4] & bit(1), 0);
      assert.deepEqual(domains, new Uint16Array(5).fill(15));
    }
  }
});
