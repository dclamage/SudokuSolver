// Optional cross-check. Build the set of cycles directly, independently
// of both the frontier transitions and the route propagation rules.
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { newLoop } from "../dist/loop-analysis.js";
import { loopCounts } from "../dist/simple-loop.js";

function cycles(n) {
  const m = n * n;
  const paths = new Map();
  const edges = [],
    neighbors = Array.from({ length: m }, () => []);
  function pair(a, b) {
    const index = m + edges.length;
    edges.push([a, b]);
    neighbors[a].push([b, index]);
    neighbors[b].push([a, index]);
  }
  for (let i = 0; i < m; i++) {
    if ((i + 1) % n) pair(i, i + 1);
    if (i + n < m) pair(i, i + n);
  }
  const path = [];
  function walk(start, i, seen) {
    for (const [j, e] of neighbors[i]) {
      // Start at the least cell, traverse the smaller incident edge first.
      if (j === start && path.length >= 3 && path[0] < e) {
        const b = Array(m + edges.length).fill(2);
        for (let k = 0; k < m; k++) if (seen & (1 << k)) b[k] = 1;
        for (const k of path) b[k] = 1;
        b[e] = 1;
        if (!paths.has(seen)) paths.set(seen, []);
        paths.get(seen).push(b);
      } else if (j > start && !(seen & (1 << j))) {
        path.push(e);
        walk(start, j, seen | (1 << j));
        path.pop();
      }
    }
  }
  for (let i = 0; i < m; i++) walk(i, i, 1 << i);
  return { paths, edges };
}

let seed = 6571;
const random = (n) => (seed = (seed * 16807) % 2147483647) % n;
for (const n of [4, 5]) {
  const { paths, edges } = cycles(n);
  const keys = [...paths.keys()];
  const p = newLoop(n),
    r = p.route,
    m = n * n;
  const limit = n === 4 ? 1 << m : keys.length;
  let edits = 0,
    support = 0;
  for (let trial = 0; trial < limit * 2; trial++) {
    // Every 4×4 layout, every solvable 5×5 and edits near solutions.
    const cells =
      n === 4 ? trial % limit : trial < limit ? keys[trial] : keys[random(keys.length)] ^ (1 << random(m));
    for (let i = 0; i < m; i++) r.cells[i] = cells & (1 << i) ? 0 : 2;
    const rules = [];
    r.links = [];
    r.blocked = [];
    r.walls = [];
    if (trial >= limit)
      for (let k = 0; k < edges.length; k++) {
        const x = random(46);
        if (x > 2) continue;
        [r.links, r.blocked, r.walls][x].push(edges[k]);
        rules.push([m + k, x ? 2 : 1]);
      }
    const expected = (mask) =>
      (paths.get(mask) ?? []).filter((b) => rules.every(([index, v]) => b[index] === v));
    const cap = 1 + random(10),
      answers = expected(cells);
    const result = loopCounts(p, cap, "edits", 10);
    assert.equal(result.count, Math.min(cap, answers.length));
    assert.equal(result.capped, answers.length > cap);
    assert.equal(result.samples.length, result.count);
    const keysOf = (a) => a.map(String).sort();
    const allowed = new Set(keysOf(answers));
    assert.equal(new Set(keysOf(result.samples)).size, result.count);
    for (const b of result.samples) assert.ok(allowed.has(String(b)));
    for (let i = 0; i < m; i++) {
      assert.equal(result.edits[i], Math.min(cap + 1, expected(cells ^ (1 << i)).length));
      edits++;
    }
    for (let i = 0; i < m + edges.length; i++) {
      const on = answers.filter((b) => b[i] === 1).length,
        off = answers.length - on;
      assert.equal(result.masks[i], Number(!!on) + 2 * Number(!!off));
      assert.equal(result.frequency[i * 16], Math.min(cap, on));
      assert.equal(result.frequency[i * 16 + 1], Math.min(cap, off));
      support++;
    }
    const general = new Engine(p).search(10000, 10000);
    assert.ok(!general.capped);
    assert.deepEqual(keysOf(general.samples), keysOf(answers));
  }
  console.log({ n, layouts: limit * 2, solvableLayouts: keys.length, edits, support });
}
