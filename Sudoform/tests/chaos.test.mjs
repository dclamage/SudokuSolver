import test from "node:test";
import assert from "node:assert/strict";
import { blank, range, validate, enabled } from "../dist/model.js";
import { scl } from "../dist/scene.js";
import { alternatives } from "../dist/layout-analysis.js";
import { emptyChaos, setRegionEdge, boundariesComplete, withBoundaries } from "../dist/chaos.js";
import { Engine } from "../dist/engine.js";
import { gdc } from "../dist/sample.js";
import { matching } from "../dist/matching.js";
import { analyzeRegions, regionRule } from "../dist/region-analysis.js";
import { normalizeRegions } from "../dist/region-plan.js";
import { checkIntentions } from "../dist/intentions.js";
import { newField } from "../dist/fields.js";
import { bit } from "../dist/rules.js";
function grid(n = 4) {
  const p = blank(n);
  p.chaos = emptyChaos();
  return p;
}
const query = {
  anchor: 0,
  include: [],
  exclude: [],
  pockets: true,
  cap: 10000,
  level: "tiling",
  prove: false,
};
function connected(cells, n) {
  const seen = new Set([cells[0]]);
  for (const i of seen)
    for (const j of cells) {
      if (Math.abs((i % n) - (j % n)) + Math.abs(Math.floor(i / n) - Math.floor(j / n)) === 1) seen.add(j);
    }
  return seen.size === cells.length;
}

const cells = range(16);
function partitions() {
  const result = [];
  function tile(left, labels, k) {
    if (!left.length) {
      result.push(labels);
      return;
    }
    const a = left[0];
    for (const b of left)
      if (b > a)
        for (const c of left)
          if (c > b)
            for (const d of left)
              if (d > c) {
                const area = [a, b, c, d];
                if (connected(area, 4))
                  tile(
                    left.filter((i) => !area.includes(i)),
                    labels.map((v, i) => (area.includes(i) ? k : v)),
                    k + 1,
                  );
              }
  }
  tile(cells, Array(16).fill(0), 0);
  return result;
}
function permutations(arr) {
  return arr.length
    ? arr.flatMap((i) => permutations(arr.filter((j) => i !== j)).map((p) => [i, ...p]))
    : [[]];
}
const rows = permutations([1, 2, 3, 4]);
function latin() {
  const result = [];
  function add(g) {
    if (g.length === 16) {
      result.push(g);
      return;
    }
    for (const r of rows) if (g.every((d, j) => d !== r[j % 4])) add([...g, ...r]);
  }
  add([]);
  return result;
}
const layouts = partitions(),
  squares = latin();
function allPairs() {
  const pairs = [];
  for (const l of layouts) {
    const areas = range(4).map((r) => cells.filter((i) => l[i] === r));
    for (const s of squares)
      if (areas.every((a) => new Set(a.map((i) => s[i])).size === 4)) pairs.push({ l, s });
  }
  return pairs;
}
const expected = allPairs();
const key = ({ s, l }) => s.join("") + normalizeRegions(l).join("");
function compare(p, solutions) {
  const engine = new Engine(validate(p));
  const s = engine.search(20000, 20000);
  assert.equal(s.capped, false);
  assert.deepEqual(
    s.samples.map((a) => key({ s: a.slice(0, 16), l: a.slice(16) })).sort(),
    solutions.map(key).sort(),
  );
}
test("Full house matching retains exactly the supported values of all 4×4 domain combinations", () => {
  const rule = matching(range(4));
  for (let m = 0; m < 65536; m++) {
    const b = Uint16Array.from(range(4), (i) => (m >> (i * 4)) & 15);
    const possible = rows.filter((r) => r.every((d, i) => b[i] & bit(d)));
    assert.equal(rule.filter(b), possible.length > 0);
    if (possible.length)
      for (let j = 0; j < 4; j++)
        assert.equal(
          b[j],
          possible.reduce((mask, r) => mask | bit(r[j]), 0),
        );
  }
});
test("Chaos partitions are unlabeled and jointly counted with digits", () => {
  assert.equal(squares.length, 576);
  assert.equal(expected.length, 13872);
  const p = grid();
  compare(p, expected);
  assert.equal(analyzeRegions(p, query).count, layouts.length);
  assert.equal(analyzeRegions(p, { ...query, level: "joint" }).capped, true);
  setRegionEdge(p.chaos, [1, 0], "join");
  setRegionEdge(p.chaos, [0, 4], "border");
  p.givens[1] = 2;
  const sub = expected.filter(({ s, l }) => s[1] === 2 && l[0] === l[1] && l[0] !== l[4]);
  compare(p, sub);
  const tc = new Engine(p).trueCandidates(10000);
  for (const i of cells)
    for (let d = 1; d <= 4; d++) {
      assert.equal(tc.frequency[16 * i + d - 1], sub.filter(({ s }) => s[i] === d).length);
    }
  const limited = analyzeRegions(p, { ...query, level: "joint", cap: 1 });
  assert.ok(limited.capped && limited.edges.every((e) => !e.state));
  for (const level of ["joint", "tiling"]) {
    const arr =
      level === "joint" ? sub.map((q) => q.l) : layouts.filter((l) => l[0] === l[1] && l[0] !== l[4]);
    const proof = analyzeRegions(p, { ...query, level, cap: 1, prove: true });
    const support = (a, b) => arr.reduce((m, l) => m | (l[a] === l[b] ? 1 : 2), 0);
    assert.deepEqual(
      proof.states,
      cells.map((j) => support(0, j)),
    );
    for (const { pair, state } of proof.edges) assert.equal(state, support(...pair));
  }
});
test("Rangsk’s local example isolates the effect of disconnected leftovers", () => {
  const p = grid(9);
  const q = {
    ...query,
    level: "local",
    anchor: 11,
    include: [2, 11, 19, 20],
    exclude: [0, 1, 3, 10, 12, 21],
    pockets: false,
  };
  assert.equal(analyzeRegions(p, q).count, 230);
  q.exclude.push(30);
  assert.equal(analyzeRegions(p, q).count, 150);
  q.pockets = true;
  assert.equal(analyzeRegions(p, q).count, 52);
  q.include.push(18);
  assert.equal(analyzeRegions(p, q).count, 0);
  assert.match(analyzeRegions(p, q).reason, /cannot divide/);
});
test("gdc is chaos solves from public clues with a unique connected partition", () => {
  const p = validate(gdc()),
    e = new Engine(p);
  const s = e.search();
  assert.equal(s.count, 1);
  assert.equal(s.capped, false);
  const values = s.solution.slice(0, 81),
    labels = s.solution.slice(81);
  assert.equal(
    values.join(""),
    "329146758814397526731285469475612893963754281658923174582469317246871935197538642",
  );
  assert.deepEqual(e.trueCandidates(1).masks, values.map(bit));
  assert.equal(new Set(labels).size, 9);
  for (const id of new Set(labels)) {
    const area = range(81).filter((i) => labels[i] === id);
    assert.equal(area.length, 9);
    assert.ok(connected(area, 9));
    assert.equal(new Set(area.map((i) => values[i])).size, 9);
  }
  for (const { kind, cells: c, value } of p.elements) {
    const vals = c.map((i) => values[i]),
      ids = c.map((i) => labels[i]);
    if (kind === "dot") {
      assert.equal(ids[0] === ids[1], value === 1);
      assert.ok(
        value === 1 ? Math.abs(vals[0] - vals[1]) === 1 : Math.max(...vals) === 2 * Math.min(...vals),
      );
    } else if (kind === "zipper") {
      const mid = c.length >> 1,
        a = c[mid];
      assert.equal(ids.filter((r) => r === ids[mid]).length, 1);
      for (let k = 0; k < mid; k++) assert.equal(vals[k] + vals.at(-k - 1), vals[mid]);
      assert.equal(
        vals[mid],
        range(81).filter(
          (i) =>
            labels[i] === labels[a] &&
            Math.abs((i % 9) - (a % 9)) <= 1 &&
            Math.abs(Math.floor(i / 9) - Math.floor(a / 9)) <= 1,
        ).length,
      );
    } else {
      assert.equal(kind, "entropy");
      assert.equal(new Set(vals.map((d) => Math.floor((d - 1) / 3))).size, 3);
      assert.equal(new Set(ids).size, 3);
    }
  }
});
test("Unknown regions drive region sum lines and star quotas", () => {
  const p = grid();
  p.elements = [{ kind: "regionSum", cells: [0, 1, 2, 3] }];
  compare(
    p,
    expected.filter(({ s, l }) => {
      const sums = [s[0]];
      for (let i = 1; i < 4; i++)
        if (l[i] === l[i - 1]) sums[sums.length - 1] += s[i];
        else sums.push(s[i]);
      return new Set(sums).size === 1;
    }),
  );
  p.elements = [];
  p.field = newField(4, "stars", true);
  p.field.regions = true;
  const stars = [
    [1, 7, 8, 14],
    [2, 4, 11, 13],
  ];
  const valid = expected.flatMap(({ l, s }) =>
    stars
      .filter((t) => new Set(t.map((i) => l[i])).size === 4)
      .map((t) => ({ l, s: [...s, ...cells.map((i) => (t.includes(i) ? 1 : 2))] })),
  );
  const result = new Engine(validate(p)).search(30000, 30000);
  assert.equal(result.count, valid.length);
  assert.deepEqual(
    result.samples.map((a) => key({ s: a.slice(0, 32), l: a.slice(32) })).sort(),
    valid.map(key).sort(),
  );
});
test("Region intentions stay private and contradictory trials do not contaminate subsequent searches", () => {
  const p = grid();
  setRegionEdge(p.chaos, [1, 0], "join");
  const goal = { layer: "region", anchor: 0, cells: [1], mask: 1, mode: "every", count: 1 };
  p.intentions = [
    goal,
    { ...goal, mask: 2 },
    { ...goal, cells: [4] },
    { ...goal, cells: [4, 5, 6, 7], mode: "exactly", count: 1 },
  ];
  const e = new Engine(validate(p));
  assert.equal(new Engine(p, [...e.rules, regionRule(p, { a: 0, b: 1, same: false })]).search().count, 0);
  assert.ok(e.firstAnswer().length);
  const report = checkIntentions(p);
  assert.equal(report.possible.length, 0);
  assert.deepEqual(
    report.tests.map((t) => t.verdict),
    ["forced", "impossible", "open", "open"],
  );
  assert.deepEqual(enabled(p), { rows: true, columns: true, regions: false });
  p.chaos.borders = [[0, 1]];
  assert.throws(() => validate(p), /join or border/);
  p.chaos.borders = [[3, 4]];
  assert.throws(() => validate(p), /join or border/);
});

test("Region alternatives are independent of digits and SudokuPad carries only public geometry", () => {
  const p = grid();
  p.givens = squares[0];
  p.intentions = [{ layer: "region", anchor: 0, cells: [4], mask: 1, mode: "some", count: 0 }];
  const a = alternatives(validate(p));
  assert.equal(a.digits.length, 0);
  assert.equal(a.regions.length, 32);
  assert.notDeepEqual(normalizeRegions(a.regions.slice(16)), normalizeRegions(a.first.slice(16)));
  const empty = scl(p, a.first);
  assert.deepEqual(empty.regions, []);
  assert.equal(empty.lines.length, 0);
  assert.equal(empty.metadata.solution, p.givens.join(""));
  assert.match(empty.metadata.rules, /orthogonally connected regions/);
  assert.doesNotMatch(JSON.stringify(empty), /intentions|anchor/);
  const marks = { borders: [], joins: [] };
  for (let i = 0; i < 12; i++) marks.borders.push([i, i + 4]);
  const fixed = { ...p, chaos: withBoundaries(p, marks) };
  assert.equal(p.chaos.borders.length, 0);
  const solution = new Engine(fixed).firstAnswer();
  assert.ok(boundariesComplete(fixed, solution));
  assert.ok(!boundariesComplete(p, solution));
  assert.equal(alternatives(fixed).regions.length, 0);
  assert.equal(scl(fixed, solution).lines.length, 12);
  for (const i of cells) if (i % 4 !== 3) marks.joins.push([i, i + 1]);
  marks.borders = [];
  assert.ok(boundariesComplete({ ...p, chaos: withBoundaries(p, marks) }, solution));
  const rowsOnly = grid();
  rowsOnly.chaos = withBoundaries(rowsOnly, marks);
  const alternativesByDigit = alternatives(rowsOnly);
  assert.equal(alternativesByDigit.regions.length, 0);
  assert.equal(alternativesByDigit.digits.length, 32);
});
