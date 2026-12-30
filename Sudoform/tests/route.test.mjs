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

function directed(path, doors = [], portals = []) {
  return (
    !doors.some(([a, b]) => path.some((i, k) => i === b && path[k + 1] === a)) &&
    portals.every(
      ([a, b]) =>
        (!path.includes(a) && !path.includes(b)) ||
        (path.includes(a) && path.includes(b) && Math.abs(path.indexOf(a) - path.indexOf(b)) === 1),
    )
  );
}

test("One-way gates and teleport pairs agree with independent self-avoiding paths and their marginals", () => {
  const p = route("path", 4, [0, 15]),
    r = p.route;
  for (const doors of [
    [[0, 1]],
    [
      [1, 0],
      [4, 8],
      [15, 11],
    ],
    [
      [7, 6],
      [9, 10],
      [12, 8],
    ],
  ]) {
    r.doors = doors;
    check(
      p,
      walk(0, 15)
        .filter((path) => directed(path, doors))
        .map((path) => pathKey([path])),
    );
  }
  r.portals = [
    [1, 13],
    [2, 8],
  ];
  const paths = [];
  function visit(path) {
    const i = path.at(-1);
    if (i === 15) {
      if (directed(path, r.doors, r.portals)) paths.push(pathKey([path]));
      return;
    }
    for (const j of range(16)) {
      if (path.includes(j)) continue;
      const adjacent = Math.abs((i % 4) - (j % 4)) + Math.abs((i >> 2) - (j >> 2)) === 1;
      if (adjacent || r.portals.some((pair) => pair.includes(i) && pair.includes(j))) visit([...path, j]);
    }
  }
  visit([0]);
  assert.ok(paths.length > 5);
  check(p, paths);
  r.portals = [[1, 2]];
  check(
    p,
    walk(0, 15)
      .filter((path) => directed(path, r.doors, r.portals))
      .map((path) => pathKey([path])),
  );
});
test("Loop orientation follows the doors and the order of three checkpoints without overcounting", () => {
  const p = route("loop", 4, [0, 1, 5]);
  p.route.cover = "some";
  const paths = walk(0, 0, true)
    .filter((path) => path.includes(1) && path.includes(5))
    .map((path) => (path.indexOf(1) < path.indexOf(5) ? path : path.reverse()));
  for (const doors of [
    [[0, 1]],
    [[1, 0]],
    [
      [0, 1],
      [5, 6],
      [10, 9],
    ],
  ]) {
    p.route.doors = doors;
    check(
      p,
      paths.filter((path) => directed(path, doors)).map((path) => pathKey([path])),
    );
  }
});
test("Flexible destinations choose a bijection, support opposite parity and constrain unused doors", () => {
  const p = route("flow", 4, [0, 15, 1, 14]);
  const r = p.route;
  r.flexible = true;
  r.cover = "some";
  r.doors = [
    [0, 1],
    [12, 8],
    [15, 11],
    [5, 9],
  ];
  const paths = [];
  for (const dest of [1, 14]) {
    for (const a of walk(0, dest).filter((x) => directed(x, r.doors)))
      for (const b of walk(15, 15 - dest).filter((x) => directed(x, r.doors))) {
        if (a.every((i) => !b.includes(i))) paths.push([a, b]);
      }
  }
  assert.deepEqual(new Set(paths.map(([a]) => a.at(-1))), new Set([1, 14]));
  check(p, paths.map(pathKey));
  const q = blank(4);
  q.route = { ...r, digits: true, smallerDoors: true, splitParity: true, rule: "parity" };
  const all = new Engine(blank(4)).search(300, 300).samples;
  const oracle = () => {
    const answers = [];
    for (const s of all) {
      if (q.route.smallerDoors && r.doors.some(([a, b]) => s[a] <= s[b])) continue;
      if (q.route.splitParity && s[0] % 2 === s[15] % 2) continue;
      if (
        q.route.matchPortals &&
        (q.route.portals.some(([i, j]) => s[i] !== s[j]) ||
          new Set(q.route.portals.map(([i]) => s[i])).size !== q.route.portals.length)
      )
        continue;
      for (const pair of paths)
        if (
          pair.every(
            (path) =>
              directed(path, r.doors, q.route.portals) &&
              (q.route.rule !== "parity" || path.every((i) => s[i] % 2 === s[path[0]] % 2)),
          )
        )
          answers.push(s.join("") + "-" + pathKey(pair));
    }
    const result = new Engine(validate(q)).search(100000, 100000);
    assert.equal(result.capped, false);
    assert.deepEqual(
      result.samples.map((s) => s.slice(0, 16).join("") + "-" + key(q, s)).sort(),
      answers.sort(),
    );
    return result.count;
  };
  oracle();
  q.route.smallerDoors = false;
  assert.ok(oracle() > 0);
  q.route.splitParity = false;
  q.route.rule = "free";
  q.route.smallerDoors = true;
  assert.ok(oracle() > 0);
  q.route.smallerDoors = false;
  q.route.matchPortals = true;
  q.route.portals = [
    [1, 2],
    [4, 5],
  ];
  assert.equal(oracle(), 0);
});
test("Off-route teleports, wall spots and green grapes are independent public clues", () => {
  const p = route("path", 4, [0, 1], true),
    r = p.route;
  r.links = [[0, 1]];
  r.portals = [
    [2, 4],
    [3, 5],
  ];
  r.matchPortals = true;
  const samples = new Engine(blank(4)).search(300, 300).samples.filter((s) => s[2] === s[4] && s[3] === s[5]);
  assert.ok(samples.length);
  assert.equal(new Engine(validate(p)).search(300).count, samples.length);
  r.portals.push([4, 7]);
  assert.throws(() => validate(p), /teleport/);
  r.portals.pop();
  r.doors = [
    [6, 7],
    [7, 6],
  ];
  assert.throws(() => validate(p), /door/);
  r.doors = [];
  r.grapes = [[6, 7]];
  assert.equal(new Engine(validate(p)).search().count, 0);
  const q = route("path", 4, [0, 5]);
  q.route.diagonal = true;
  q.route.links = [[0, 5]];
  q.route.stops = [0];
  assert.equal(new Engine(validate(q)).search().count, 0);
  q.route.portals = [[0, 5]];
  assert.equal(new Engine(validate(q)).search().count, 1);
});

test("A two-rat draft prefers short connections before exploring detours", () => {
  const p = route("flow", 6, [0, 34, 1, 35], true);
  Object.assign(p.route, {
    diagonal: true,
    cover: "some",
    splitParity: true,
    flexible: true,
    doors: [[17, 16]],
    portals: [[3, 31]],
    grapes: [[6, 12]],
    smallerDoors: true,
    matchPortals: true,
    rule: "parity",
    stops: [7],
  });
  const result = new Engine(validate(p)).boundedSearch(100, 10, 5000);
  assert.equal(result?.count, 100);
  for (const s of result.samples) {
    assert.equal(s[3], s[31]);
    assert.equal(Math.abs(s[6] - s[12]), 5);
    assert.ok(s[17] > s[16]);
    assert.notEqual(s[0] % 2, s[34] % 2);
  }
});
