import { newGrid, checkGrid, gridEngine } from "../dist/custom-grid.js";
import assert from "node:assert/strict";

// Grow a connected polyomino with no diagonal pinches. Its outline
// gives one known answer for the complete and thinned clue sets.
let seed = 757;
const rnd = (n) => (seed = (seed * 16807) % 2147483647) % n;
const key = (a, b) => (a < b ? a + ":" + b : b + ":" + a);
function loop(size) {
  const inside = new Set([((size / 2) | 0) * 65]);
  while (inside.size < size * size * 0.57) {
    const choices = new Set();
    for (const i of inside)
      for (const j of [i - 64, i + 1, i + 64, i - 1]) {
        if (j < 0 || j % 64 >= size || j >> 6 >= size || inside.has(j)) continue;
        const x = [-64, 64].every((r) =>
          [-1, 1].every((c) => !inside.has(j + r + c) || inside.has(j + r) || inside.has(j + c)),
        );
        if (!x) continue;
        if ([j - 64, j + 1, j + 64, j - 1].filter((k) => inside.has(k)).length === 1) choices.add(j);
      }
    if (choices.size === 0) break;
    inside.add([...choices][rnd(choices.size)]);
  }
  const edges = new Set(),
    inc = new Map();
  for (const i of inside)
    for (const [x, y] of [
      [i, i + 1],
      [i + 1, i + 65],
      [i + 65, i + 64],
      [i + 64, i],
    ]) {
      const code = key(x, y);
      if (!edges.delete(code)) edges.add(code);
    }
  for (const e of edges) {
    const [a, b] = e.split(":").map(Number);
    for (const [u, v] of [
      [a, b],
      [b, a],
    ]) {
      if (!inc.has(u)) inc.set(u, []);
      inc.get(u).push(v);
    }
  }
  for (const [_, arr] of inc) assert.equal(arr.length, 2);
  return { inc, edges };
}
function generate(n, kind, variant) {
  const p = newGrid(kind, n),
    f = p.loops,
    masyu = kind === "masyu";
  const { inc, edges } = loop(masyu ? n - 1 : n);
  const turn = (i) => {
    const [a, b] = inc.get(i);
    return a + b !== 2 * i;
  };
  const g = checkGrid(p);
  if (masyu) {
    for (const [i, neighbors] of inc) {
      if (variant === 1 && rnd(3) === 0) continue;
      if (turn(i)) {
        if (!neighbors.some(turn)) f.pearls[i] = "black";
      } else if (neighbors.some(turn)) f.pearls[i] = "white";
    }
  } else {
    for (const i of g.active) {
      if (rnd(10) < (variant === 1 ? 6 : 2)) continue;
      const comb = [i, i + 1, i + 65, i + 64];
      f.numbers[i] = comb.filter((v, j) => edges.has(key(v, comb[(j + 1) % 4]))).length;
    }
  }
  const ref = g.loops[f.only].map(([a, b]) => (edges.has(key(a, b)) ? 1 : 2));
  if (variant === 2) {
    const i = Object.keys(masyu ? f.pearls : f.numbers)[
      rnd(Object.keys(masyu ? f.pearls : f.numbers).length)
    ];
    if (i !== undefined) {
      if (masyu) f.pearls[i] = f.pearls[i] === "white" ? "black" : "white";
      else f.numbers[i] = (f.numbers[i] + 1) % 4;
    }
  }
  return { p, ref };
}

function run(type, n, edits, candidates) {
  let visits = 0,
    time = 0,
    unfinished = 0;
  for (let j = 0; j < edits; j++) {
    const variant = j % 3;
    const { p, ref } = generate(n, type, variant);
    const start = performance.now(),
      g = checkGrid(p),
      e = gridEngine(p, g);
    if (candidates) {
      const result = e.trueCandidates(j % 2 ? 1 : 8);
      if (variant !== 2) for (let i = 0; i < ref.length; i++) assert.ok(result.masks[i] & ref[i]);
    } else {
      const r = e.boundedSearch(2, 2, 3000);
      if (!r) unfinished++;
      else if (variant !== 2) assert.ok(r.count);
    }
    visits += e.visits;
    time += performance.now() - start;
    if (variant !== 2) assert.ok(e.propagate(Uint16Array.from(ref)));
  }
  console.log(type, n, candidates ? "candidates" : "count", edits, Math.round(time), visits, unfinished);
}
console.log("Game order operation edits total-ms visits unfinished");
for (const type of ["masyu", "slitherlink"]) for (const n of [8, 10, 12]) run(type, n, 18, false);
seed = 757;
for (const n of [10, 12]) run("slitherlink", n, 12, true);
