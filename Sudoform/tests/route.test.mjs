import test from "node:test";
import assert from "node:assert/strict";
import { blank, range, validate } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { emptyRoute, routeEdges, edgeOffset, routeOffset } from "../dist/route.js";
import { newField } from "../dist/fields.js";

function route(kind, n, marks = [], digits = false) {
  const p = blank(n);
  if (!digits) {
    p.houses = { rows: false, columns: false, regions: false };
    p.regions.fill(0);
  }
  const r = (p.route = emptyRoute(n, kind, digits));
  marks.forEach((j, i) => (r.marks[j] = (kind === "flow" ? i >> 1 : i) + 1));
  return p;
}
function key(p, s) {
  return routeEdges(p.n, p.route)
    .flatMap(([a, b], j) => (s[edgeOffset(p) + j] === 1 ? [a * 100 + b] : []))
    .sort((a, b) => a - b)
    .join(",");
}
const pair = (a, b) => Math.min(a, b) * 100 + Math.max(a, b);
function pathKey(paths) {
  return paths
    .flatMap((xs) => xs.slice(1).map((j, k) => pair(xs[k], j)))
    .sort((a, b) => a - b)
    .join(",");
}
function walk(a, z, closed = false) {
  const answers = [];
  function next(path) {
    const last = path.at(-1);
    for (const j of [last - 4, last - 1, last + 1, last + 4]) {
      if (j < 0 || j >= 16 || Math.abs((j % 4) - (last % 4)) > 1) continue;
      if (j === z) {
        if (!closed || (path.length > 2 && path[1] < last && path.every((i) => i >= a)))
          answers.push([...path, j]);
      } else if (!path.includes(j)) next([...path, j]);
    }
  }
  next([a]);
  return answers;
}
function check(p, keys) {
  const engine = new Engine(validate(p)),
    r = engine.search(100000, 100000);
  assert.equal(r.capped, false);
  assert.deepEqual(r.samples.map((s) => key(p, s)).sort(), keys.slice().sort());
  const tc = engine.trueCandidates(10000);
  for (let i = 0; i < tc.masks.length; i++) {
    const a = r.samples.filter((s) => s[i] === 1).length;
    assert.equal(tc.frequency[i * 16], a);
    assert.equal(tc.frequency[i * 16 + 1], keys.length - a);
  }
  assert.deepEqual(engine.trueCandidates().masks, tc.masks);
}
test("All simple 4×4 loops, covering loops and checkpoint order are orientation independent", () => {
  const p = route("loop", 4);
  const paths = range(16).flatMap((i) => walk(i, i, true));
  const all = paths.filter((path) => path.length === 17);
  assert.equal(all.length, 6);
  check(
    p,
    all.map((path) => pathKey([path])),
  );
  p.route.cover = "some";
  check(
    p,
    paths.map((path) => pathKey([path])),
  );
  const marks = [0, 1, 5, 4];
  marks.forEach((i, k) => (p.route.marks[i] = k + 1));
  const valid = paths.filter(
    (path) =>
      path[0] === 0 &&
      marks.every((i) => path.includes(i)) &&
      ["01540", "04510"].includes(path.filter((i) => marks.includes(i)).join("")),
  );
  check(
    p,
    valid.map((path) => pathKey([path])),
  );
  assert.equal(new Engine(route("loop", 5)).search().count, 0);
  assert.equal(new Engine(route("loop", 6)).search(2000).count, 1072);
});
test("Simple paths include adjacent cells without requiring the edge joining them", () => {
  const p = route("path", 4, [0, 15]);
  const paths = walk(0, 15);
  assert.equal(paths.length, 184);
  check(
    p,
    paths.map((path) => pathKey([path])),
  );
  p.route.marks[15] = 4;
  p.route.marks[4] = 2;
  p.route.marks[5] = 3;
  const filtered = paths.filter((x) => x.includes(4) && x.indexOf(4) < x.indexOf(5));
  check(
    p,
    filtered.map((path) => pathKey([path])),
  );
  p.route.links = [[0, 4]];
  p.route.walls = [[4, 5]];
  check(
    p,
    filtered.filter((x) => x[1] === 4 && x[2] !== 5).map((path) => pathKey([path])),
  );
});
test("Flow requires matching, nonoverlapping pairs and rejects extra cycles", () => {
  const p = route("flow", 4, [0, 3, 12, 15]);
  const answers = [];
  for (const a of walk(0, 3))
    for (const b of walk(12, 15)) {
      if (!a.some((i) => b.includes(i))) answers.push({ key: pathKey([a, b]), size: a.length + b.length });
    }
  check(
    p,
    answers.filter((x) => x.size === 16).map((x) => x.key),
  );
  p.route.cover = "some";
  check(
    p,
    answers.map((x) => x.key),
  );
  p.route.marks[3] = 0;
  assert.throws(() => validate(p), /ends of pair/);
});
test("Crossing diagonals, repeats, cut corners and disconnected loops fail", () => {
  const p = route("flow", 4, [0, 5, 1, 4]);
  p.route.cover = "some";
  p.route.diagonal = true;
  p.route.links = [
    [0, 5],
    [1, 4],
  ];
  assert.equal(new Engine(validate(p)).search().count, 0);
  const q = route("path", 4, [0, 5]);
  q.route.diagonal = true;
  q.route.links = [[0, 5]];
  assert.equal(new Engine(q).search().count, 1);
  q.route.walls = [[4, 5]];
  assert.equal(new Engine(q).search().count, 0);
  q.route.walls = [];
  q.route.blocked = [[4, 5]];
  assert.equal(new Engine(q).search().count, 1);
  q.route.blocked = [[0, 5]];
  assert.throws(() => validate(q), /neighboring/);
  const z = route("loop", 4);
  z.route.links = [0, 2, 8, 10].flatMap((i) => [
    [i, i + 1],
    [i, i + 4],
    [i + 1, i + 5],
    [i + 4, i + 5],
  ]);
  assert.equal(new Engine(validate(z)).search().count, 0);
});
test("Routes can cover the occupied cells of a separate shading layer", () => {
  const p = route("path", 4, [0, 6]);
  p.field = newField(4, "yin");
  p.route.cover = "dark";
  const accepted = new Set(
    new Engine(validate({ ...p, route: undefined })).search(65536, 65536).samples.map((s) => s.join("")),
  );
  const paths = walk(0, 6).filter((x) =>
    accepted.has(
      range(16)
        .map((i) => (x.includes(i) ? 1 : 2))
        .join(""),
    ),
  );
  assert.ok(paths.length);
  check(
    p,
    paths.map((path) => pathKey([path])),
  );
});
test("Prime or consecutive digit constraints filter exactly the joint paths", () => {
  const p = route("path", 4, [0, 15], true);
  p.route.rule = "consecutive";
  const grids = new Engine(blank(4)).search(300, 300).samples;
  const expected = [];
  for (const path of walk(0, 15))
    for (const g of grids) {
      if (path.slice(1).every((j, k) => Math.abs(g[j] - g[path[k]]) === 1))
        expected.push(g.join("") + ":" + pathKey([path]));
    }
  assert.ok(expected.length);
  assert.deepEqual(
    new Engine(validate(p))
      .search(10000, 10000)
      .samples.map((s) => s.slice(0, 16).join("") + ":" + key(p, s))
      .sort(),
    expected.sort(),
  );
});
// Public clue geometry of marty_sears' Rat Run 1 (Logic Masters 000IFI).
test("A 6×6 maze with open diagonals, prime steps and prime region totals", () => {
  const p = route("path", 6, [2, 28], true);
  Object.assign(p.route, {
    diagonal: true,
    rule: "prime",
    primeRegions: true,
    walls: [
      [1, 2],
      [2, 3],
      [4, 10],
      [6, 7],
      [7, 13],
      [8, 14],
      [9, 15],
      [10, 16],
      [13, 14],
      [16, 17],
      [18, 19],
      [21, 22],
      [19, 25],
      [20, 26],
      [22, 28],
      [28, 29],
      [28, 34],
    ],
  });
  const s = new Engine(validate(p)).search(2);
  assert.equal(s.count, 1);
  const g = s.solution.slice(0, 36);
  const path = [2, 8, 9, 10, 11, 17, 23, 22, 16, 15, 20, 19, 13, 12, 18, 24, 25, 32, 27, 28];
  assert.equal(key(p, s.solution), pathKey([path]));
  assert.equal(g.join(""), "142635635214254163361452413526526341");
  const primes = [2, 3, 5, 7, 11, 13, 17, 19];
  for (let j = 1; j < path.length; j++) assert.ok(primes.includes(g[path[j]] + g[path[j - 1]]));
  for (const id of range(6))
    assert.ok(primes.includes(path.reduce((sum, i) => sum + (p.regions[i] === id ? g[i] : 0), 0)));
  assert.equal(s.solution.slice(routeOffset(p), edgeOffset(p)).filter((v) => v === 1).length, path.length);
});

import { checkIntentions } from "../dist/intentions.js";
import { alternatives } from "../dist/layout-analysis.js";
import { analyzeRoute } from "../dist/route-analysis.js";
import { routeComplete, routeEntries } from "../dist/route.js";
import { scl } from "../dist/scene.js";
import { emptyChaos } from "../dist/chaos.js";

test("Private route and step intentions ask different questions at the same cell", () => {
  const p = route("path", 4, [0, 15]);
  const goal = { layer: "route", cells: [0], mask: 1, mode: "every", count: 0 };
  p.intentions = [
    goal,
    { ...goal, layer: "steps", cells: [0, 1] },
    { ...goal, layer: "steps", cells: [0, 4], mask: 2 },
  ];
  const check = checkIntentions(validate(p));
  assert.deepEqual(
    check.tests.map((t) => t.verdict),
    ["forced", "open", "open"],
  );
  assert.equal(check.possible[edgeOffset(p)], 1);
  const limited = analyzeRoute(p, 1, false);
  assert.ok(limited.capped && limited.masks.every((v) => !v));
  const confirmed = analyzeRoute(p, 100, true);
  assert.equal(confirmed.masks[0], 1);
  assert.equal(confirmed.masks[edgeOffset(p)], 3);
  assert.equal(confirmed.frequency[edgeOffset(p) * 16], 92);
  const pad = scl(p, check.possible);
  assert.equal(pad.metadata.solution, undefined);
  assert.equal(pad.lines.length, 0);
  assert.equal(pad.overlays.length, 2);
  assert.match(pad.metadata.rules, /one path/);
  assert.ok(!routeComplete(p, check.possible));
  const drawn = {
    links: routeEdges(4, p.route).filter((_, i) => check.possible[edgeOffset(p) + i] === 1),
    blocked: [],
  };
  const play = { ...p, route: routeEntries(p.route, drawn) };
  assert.ok(routeComplete(play, check.possible));
  assert.equal(new Engine(validate(play)).search().count, 1);
  assert.deepEqual(p.route.links, []);
  p.intentions[1].cells = [0, 5];
  assert.throws(() => validate(p), /intentions/);
});

test("A digit grid with a layout, a path and unknown regions counts the full joint answer", () => {
  const p = route("loop", 4, [], true);
  p.chaos = emptyChaos();
  p.field = newField(4, "stars", true);
  p.givens = Array.from("2134342112434312", Number);
  const layouts = new Engine({ ...p, route: undefined }).search(1000);
  const engine = new Engine(validate(p));
  assert.equal(engine.search(10000).count, 6 * layouts.count);
  const a = alternatives(p);
  assert.equal(a.digits.length, 0);
  assert.ok(a.layout.length && a.regions.length && a.route.length);
  assert.equal(a.first.length, 16 * 4 + 24);
});
