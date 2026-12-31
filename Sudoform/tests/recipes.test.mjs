import test from "node:test";
import assert from "node:assert/strict";
import { blank, groups, validate } from "../dist/model.js";
import { compileElement, bit } from "../dist/rules.js";
import { Engine } from "../dist/engine.js";
import { preset } from "../dist/recipe-presets.js";
import { pairTable, neighbors, edgeKey, toggleEdge } from "../dist/recipe.js";
import { lookupCells } from "../dist/recipe-rules.js";
import { partition } from "../dist/group-rules.js";
import { scene, scl, rulesText } from "../dist/scene.js";
import { impact } from "../dist/impact.js";

function recipe(name, cells = [], changes = {}, extra = {}) {
  const e = preset(name, 4);
  return { ...e, cells, recipe: { ...e.recipe, ...changes }, ...extra };
}
function run(elements, pred) {
  const p = blank(4);
  p.elements = elements;
  const all = new Engine(blank(4)).search(300, 300).samples;
  const expected = all
    .filter(pred)
    .map((a) => a.join(""))
    .sort();
  const engine = new Engine(validate(JSON.parse(JSON.stringify(p))));
  const actual = engine
    .search(300, 300)
    .samples.map((a) => a.join(""))
    .sort();
  assert.deepEqual(actual, expected);
}
function each(d, k, f) {
  if (k === 0) {
    f(d);
    return;
  }
  for (let i = 1; i <= 4; i++) each([...d, i], k - 1, f);
}
const total = (ds) => ds.reduce((a, b) => a + b, 0);
test("marked edges and automatic negatives use the same graph in either direction", () => {
  const r = recipe(
    "dots",
    [],
    { negative: true, formula: "a+b == 5", overrides: [-edgeKey(1, 4)] },
    { marks: [[0, 1]] },
  );
  const t = pairTable(r.recipe, 4);
  assert.deepEqual(t, [0, 4, 2, 0]);
  const same = (a, b) => a + b === 5 && a * b === 6;
  run([r], (ds) =>
    ds.every((d, i) => (i % 4 === 3 || same(d, ds[i + 1]) === (i === 0)) && (i >= 12 || !same(d, ds[i + 4]))),
  );
  toggleEdge(r.marks, [1, 0]);
  assert.equal(r.marks.length, 0);
  assert.equal(compileElement(blank(4), r).length, 24);
  toggleEdge(r.marks, [5, 1]);
  assert.deepEqual(r.marks, [[1, 5]]);
  const data = scene(4, [r]);
  assert.deepEqual(data.overlays[0].center, [1, 1.5]);
});
test("sibling marks only exempt their declared family and respect region scope", () => {
  const q = blank(4);
  const ratio = recipe("dots", [], { negative: true, area: "inside", family: "mixed" }, { marks: [] });
  const diff = recipe(
    "dots",
    [],
    { family: "mixed", formula: "b-a==1" },
    {
      label: "white",
      marks: [
        [0, 1],
        [1, 2],
      ],
    },
  );
  q.elements = [ratio, diff];
  validate(q);
  assert.equal(compileElement(q, ratio).length, 15);
  diff.recipe.family = "else";
  assert.equal(compileElement(q, ratio).length, 16);
  ratio.recipe.area = "across";
  assert.equal(compileElement(q, ratio).length, 8);
});
test("placement counts rebuild custom negatives even if adding a mark frees candidates", () => {
  const q = blank(4);
  const e = recipe("dots", [], { negative: true, formula: "a+b==3", area: "inside" }, { marks: [[0, 1]] });
  q.elements = [e];
  const a = impact(q, e, 2, false);
  assert.equal(a.base, 0);
  assert.deepEqual(a.placements, [{ cells: [6, 7], count: 16, capped: false }]);
  const oracle = new Engine(blank(4)).search(300, 300).samples;
  for (const {
    cells: [a0, a1],
    count,
  } of a.placements) {
    const expected = oracle.filter((ds) =>
      ds.every((v, i) =>
        [i % 4 === 3 ? -1 : i + 1, i >= 12 ? -1 : i + 4].every(
          (j) =>
            j < 0 ||
            q.regions[j] !== q.regions[i] ||
            (v + ds[j] === 3) === ((i === 0 && j === 1) || (i === a0 && j === a1)),
        ),
      ),
    );
    assert.equal(count, expected.length);
  }
  assert.equal(a.tested, 23);
});
test("offsets, knight, distance and reflections clip at grid boundaries", () => {
  const g = (move, x = 2, y = 1) => neighbors(9, 0, { move, x, y });
  assert.deepEqual(g("knight"), [11, 19]);
  assert.deepEqual(g("leap", 4), [13, 37]);
  assert.deepEqual(g("offset", -1, 0), []);
  assert.deepEqual(g("rotate"), [80]);
  assert.equal(g("bishop").length, 8);
  assert.equal(compileElement(blank(), preset("knight", 9)).length, 224);
  const q = blank();
  q.elements = [preset("knight", 9)];
  assert.equal(new Engine(q).search(1).count, 0);
  const taxi = recipe("taxicab");
  run([taxi], (ds) =>
    ds.every((d, i) =>
      ds.every((v, j) => v !== d || Math.abs((i % 4) - (j % 4)) + Math.abs((i >> 2) - (j >> 2)) !== d),
    ),
  );
  assert.deepEqual(scene(9, q.elements), scene(9, []));
});
test("triggered neighborhoods retain the entire disjunction and count clipped matches", () => {
  for (const amount of ["every", "any", "none", "min", "max", "exact"]) {
    const q = recipe("flat", [], { amount });
    run([q], (ds) =>
      ds.every((d, i) => {
        if (d !== 2) return true;
        const k = Number(ds[i - 4] === 1) + Number(ds[i + 4] === 4);
        return { any: k > 0, every: k === 2, none: k === 0, min: k >= 1, max: k <= 1, exact: k === 1 }[
          amount
        ];
      }),
    );
    const move = recipe("touch", [], { amount, trigger: 2 });
    run([move], (ds) =>
      ds.every((d, i) => {
        if (d !== 2) return true;
        const side = ds.filter((_, j) => Math.abs((i % 4) - (j % 4)) + Math.abs((i >> 2) - (j >> 2)) === 1);
        const k = side.filter((v) => Math.abs(d - v) === 1).length;
        return {
          any: k > 0,
          every: k === side.length,
          none: k === 0,
          min: k >= 1,
          max: k <= 1,
          exact: k === 1,
        }[amount];
      }),
    );
  }
  const q = blank(),
    e = preset("flat", 9);
  q.elements = [e];
  q.givens[0] = 5;
  const engine = new Engine(q),
    board = engine.root.slice();
  assert.ok(engine.propagate(board));
  assert.equal(board[9], bit(9));
});
function parts(ds) {
  return Array.from({ length: 1 << (ds.length - 1) }, (_, k) => {
    const runs = [[]];
    ds.forEach((d, i) => {
      if (i && (k >> (i - 1)) & 1) runs.push([]);
      runs.at(-1).push(d);
    });
    return runs;
  });
}
test("inferred splits and candidate support agree with every 4-digit partition", () => {
  for (const [calc, compare, value, f] of [
    ["sum", "gap", 1, total],
    ["sum", "same", 0, total],
    ["sum", "rise", 1, total],
    ["max", "gap", 1, (ds) => Math.max(...ds)],
    ["min", "same", 0, (ds) => Math.min(...ds)],
    ["odd", "target", 1, (ds) => ds.filter((v) => v % 2).length],
    ["even", "gap", 1, (ds) => ds.filter((v) => !(v % 2)).length],
    ["length", "target", 2, (ds) => ds.length],
    ["product", "target", 4, (ds) => ds.reduce((a, b) => a * b, 1)],
    ["sum", "target", 10, total],
  ]) {
    const e = recipe("ten", [0, 1, 2, 3], { calc, compare }, { value });
    const rule = compileElement(blank(4), e)[0],
      valid = [];
    each([], 4, (ds) => {
      const ok = parts(ds).some((groups) => {
        const xs = groups.map(f);
        if (compare === "target") return xs.every((x) => x === value);
        return (
          xs.length > 1 &&
          xs
            .slice(1)
            .every((x, i) => (compare === "gap" ? Math.abs(x - xs[i]) === value : x - xs[i] === value))
        );
      });
      assert.equal(!!partition(ds, e.recipe, value), ok);
      assert.equal(rule.filter(Uint16Array.from(ds, bit)), ok);
      if (ok) valid.push(ds);
    });
    for (let i = 0; i < 60; i++) {
      const b = Uint16Array.from([1, 2, 3, 4], (d) => ((i * 17 * d + d * 7) % 15) + 1);
      const keep = valid.filter((ds) => ds.every((v, j) => b[j] & bit(v)));
      assert.equal(rule.filter(b), !!keep.length);
      if (keep.length)
        assert.deepEqual(
          [...b],
          Array.from({ length: 4 }, (_, j) => keep.reduce((m, ds) => m | bit(ds[j]), 0)),
        );
    }
  }
});
test("dots, windows, groups, line and indexed projections survive exact counting", () => {
  const c = [0, 1, 5, 6, 10];
  const vals = (f) => (ds) => f(c.map((i) => ds[i]));
  run(
    [recipe("steps", c, {}, { value: 1, cuts: [2] })],
    vals((ds) => Math.abs(total(ds.slice(0, 2)) - total(ds.slice(2))) === 1),
  );
  run(
    [recipe("steps", c, { split: "window", span: 2 }, { value: 1 })],
    vals((ds) => ds.slice(2).every((v, i) => Math.abs(v - ds[i]) === 1)),
  );
  run(
    [recipe("run", c, { span: 3 })],
    vals((ds) =>
      [0, 1, 2].every((j) => {
        const xs = ds.slice(j, j + 3);
        return new Set(xs).size === 3 && Math.max(...xs) - Math.min(...xs) === 2;
      }),
    ),
  );
  run(
    [recipe("dots", c, { scope: "line", formula: "b-a<=2" })],
    vals((ds) => ds.slice(1).every((v, i) => Math.abs(v - ds[i]) <= 2)),
  );
  run(
    [recipe("dots", c.slice(0, 3), { scope: "group", formula: "a!=b" })],
    vals((ds) => new Set(ds.slice(0, 3)).size === 3),
  );
  run([recipe("index", [0, 1, 2, 3])], (ds) => [0, 1, 2, 3].every((i) => ds[ds[i] - 1] === i + 1));
  run(
    [recipe("psycho", [0, 5], {}, { value: 5 })],
    (ds) => ds[0] + ds[5] === 5 && ds[[0, 2, 8, 10][ds[0] - 1]] + ds[[5, 7, 13, 15][ds[5] - 1]] === 5,
  );
  run([recipe("product", [0, 5], {}, { value: 4 })], (ds) => ds[0] * ds[5] === 4);
});
test("Psycho Killer reads same-position cells in box d and allows repeated referenced values", () => {
  const p = blank(),
    e = { ...preset("psycho", 9), cells: [8, 17], value: 14 };
  p.elements = [e];
  const targets = lookupCells(p, e.cells, e.recipe);
  assert.equal(targets[0][7], 59);
  assert.equal(targets[1][5], 44);
  const b = new Uint16Array(81).fill(511);
  b[8] = bit(8);
  b[17] = bit(6);
  b[59] = bit(7);
  const rules = compileElement(p, e);
  assert.ok(rules.every((r) => r.filter(b)));
  assert.equal(b[44], bit(7));
  assert.equal(scl(p).cages.find((c) => c.value === "14").sum, 14);
  assert.match(rulesText(p), /Same position/i);
  const alt = blank(4);
  alt.regions = [0, 0, 0, 1, 0, 1, 1, 1, 2, 2, 2, 3, 2, 3, 3, 3];
  assert.deepEqual(
    lookupCells(alt, [4], e.recipe)[0],
    groups(alt)
      .slice(8)
      .map((g) => g[3]),
  );
});
test("project validation rejects malformed definitions and untrusted pair expressions", () => {
  const p = blank(4);
  for (const e of [
    recipe("dots", [], { formula: "window.alert(1)" }, { marks: [] }),
    recipe("dots", [], { formula: "1/0" }, { marks: [] }),
    recipe("dots", [], {}, { marks: [[3, 4]] }),
    recipe(
      "dots",
      [],
      {},
      {
        marks: [
          [1, 5],
          [1, 5],
        ],
      },
    ),
    recipe("flat", [], { tests: [{ x: 0, y: 0, digit: 3 }] }),
    recipe("steps", [0, 1], {}, { cuts: [] }),
    recipe("little", [0, 1]),
    recipe("index", [], { lookup: "row" }),
  ])
    assert.throws(() => validate({ ...p, elements: [e] }));
});

test("arrow-to-edge placement and inspection share the full ordered ray", () => {
  const p = blank(4);
  const e = recipe("ten", [5, 10, 15], { shape: "ray", split: "whole" }, { value: 6 });
  p.elements = [e];
  validate(p);
  assert.throws(() => validate({ ...p, elements: [{ ...e, cells: [5, 10] }] }));
  assert.deepEqual(scene(4, [e]).arrows[0].wayPoints, [
    [1.5, 1.5],
    [2.5, 2.5],
    [3.5, 3.5],
  ]);
  const survey = impact(blank(4), e, 2, false, 5);
  assert.equal(survey.tested, 8);
  for (const a of survey.placements) validate({ ...p, elements: [{ ...e, cells: a.cells }] });
});
test("long inferred paths compare totals larger than the formula encoding limit", () => {
  const e = { ...preset("steps", 9), cells: [0, 1, 2, 3, 4, 5, 6, 7, 8], cuts: [2, 5] };
  const ds = [9, 5, 1, 8, 6, 3, 4, 2, 7];
  const p = blank();
  p.elements = [e];
  validate(p);
  assert.ok(compileElement(p, e).every((r) => r.filter(Uint16Array.from(ds, bit))));
  delete e.cuts;
  e.recipe.split = "infer";
  const witness = partition(ds, e.recipe, 1);
  assert.ok(witness.length > 0);
  const sums = [...witness, ds.length].map((end, j) => total(ds.slice(witness[j - 1] ?? 0, end)));
  assert.ok(sums.slice(1).every((v, i) => Math.abs(v - sums[i]) === 1));
  assert.equal(scene(9, [e]).overlays.length, 0);
});

test("sliding sum comparisons cancel every shared cell before testing the gap", () => {
  for (const compare of ["gap", "rise", "same"]) {
    const e = recipe("steps", [0, 1, 6, 9], { split: "window", compare, span: 3 }, { value: 1 });
    const [rule] = compileElement(blank(4), e);
    assert.deepEqual(rule.cells.slice().sort(), [0, 9]);
    for (let left = 1; left < 16; left++) {
      for (let right = 1; right < 16; right++) {
        const b = new Uint16Array(16).fill(15);
        b[0] = left;
        b[9] = right;
        let a = 0, z = 0;
        for (let i = 1; i <= 4; i++)
          for (let j = 1; j <= 4; j++) {
            if (!(left & bit(i)) || !(right & bit(j))) continue;
            if (compare === "gap" ? Math.abs(i - j) === 1 : j - i === +(compare === "rise")) {
              a |= bit(i);
              z |= bit(j);
            }
          }
        assert.equal(rule.filter(b), !!a);
        if (a) assert.deepEqual([b[0], b[9]], [a, z]);
      }
    }
  }
});

test("adjacent segment sum differences project exact support for uneven runs and both orders", () => {
  const p = blank(4);
  const cells = [0, 6, 9, 11, 13];
  const seqs = [];
  each([], 5, (ds) => seqs.push(ds));
  for (const compare of ["gap", "rise"]) {
    for (const cut of [1, 2, 3, 4]) {
      for (const value of [0, 1, 4, 15, 30]) {
        const e = recipe("steps", cells, { compare }, { value, cuts: [cut] });
        const [rule] = compileElement(p, e);
        const valid = seqs.filter((ds) => {
          const d = total(ds.slice(cut)) - total(ds.slice(0, cut));
          return (compare === "gap" ? Math.abs(d) : d) === value;
        });
        for (let k = 0; k < 25; k++) {
          const board = Uint16Array.from({ length: 16 }, (_, i) => 1 + ((k * (i + 9) + i * i) % 15));
          const support = valid.filter((ds) => ds.every((d, j) => board[cells[j]] & bit(d)));
          assert.equal(rule.filter(board), !!support.length);
          if (support.length)
            for (let j = 0; j < cells.length; j++)
              assert.equal(board[cells[j]], support.reduce((m, ds) => m | bit(ds[j]), 0));
        }
      }
    }
  }
});
